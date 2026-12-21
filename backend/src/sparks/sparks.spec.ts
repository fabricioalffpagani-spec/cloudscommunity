import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CloudMediaStatus, type Prisma } from '@prisma/client';
import type { Request } from 'express';
import { AuthService } from '../auth/auth.service';
import { CloudMediaStorageService } from '../clouds/cloud-media-storage.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { SparksController } from './sparks.controller';
import { SparkRoomsController } from './spark-rooms.controller';
import { SparkRoomsService } from './spark-rooms.service';
import type { SparkNotificationsService } from './spark-notifications.service';
import type { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { SPARK_MEDIA_LIMITS, SparksService } from './sparks.service';

const MEDIA_UUID = '11111111-1111-4111-8111-111111111111';
const SPARK_UUID = '22222222-2222-4222-8222-222222222222';
const SPARK_UUID_2 = '33333333-3333-4333-8333-333333333333';
const COMMENT_UUID = '44444444-4444-4444-8444-444444444444';

function setupSparksService() {
  const now = new Date('2026-11-22T15:00:00.000Z');
  const sparkRecord = {
    id: SPARK_UUID,
    authorId: 'user-1',
    caption: 'Meu primeiro Spark',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    sharesCount: 5,
    author: {
      id: 'user-1',
      profile: {
        username: 'ana',
        displayName: 'Ana',
        avatarUrl: 'https://cdn.example/ana.jpg',
      },
    },
    media: {
      id: MEDIA_UUID,
      sparkId: SPARK_UUID,
      ownerId: 'user-1',
      status: CloudMediaStatus.READY,
      storageKey: 'sparks/2026/11/video.mp4',
      url: 'https://media.cloudscommunity.com.br/sparks/2026/11/video.mp4',
      mimeType: 'video/mp4',
      sizeBytes: BigInt(15_000_000),
      width: 1080,
      height: 1920,
      durationMs: 32_000,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    _count: {
      hypes: 3,
    },
  };

  const prisma = {
    spark: {
      create: jest.fn().mockResolvedValue({ id: SPARK_UUID }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(sparkRecord),
      findMany: jest.fn().mockResolvedValue([sparkRecord]),
      findFirst: jest.fn().mockResolvedValue(sparkRecord),
      update: jest.fn().mockResolvedValue(sparkRecord),
      updateManyAndReturn: jest.fn().mockResolvedValue([{ sharesCount: 6 }]),
    },
    sparkMedia: {
      create: jest.fn().mockResolvedValue({ id: MEDIA_UUID }),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({ id: MEDIA_UUID }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    sparkHype: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'hype-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue({ id: 'hype-1' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(1),
    },
    sparkCommentLike: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(3),
    },
    sparkCommentReport: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ reason: 'spam', notificationSentAt: new Date() }),
    },
    sparkComment: {
      findFirst: jest.fn().mockResolvedValue({
        id: COMMENT_UUID,
        authorId: 'other',
        body: 'Comentário',
      }),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'comment-1' }),
    },
    sparkReport: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        reason: 'spam',
        notificationSentAt: new Date(),
      }),
    },
    sparkWatchProgress: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    sparkRepost: { createMany: jest.fn(), deleteMany: jest.fn() },
    sparkDiscussionVote: { createMany: jest.fn(), findMany: jest.fn() },
    cloud: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
    },
    cloudMember: { upsert: jest.fn() },
    cloudBan: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };

  prisma.$transaction.mockImplementation(
    (callback: (tx: typeof prisma) => unknown) => callback(prisma),
  );

  const auth = {
    resolveSession: jest.fn().mockResolvedValue({
      user: {
        id: 'user-1',
        isGuest: false,
        profile: { displayName: 'Ana', username: 'ana' },
      },
    }),
  };

  const storage = {
    isConfigured: jest.fn().mockReturnValue(true),
    buildPublicUrl: jest.fn(
      (key: string) => `https://media.cloudscommunity.com.br/${key}`,
    ),
    createPresignedUploadUrl: jest.fn().mockResolvedValue({
      uploadUrl: 'https://acc.r2.cloudflarestorage.com/bucket/signed',
      expiresAt: '2026-11-22T15:10:00.000Z',
    }),
    headObject: jest.fn().mockResolvedValue({
      exists: true,
      contentLength: 15_000_000,
      contentType: 'video/mp4',
    }),
    deleteObject: jest.fn().mockResolvedValue(undefined),
  };
  const notifications = {
    publication: jest.fn().mockResolvedValue(null),
    interaction: jest.fn().mockResolvedValue(null),
    deliver: jest.fn().mockResolvedValue(undefined),
  };

  const service = new SparksService(
    prisma as unknown as PrismaService,
    auth as unknown as AuthService,
    storage as unknown as CloudMediaStorageService,
    notifications as unknown as SparkNotificationsService,
  );

  return { service, prisma, auth, storage, sparkRecord, notifications };
}

describe('Republicações e conversas de Sparks', () => {
  it('guarda e remove a republicação sem duplicar e filtra pelo perfil visitado', async () => {
    const { service, prisma } = setupSparksService();
    await expect(
      service.repost('valid-token', SPARK_UUID, true),
    ).resolves.toEqual({ reposted: true });
    expect(prisma.sparkRepost.createMany).toHaveBeenCalledWith({
      data: [{ sparkId: SPARK_UUID, userId: 'user-1' }],
      skipDuplicates: true,
    });
    await expect(
      service.repost('valid-token', SPARK_UUID, false),
    ).resolves.toEqual({ reposted: false });
    expect(prisma.sparkRepost.deleteMany).toHaveBeenCalledWith({
      where: { sparkId: SPARK_UUID, userId: 'user-1' },
    });
    await service.listFeed('valid-token', {
      authorId: SPARK_UUID_2,
      reposted: true,
    });
    const [query] = prisma.spark.findMany.mock.calls[0] as [
      { where: Prisma.SparkWhereInput },
    ];
    expect(query.where).toMatchObject({
      reposts: {
        some: {
          userId: SPARK_UUID_2,
          user: {
            isGuest: false,
            blockedByUsers: { none: { blockerId: 'user-1' } },
          },
        },
      },
      author: {
        isGuest: false,
        blockedByUsers: { none: { blockerId: 'user-1' } },
      },
    });
  });

  it('abre após duas pessoas distintas, fixa o Spark e admite novos interessados até expirar', async () => {
    const { service, prisma, auth, sparkRecord } = setupSparksService();
    prisma.cloud.findUnique.mockResolvedValue(null);
    prisma.sparkDiscussionVote.findMany
      .mockResolvedValueOnce([{ userId: 'user-1' }])
      .mockResolvedValueOnce([{ userId: 'user-1' }])
      .mockResolvedValueOnce([{ userId: 'user-1' }, { userId: 'user-2' }]);
    prisma.cloud.create.mockResolvedValue({ id: 'cloud-1' });
    await expect(
      service.discuss('valid-token', SPARK_UUID),
    ).resolves.toMatchObject({ interested: true, cloudId: null });
    await expect(
      service.discuss('valid-token', SPARK_UUID),
    ).resolves.toMatchObject({ cloudId: null });
    expect(prisma.cloud.create).not.toHaveBeenCalled();
    expect(prisma.sparkDiscussionVote.createMany).toHaveBeenCalledWith({
      data: [{ sparkId: SPARK_UUID, userId: 'user-1' }],
      skipDuplicates: true,
    });
    auth.resolveSession.mockResolvedValue({
      user: { id: 'user-2', isGuest: false },
    });
    await expect(
      service.discuss('valid-token', SPARK_UUID),
    ).resolves.toMatchObject({ cloudId: 'cloud-1' });
    const [creation] = prisma.cloud.create.mock.calls[0] as [
      { data: Prisma.CloudUncheckedCreateInput },
    ];
    expect(creation.data).toMatchObject({
      sourceSparkId: SPARK_UUID,
      title: sparkRecord.caption,
      duration: '48h',
      members: {
        create: [
          { userId: 'user-1', role: 'host' },
          { userId: 'user-2', role: 'member' },
        ],
      },
      messages: {
        create: {
          userId: 'user-1',
          type: 'link',
          content: '/sparks?spark=' + SPARK_UUID,
          isPinned: true,
        },
      },
    });
    const cloud = {
      id: 'cloud-1',
      status: 'active',
      deletedAt: null,
      startedAt: new Date(),
    };
    prisma.cloud.findUnique.mockResolvedValue(cloud);
    prisma.cloud.findUniqueOrThrow.mockResolvedValue(cloud);
    auth.resolveSession.mockResolvedValue({
      user: { id: 'user-3', isGuest: false },
    });
    await expect(
      service.discuss('valid-token', SPARK_UUID),
    ).resolves.toMatchObject({ cloudId: 'cloud-1' });
    expect(prisma.cloudMember.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { cloudId_userId: { cloudId: 'cloud-1', userId: 'user-3' } },
      }),
    );
    prisma.cloud.findUniqueOrThrow.mockResolvedValue({
      ...cloud,
      startedAt: new Date(Date.now() - 48 * 3600_000),
    });
    await expect(
      service.discuss('valid-token', SPARK_UUID),
    ).resolves.toMatchObject({ cloudId: null, closed: true });
    expect(prisma.cloud.create).toHaveBeenCalledTimes(1);
    expect(prisma.cloudMember.upsert).toHaveBeenCalledTimes(1);
  });

  it('impede que um Spark privado gere uma Cloud pública', async () => {
    const { service, prisma } = setupSparksService();
    prisma.spark.findFirst.mockResolvedValue(null);
    await expect(service.discuss('valid-token', SPARK_UUID)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.sparkDiscussionVote.createMany).not.toHaveBeenCalled();
  });
});

describe('SparksService', () => {
  describe('presignMedia', () => {
    it('aceita vídeo MP4 vertical 9:16 (1080x1920), <= 60s e <= 100 MB', async () => {
      const { service, prisma, storage } = setupSparksService();

      const result = await service.presignMedia('valid-token', {
        mimeType: 'video/mp4',
        sizeBytes: 45 * 1024 * 1024,
        width: 1080,
        height: 1920,
        durationMs: 60_000,
      });

      expect(result.ok).toBe(true);
      expect(result.mediaId).toBe(MEDIA_UUID);
      expect(result.storageKey).toMatch(
        /^sparks\/\d{4}\/\d{2}\/[0-9a-f-]+\.mp4$/,
      );
      expect(result.publicUrl).toBe(
        `https://media.cloudscommunity.com.br/${result.storageKey}`,
      );
      expect(storage.createPresignedUploadUrl).toHaveBeenCalledWith({
        storageKey: result.storageKey,
        mimeType: 'video/mp4',
        sizeBytes: 45 * 1024 * 1024,
        expiresInSeconds: 600,
      });
      const createMediaCall = prisma.sparkMedia.create.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(createMediaCall[0].data).toMatchObject({
        ownerId: 'user-1',
        status: CloudMediaStatus.PENDING,
        mimeType: 'video/mp4',
        sizeBytes: BigInt(45 * 1024 * 1024),
        width: 1080,
        height: 1920,
        durationMs: 60_000,
      });
    });

    it('aceita tolerância de até 60.5s (60500ms) e rejeita > 60500ms', async () => {
      const { service } = setupSparksService();

      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 720,
          height: 1280,
          durationMs: 60_500,
        }),
      ).resolves.toMatchObject({ ok: true });

      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 720,
          height: 1280,
          durationMs: 60_501,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeita vídeo > 100 MB', async () => {
      const { service } = setupSparksService();

      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: SPARK_MEDIA_LIMITS.maxSizeBytes + 1,
          width: 1080,
          height: 1920,
          durationMs: 20_000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeita formato não-MP4', async () => {
      const { service } = setupSparksService();

      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/webm',
          sizeBytes: 5 * 1024 * 1024,
          width: 1080,
          height: 1920,
          durationMs: 15_000,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/quicktime',
          sizeBytes: 5 * 1024 * 1024,
          width: 1080,
          height: 1920,
          durationMs: 15_000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('aceita vídeos de outras proporções (16:9, 1:1 e 4:5) e rejeita dimensões inválidas', async () => {
      const { service } = setupSparksService();

      // 16:9 horizontal (exibido com letterbox cinza no quadro 9:16)
      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 1920,
          height: 1080,
          durationMs: 15_000,
        }),
      ).resolves.toMatchObject({ ok: true });

      // 1:1 quadrado
      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 1080,
          height: 1080,
          durationMs: 15_000,
        }),
      ).resolves.toMatchObject({ ok: true });

      // 4:5 vertical
      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 1080,
          height: 1350,
          durationMs: 15_000,
        }),
      ).resolves.toMatchObject({ ok: true });

      // Dimensão inválida (0)
      await expect(
        service.presignMedia('valid-token', {
          mimeType: 'video/mp4',
          sizeBytes: 10 * 1024 * 1024,
          width: 0,
          height: 1080,
          durationMs: 15_000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeita visitante (guest) ou sem sessão', async () => {
      const { service, auth } = setupSparksService();
      auth.resolveSession.mockResolvedValueOnce({
        user: { id: 'guest-1', isGuest: true },
      });

      await expect(
        service.presignMedia('guest-token', {
          mimeType: 'video/mp4',
          sizeBytes: 1024,
          width: 1080,
          height: 1920,
          durationMs: 5_000,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('create', () => {
    it('cria Spark e vincula SparkMedia PENDING -> READY em transação após headObject', async () => {
      const { service, prisma, storage, notifications } = setupSparksService();
      prisma.sparkMedia.findUnique.mockResolvedValueOnce({
        id: MEDIA_UUID,
        sparkId: null,
        ownerId: 'user-1',
        status: CloudMediaStatus.PENDING,
        storageKey: 'sparks/2026/11/video.mp4',
        url: 'https://media.cloudscommunity.com.br/sparks/2026/11/video.mp4',
        mimeType: 'video/mp4',
        sizeBytes: BigInt(15_000_000),
        width: 1080,
        height: 1920,
        durationMs: 32_000,
        deletedAt: null,
      });

      const result = await service.create('valid-token', {
        mediaId: MEDIA_UUID,
        caption: '  Meu primeiro Spark  ',
      });

      expect(storage.headObject).toHaveBeenCalledWith(
        'sparks/2026/11/video.mp4',
      );
      expect(prisma.spark.create).toHaveBeenCalledWith({
        data: {
          authorId: 'user-1',
          caption: 'Meu primeiro Spark',
        },
        select: { id: true },
      });
      const linkCall = prisma.sparkMedia.updateMany.mock.calls[0] as [
        {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        },
      ];
      expect(linkCall[0].where).toMatchObject({
        id: MEDIA_UUID,
        ownerId: 'user-1',
        status: CloudMediaStatus.PENDING,
        sparkId: null,
      });
      expect(linkCall[0].data).toMatchObject({
        sparkId: SPARK_UUID,
        status: CloudMediaStatus.READY,
      });
      expect(result.ok).toBe(true);
      expect(result.spark.media.sizeBytes).toBe(15_000_000);
      expect(notifications.publication).toHaveBeenCalledWith(prisma, 'user-1', {
        sparkId: SPARK_UUID,
      });
      expect(result.spark.author).toEqual({
        id: 'user-1',
        username: 'ana',
        displayName: 'Ana',
        avatarUrl: 'https://cdn.example/ana.jpg',
      });
    });

    it('rejeita mediaId pertencente a outro usuário', async () => {
      const { service, prisma, storage } = setupSparksService();
      prisma.sparkMedia.findUnique.mockResolvedValueOnce({
        id: MEDIA_UUID,
        sparkId: null,
        ownerId: 'other-user',
        status: CloudMediaStatus.PENDING,
        storageKey: 'sparks/2026/11/other.mp4',
        deletedAt: null,
      });

      await expect(
        service.create('valid-token', { mediaId: MEDIA_UUID }),
      ).rejects.toThrow(BadRequestException);
      expect(storage.headObject).not.toHaveBeenCalled();
    });

    it('rejeita mediaId já utilizado em outro Spark', async () => {
      const { service, prisma, storage } = setupSparksService();
      prisma.sparkMedia.findUnique.mockResolvedValueOnce({
        id: MEDIA_UUID,
        sparkId: SPARK_UUID_2,
        ownerId: 'user-1',
        status: CloudMediaStatus.READY,
        storageKey: 'sparks/2026/11/used.mp4',
        deletedAt: null,
      });

      await expect(
        service.create('valid-token', { mediaId: MEDIA_UUID }),
      ).rejects.toThrow(BadRequestException);
      expect(storage.headObject).not.toHaveBeenCalled();
    });

    it('rejeita quando headObject indica objeto ausente ou > 100 MB no R2', async () => {
      const { service, prisma, storage } = setupSparksService();
      const pendingMedia = {
        id: MEDIA_UUID,
        sparkId: null,
        ownerId: 'user-1',
        status: CloudMediaStatus.PENDING,
        storageKey: 'sparks/2026/11/video.mp4',
        sizeBytes: BigInt(1000),
        deletedAt: null,
      };

      prisma.sparkMedia.findUnique.mockResolvedValueOnce(pendingMedia);
      storage.headObject.mockResolvedValueOnce({
        exists: false,
        contentLength: null,
        contentType: null,
      });
      await expect(
        service.create('valid-token', { mediaId: MEDIA_UUID }),
      ).rejects.toThrow(BadRequestException);

      prisma.sparkMedia.findUnique.mockResolvedValueOnce(pendingMedia);
      storage.headObject.mockResolvedValueOnce({
        exists: true,
        contentLength: SPARK_MEDIA_LIMITS.maxSizeBytes + 10,
        contentType: 'video/mp4',
      });
      await expect(
        service.create('valid-token', { mediaId: MEDIA_UUID }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('feed, individual, hype e delete', () => {
    it('restringe a listagem de um perfil ao autor e ao público autorizado', async () => {
      const { service, prisma } = setupSparksService();
      await service.listFeed('valid-token', { authorId: SPARK_UUID_2 });
      const [query] = prisma.spark.findMany.mock.calls[0] as [
        Prisma.SparkFindManyArgs,
      ];
      expect(query.where).toMatchObject({
        authorId: SPARK_UUID_2,
        roomOnly: false,
        author: {
          blockedUsers: { none: { blockedId: 'user-1' } },
          blockedByUsers: { none: { blockerId: 'user-1' } },
          OR: [
            { profile: { is: { isPrivate: false } } },
            { id: 'user-1' },
            { followers: { some: { followerId: 'user-1' } } },
          ],
        },
      });
      prisma.spark.findFirst.mockResolvedValueOnce(null);
      await expect(service.findById(null, SPARK_UUID)).rejects.toThrow(
        NotFoundException,
      );
      const [detail] = prisma.spark.findFirst.mock.calls[0] as [
        Prisma.SparkFindFirstArgs,
      ];
      expect(detail.where?.author).toMatchObject({
        profile: { is: { isPrivate: false } },
      });
    });

    it('retorna feed paginado com isHypedByMe e nextCursor', async () => {
      const { service, prisma, sparkRecord } = setupSparksService();
      const secondRecord = { ...sparkRecord, id: SPARK_UUID_2 };
      prisma.spark.findMany.mockResolvedValueOnce([sparkRecord, secondRecord]);
      prisma.sparkHype.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ sparkId: SPARK_UUID }]);

      const result = await service.listFeed('valid-token', { limit: 1 });

      expect(result.ok).toBe(true);
      expect(result.sparks).toHaveLength(1);
      expect(result.sparks[0].isHypedByMe).toBe(true);
      expect(result.sparks[0].sharesCount).toBe(5);
      expect(result.hasMore).toBe(true);
      expect(result.nextCursor).toBe(SPARK_UUID);
    });

    it('retorna 404 em findById para ID inválido ou inexistente', async () => {
      const { service, prisma } = setupSparksService();

      await expect(service.findById(null, 'not-a-uuid')).rejects.toThrow(
        NotFoundException,
      );

      prisma.spark.findFirst.mockResolvedValueOnce(null);
      await expect(service.findById(null, SPARK_UUID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('alterna hype (criar e remover)', async () => {
      const { service, prisma } = setupSparksService();

      prisma.sparkHype.findUnique.mockResolvedValueOnce(null);
      prisma.sparkHype.count.mockResolvedValueOnce(4);
      const hypedOn = await service.toggleHype('valid-token', SPARK_UUID);
      expect(hypedOn).toEqual({ ok: true, hyped: true, hypesCount: 4 });

      prisma.sparkHype.findUnique.mockResolvedValueOnce({ id: 'hype-1' });
      prisma.sparkHype.count.mockResolvedValueOnce(3);
      const hypedOff = await service.toggleHype('valid-token', SPARK_UUID);
      expect(hypedOff).toEqual({ ok: true, hyped: false, hypesCount: 3 });
    });

    it('mantém a curtida ao repetir a mesma intenção e permite removê-la pelo botão', async () => {
      const { service, prisma } = setupSparksService();
      prisma.sparkHype.createMany.mockResolvedValue({ count: 0 });
      await expect(
        service.toggleHype('valid-token', SPARK_UUID, true),
      ).resolves.toMatchObject({ hyped: true });
      await expect(
        service.toggleHype('valid-token', SPARK_UUID, true),
      ).resolves.toMatchObject({ hyped: true });
      expect(prisma.sparkHype.createMany).toHaveBeenCalledWith({
        data: [{ sparkId: SPARK_UUID, userId: 'user-1' }],
        skipDuplicates: true,
      });
      expect(prisma.sparkHype.delete).not.toHaveBeenCalled();
      await expect(
        service.toggleHype('valid-token', SPARK_UUID, false),
      ).resolves.toMatchObject({ hyped: false });
      expect(prisma.sparkHype.deleteMany).toHaveBeenCalledWith({
        where: { sparkId: SPARK_UUID, userId: 'user-1' },
      });
    });

    it('incrementa cliques de envio somente em Sparks públicos disponíveis', async () => {
      const { service, prisma } = setupSparksService();
      await expect(service.recordShare(SPARK_UUID)).resolves.toEqual({
        ok: true,
        sharesCount: 6,
      });
      expect(prisma.spark.updateManyAndReturn).toHaveBeenCalledWith({
        where: {
          id: SPARK_UUID,
          roomOnly: false,
          deletedAt: null,
          media: { is: { status: CloudMediaStatus.READY, deletedAt: null } },
        },
        data: { sharesCount: { increment: 1 } },
        select: { sharesCount: true },
      });
      prisma.spark.updateManyAndReturn.mockResolvedValueOnce([]);
      await expect(service.recordShare(SPARK_UUID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('registra uma denúncia por espectador e impede a autodenúncia', async () => {
      const { service, prisma, sparkRecord } = setupSparksService();
      await expect(
        service.report('valid-token', SPARK_UUID, 'spam'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.report('valid-token', SPARK_UUID, 'invalid'),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.sparkReport.createMany).not.toHaveBeenCalled();

      prisma.spark.findFirst.mockResolvedValue({
        ...sparkRecord,
        authorId: 'outro-autor',
      });
      await expect(
        service.report('valid-token', SPARK_UUID, 'spam'),
      ).resolves.toEqual({ ok: true });
      expect(prisma.sparkReport.createMany).toHaveBeenCalledWith({
        data: [{ sparkId: SPARK_UUID, reporterId: 'user-1', reason: 'spam' }],
        skipDuplicates: true,
      });
    });

    it('permite comentários de Sparks da sequência somente durante a exibição e para vídeos da fila', async () => {
      const { service, prisma, auth, notifications } = setupSparksService();
      const rooms = new SparkRoomsService(
        prisma as unknown as PrismaService,
        auth as unknown as AuthService,
        {} as PushNotificationsService,
        notifications as unknown as SparkNotificationsService,
      );
      const controller = new SparkRoomsController(rooms, service);
      const request = { headers: {} } as Request;
      const sequenceId = SPARK_UUID_2;
      const accessible = {
        expiresAt: new Date(Date.now() + 60_000),
        opensAt: new Date(Date.now() - 60_000),
        banned: false,
      } as Awaited<ReturnType<SparkRoomsService['list']>>[number];
      const list = jest.spyOn(rooms, 'list').mockResolvedValue([accessible]);

      await expect(
        controller.comments(request, sequenceId, SPARK_UUID),
      ).resolves.toEqual([]);
      const [{ where }] = prisma.spark.findFirst.mock.calls[0] as [
        Prisma.SparkFindFirstArgs,
      ];
      const entry = where?.roomEntries?.some;
      expect(where?.id).toBe(SPARK_UUID);
      expect(entry?.roomId).toBe(sequenceId);
      expect(entry?.room).toEqual(expect.any(Object));
      expect(entry?.OR?.[0]?.availableUntil).toBeNull();
      expect(entry?.OR?.[1]?.availableUntil).toHaveProperty(
        'gt',
        expect.any(Date),
      );

      prisma.spark.findFirst.mockResolvedValueOnce(null);
      await expect(
        controller.comments(request, sequenceId, SPARK_UUID),
      ).rejects.toThrow(NotFoundException);

      prisma.spark.findFirst.mockClear();
      list.mockResolvedValueOnce([{ ...accessible, banned: true }]);
      await expect(
        controller.comments(request, sequenceId, SPARK_UUID),
      ).rejects.toThrow(NotFoundException);
      list.mockResolvedValueOnce([
        { ...accessible, expiresAt: new Date(Date.now() - 1) },
      ]);
      await expect(
        controller.comments(request, sequenceId, SPARK_UUID),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.spark.findFirst).not.toHaveBeenCalled();
    });

    it('lista a resposta e o estado da curtida sem expor os IDs de quem curtiu', async () => {
      const { service, prisma } = setupSparksService();
      const parent = {
        id: COMMENT_UUID,
        body: 'Original',
        author: { profile: { username: 'ana' } },
      };
      prisma.sparkComment.findMany.mockResolvedValueOnce([
        {
          id: 'reply',
          body: 'Resposta',
          replyTo: parent,
          _count: { likes: 2 },
          likes: [{ userId: 'user-1' }],
        },
      ]);
      await expect(
        service.comments(SPARK_UUID, undefined, undefined, 'valid-token'),
      ).resolves.toEqual([
        {
          id: 'reply',
          body: 'Resposta',
          replyTo: parent,
          likesCount: 2,
          likedByMe: true,
        },
      ]);
    });

    it('aceita respostas apenas a comentários do mesmo Spark', async () => {
      const { service, prisma } = setupSparksService();
      await service.comment(
        'valid-token',
        SPARK_UUID,
        '  Resposta  ',
        undefined,
        COMMENT_UUID,
      );
      expect(prisma.sparkComment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: COMMENT_UUID, sparkId: SPARK_UUID },
        }),
      );
      expect(prisma.sparkComment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            body: 'Resposta',
            sparkId: SPARK_UUID,
            authorId: 'user-1',
            replyToId: COMMENT_UUID,
          },
        }),
      );
      prisma.sparkComment.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.comment(
          'valid-token',
          SPARK_UUID_2,
          'Resposta',
          undefined,
          COMMENT_UUID,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.sparkComment.create).toHaveBeenCalledTimes(1);
    });

    it('define a curtida de forma idempotente e não altera comentários fora do Spark', async () => {
      const { service, prisma } = setupSparksService();
      await expect(
        service.likeComment('valid-token', SPARK_UUID, COMMENT_UUID, true),
      ).resolves.toEqual({ ok: true, likedByMe: true, likesCount: 3 });
      expect(prisma.sparkCommentLike.createMany).toHaveBeenCalledWith({
        data: [{ commentId: COMMENT_UUID, userId: 'user-1' }],
        skipDuplicates: true,
      });
      await service.likeComment('valid-token', SPARK_UUID, COMMENT_UUID, false);
      expect(prisma.sparkCommentLike.deleteMany).toHaveBeenCalledWith({
        where: { commentId: COMMENT_UUID, userId: 'user-1' },
      });
      prisma.sparkComment.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.likeComment('valid-token', SPARK_UUID_2, COMMENT_UUID, true),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.sparkCommentLike.createMany).toHaveBeenCalledTimes(1);
    });

    it('registra denúncias sem duplicar e impede denunciar o próprio comentário', async () => {
      const { service, prisma } = setupSparksService();
      await expect(
        service.reportComment('valid-token', SPARK_UUID, COMMENT_UUID, 'spam'),
      ).resolves.toEqual({ ok: true });
      expect(prisma.sparkCommentReport.createMany).toHaveBeenCalledWith({
        data: [
          { commentId: COMMENT_UUID, reporterId: 'user-1', reason: 'spam' },
        ],
        skipDuplicates: true,
      });
      prisma.sparkComment.findFirst.mockResolvedValueOnce({
        id: COMMENT_UUID,
        authorId: 'user-1',
        body: 'Meu comentário',
      });
      await expect(
        service.reportComment('valid-token', SPARK_UUID, COMMENT_UUID, 'spam'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.sparkCommentReport.createMany).toHaveBeenCalledTimes(1);
    });

    it('registra o comentário na sequência e entrega o aviso após concluir a transação', async () => {
      const { service, prisma, notifications, sparkRecord } =
        setupSparksService();
      const room = { id: SPARK_UUID_2, hostId: 'host', publicSequence: false };
      prisma.spark.findFirst.mockResolvedValue({
        ...sparkRecord,
        authorId: 'author',
      });
      const notice = { users: ['host'] };
      notifications.interaction.mockResolvedValueOnce(notice);
      await expect(
        service.comment('valid-token', SPARK_UUID, 'Boa sequência', room),
      ).resolves.toEqual({ id: 'comment-1' });
      expect(notifications.interaction).toHaveBeenCalledWith(prisma, {
        actorUserId: 'user-1',
        authorId: 'author',
        sparkId: SPARK_UUID,
        room,
        commentId: 'comment-1',
      });
      expect(notifications.deliver).toHaveBeenCalledWith(notice);
    });

    it('permite delete apenas ao autor, marca SparkMedia como DELETED e chama deleteObject no R2', async () => {
      const { service, prisma, storage, sparkRecord } = setupSparksService();

      prisma.spark.findFirst.mockResolvedValueOnce({
        ...sparkRecord,
        authorId: 'someone-else',
      });
      await expect(service.delete('valid-token', SPARK_UUID)).rejects.toThrow(
        ForbiddenException,
      );

      prisma.spark.findFirst.mockResolvedValueOnce(sparkRecord);
      const res = await service.delete('valid-token', SPARK_UUID);
      expect(res).toEqual({ ok: true });
      const deleteSparkCall = prisma.spark.update.mock.calls[0] as [
        { where: { id: string }; data: { deletedAt: Date } },
      ];
      expect(deleteSparkCall[0].where).toEqual({ id: SPARK_UUID });
      expect(deleteSparkCall[0].data.deletedAt).toBeInstanceOf(Date);

      const deleteMediaCall = prisma.sparkMedia.update.mock.calls[0] as [
        {
          where: { id: string };
          data: { status: CloudMediaStatus; deletedAt: Date };
        },
      ];
      expect(deleteMediaCall[0].where).toEqual({ id: MEDIA_UUID });
      expect(deleteMediaCall[0].data.status).toBe(CloudMediaStatus.DELETED);
      expect(deleteMediaCall[0].data.deletedAt).toBeInstanceOf(Date);
      expect(storage.deleteObject).toHaveBeenCalledWith(
        'sparks/2026/11/video.mp4',
      );
    });

    it('SparksController repassa cookie de sessão e body corretamente', async () => {
      const mockService = {
        presignMedia: jest.fn().mockResolvedValue({ ok: true }),
        create: jest.fn().mockResolvedValue({ ok: true }),
        listFeed: jest.fn().mockResolvedValue({ ok: true, sparks: [] }),
        findById: jest.fn().mockResolvedValue({ ok: true }),
        toggleHype: jest.fn().mockResolvedValue({ ok: true }),
        delete: jest.fn().mockResolvedValue({ ok: true }),
      };
      const controller = new SparksController(
        mockService as unknown as SparksService,
      );
      const req = {
        headers: { cookie: 'cc_session=abc123' },
      } as unknown as Request;

      await controller.presignMedia(
        {
          mimeType: 'video/mp4',
          sizeBytes: 1000,
          width: 1080,
          height: 1920,
          durationMs: 12_000,
        },
        req,
      );
      expect(mockService.presignMedia).toHaveBeenCalledWith('abc123', {
        mimeType: 'video/mp4',
        sizeBytes: 1000,
        width: 1080,
        height: 1920,
        durationMs: 12_000,
      });

      await controller.listFeed(req, SPARK_UUID, undefined, '15');
      expect(mockService.listFeed).toHaveBeenCalledWith('abc123', {
        cursor: SPARK_UUID,
        offset: undefined,
        limit: 15,
      });
    });
  });
});
