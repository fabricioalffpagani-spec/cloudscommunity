import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CloudMediaKind, CloudMediaStatus, CloudStatus } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { CloudMediaStorageService } from './cloud-media-storage.service';
import { CloudController } from './cloud.controller';
import { CLOUD_MEDIA_LIMITS, CloudService } from './cloud.service';
import { mapCloudMedia } from './cloud.types';
import { CloudTopicClassifierService } from './topic-classification/cloud-topic-classifier.service';

const MEDIA_UUID = '11111111-1111-4111-8111-111111111111';
const CLOUD_UUID = '22222222-2222-4222-8222-222222222222';
const R2_ENV_KEYS = [
  'R2_MEDIA_ACCOUNT_ID',
  'R2_MEDIA_ACCESS_KEY_ID',
  'R2_MEDIA_SECRET_ACCESS_KEY',
  'R2_MEDIA_BUCKET',
  'R2_MEDIA_PUBLIC_BASE_URL',
] as const;

function setupCloudMediaService(storageOverride?: CloudMediaStorageService) {
  const createdCloudBase = {
    id: CLOUD_UUID,
    authorId: 'user-1',
    title: 'Cloud com foto',
    content: null,
    category: 'general',
    mode: 'text',
    visibility: 'public',
    acceptingMembers: true,
    status: CloudStatus.active,
    duration: '30min',
    editCount: 0,
    audioUrl: null,
    scheduledAt: null,
    startedAt: new Date(),
    endedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    originCloudId: null,
    originCloud: null,
    media: null as unknown,
    author: {
      id: 'user-1',
      profile: {
        displayName: 'Ana',
        username: 'ana',
        avatarUrl: null,
        location: null,
      },
    },
    members: [],
    _count: { hypes: 0, members: 1 },
  };

  const prisma = {
    cloud: {
      create: jest.fn().mockResolvedValue(createdCloudBase),
      findUniqueOrThrow: jest.fn().mockResolvedValue(createdCloudBase),
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue(createdCloudBase),
    },
    cloudMedia: {
      create: jest.fn().mockResolvedValue({ id: MEDIA_UUID }),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    cloudMember: {
      create: jest.fn().mockResolvedValue({ id: 'member-1' }),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    follow: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      create: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
    },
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

  const push = {
    send: jest.fn().mockResolvedValue(undefined),
  };

  const classifier = {
    classifyCloudTopic: jest.fn().mockReturnValue({
      primaryTopic: null,
      topics: {},
      matchedTerms: [],
      confidence: 0,
      classificationVersion: 'v1',
    }),
  };

  const storageMocks = {
    isConfigured: jest.fn().mockReturnValue(true),
    buildPublicUrl: jest.fn(
      (key: string) => `https://media.cloudscommunity.com.br/${key}`,
    ),
    createPresignedUploadUrl: jest.fn().mockResolvedValue({
      uploadUrl: 'https://account.r2.cloudflarestorage.com/bucket/signed',
      expiresAt: '2026-11-21T21:00:00.000Z',
    }),
    headObject: jest.fn().mockResolvedValue({
      exists: true,
      contentLength: 1024 * 500,
      contentType: 'image/webp',
    }),
    deleteObject: jest.fn().mockResolvedValue(undefined),
  };

  const storage =
    storageOverride ?? (storageMocks as unknown as CloudMediaStorageService);

  const service = new CloudService(
    prisma as unknown as PrismaService,
    auth as unknown as AuthService,
    push as unknown as PushNotificationsService,
    classifier as unknown as CloudTopicClassifierService,
    storage,
  );

  return { service, prisma, auth, storage: storageMocks, createdCloudBase };
}

describe('CloudMediaStorageService (configuração lazy)', () => {
  const originalEnv: Partial<Record<(typeof R2_ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    for (const key of R2_ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of R2_ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('inicializa sem erro quando variáveis R2_MEDIA_* não estão configuradas e lança 503 sob demanda', async () => {
    const storage = new CloudMediaStorageService();
    expect(storage.isConfigured()).toBe(false);

    expect(() => storage.buildPublicUrl('clouds/2026/11/test.jpg')).toThrow(
      ServiceUnavailableException,
    );
    await expect(
      storage.createPresignedUploadUrl({
        storageKey: 'clouds/2026/11/test.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    await expect(storage.headObject('clouds/2026/11/test.jpg')).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(
      storage.deleteObject('clouds/2026/11/test.jpg'),
    ).resolves.toBeUndefined();
  });

  it('monta publicUrl sem barras duplicadas quando configurado', () => {
    process.env.R2_MEDIA_ACCOUNT_ID = 'acc123';
    process.env.R2_MEDIA_ACCESS_KEY_ID = 'key123';
    process.env.R2_MEDIA_SECRET_ACCESS_KEY = 'secret123';
    process.env.R2_MEDIA_BUCKET = 'clouds-media';
    process.env.R2_MEDIA_PUBLIC_BASE_URL =
      'https://media.cloudscommunity.com.br///';

    const storage = new CloudMediaStorageService();
    expect(storage.isConfigured()).toBe(true);
    expect(storage.buildPublicUrl('/clouds/2026/11/file.webp')).toBe(
      'https://media.cloudscommunity.com.br/clouds/2026/11/file.webp',
    );
  });
});

describe('CloudService mídia de Cloud (presign, create, delete)', () => {
  it('rejeita MIME types não suportados e arquivos acima de 10 MB no presign', async () => {
    const { service, prisma } = setupCloudMediaService();

    await expect(
      service.presignMedia('valid-token', {
        kind: 'IMAGE',
        mimeType: 'image/gif',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.presignMedia('valid-token', {
        kind: 'IMAGE',
        mimeType: 'image/jpeg',
        sizeBytes: CLOUD_MEDIA_LIMITS.IMAGE.maxSizeBytes + 1,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.presignMedia('valid-token', {
        kind: 'IMAGE',
        mimeType: 'image/png',
        sizeBytes: 0,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.presignMedia('valid-token', {
        kind: 'AUDIO',
        mimeType: 'audio/mpeg',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.cloudMedia.create).not.toHaveBeenCalled();
  });

  it('gera presigned URL para vídeo MP4 válido (<= 100 MB) com metadados e rejeita vídeo inválido ou > 100 MB', async () => {
    const { service, prisma, storage } = setupCloudMediaService();

    // Formato de vídeo inválido
    await expect(
      service.presignMedia('valid-token', {
        kind: 'VIDEO',
        mimeType: 'video/webm',
        sizeBytes: 5 * 1024 * 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    // Vídeo acima de 100 MB
    await expect(
      service.presignMedia('valid-token', {
        kind: 'VIDEO',
        mimeType: 'video/mp4',
        sizeBytes: CLOUD_MEDIA_LIMITS.VIDEO.maxSizeBytes + 1,
      }),
    ).rejects.toThrow(BadRequestException);

    // Duração inválida
    await expect(
      service.presignMedia('valid-token', {
        kind: 'VIDEO',
        mimeType: 'video/mp4',
        sizeBytes: 5 * 1024 * 1024,
        durationMs: -100,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.cloudMedia.create).not.toHaveBeenCalled();

    // Vídeo MP4 válido
    const videoSize = 42 * 1024 * 1024;
    const result = await service.presignMedia('valid-token', {
      kind: 'VIDEO',
      mimeType: 'video/mp4',
      sizeBytes: videoSize,
      width: 1920,
      height: 1080,
      durationMs: 15_400,
    });

    expect(result.ok).toBe(true);
    expect(result.mediaId).toBe(MEDIA_UUID);
    expect(result.storageKey).toMatch(
      /^clouds\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.mp4$/,
    );
    expect(storage.createPresignedUploadUrl).toHaveBeenCalledWith({
      storageKey: result.storageKey,
      mimeType: 'video/mp4',
      sizeBytes: videoSize,
      expiresInSeconds: 600,
    });
    expect(prisma.cloudMedia.create).toHaveBeenCalledWith({
      data: {
        ownerId: 'user-1',
        kind: CloudMediaKind.VIDEO,
        status: CloudMediaStatus.PENDING,
        storageKey: result.storageKey,
        url: result.publicUrl,
        mimeType: 'video/mp4',
        sizeBytes: BigInt(videoSize),
        width: 1920,
        height: 1080,
        durationMs: 15_400,
      },
      select: { id: true },
    });
  });

  it('rejeita guest ou usuário não autenticado no presign', async () => {
    const { service, auth } = setupCloudMediaService();
    auth.resolveSession.mockResolvedValueOnce({
      user: { id: 'guest-1', isGuest: true },
    });

    await expect(
      service.presignMedia('guest-token', {
        kind: 'IMAGE',
        mimeType: 'image/png',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('retorna 503 no presign quando variáveis R2_MEDIA_* não estão configuradas sem criar registro PENDING', async () => {
    const saved: Record<string, string | undefined> = {};
    for (const key of R2_ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    try {
      const realUnconfiguredStorage = new CloudMediaStorageService();
      const { service, prisma } = setupCloudMediaService(
        realUnconfiguredStorage,
      );

      await expect(
        service.presignMedia('valid-token', {
          kind: 'IMAGE',
          mimeType: 'image/jpeg',
          sizeBytes: 2048,
        }),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(prisma.cloudMedia.create).not.toHaveBeenCalled();
    } finally {
      for (const key of R2_ENV_KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    }
  });

  it('gera presigned URL, storageKey não previsível e registra CloudMedia PENDING', async () => {
    const { service, prisma, storage } = setupCloudMediaService();

    const result = await service.presignMedia('valid-token', {
      kind: 'IMAGE',
      mimeType: 'image/webp',
      sizeBytes: 2_000_000,
      width: 1200,
      height: 800,
    });

    expect(result.ok).toBe(true);
    expect(result.mediaId).toBe(MEDIA_UUID);
    expect(result.storageKey).toMatch(
      /^clouds\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/,
    );
    expect(result.publicUrl).toBe(
      `https://media.cloudscommunity.com.br/${result.storageKey}`,
    );
    expect(storage.createPresignedUploadUrl).toHaveBeenCalledWith({
      storageKey: result.storageKey,
      mimeType: 'image/webp',
      sizeBytes: 2_000_000,
      expiresInSeconds: 300,
    });
    expect(prisma.cloudMedia.create).toHaveBeenCalledWith({
      data: {
        ownerId: 'user-1',
        kind: CloudMediaKind.IMAGE,
        status: CloudMediaStatus.PENDING,
        storageKey: result.storageKey,
        url: result.publicUrl,
        mimeType: 'image/webp',
        sizeBytes: BigInt(2_000_000),
        width: 1200,
        height: 800,
        durationMs: null,
      },
      select: { id: true },
    });
  });

  it('rejeita mediaId inexistente, de outro usuário, já utilizado ou ausente no R2', async () => {
    const { service, prisma, storage } = setupCloudMediaService();

    // 1. Inexistente
    prisma.cloudMedia.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.create('valid-token', {
        title: 'Teste',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    // 2. De outro usuário
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      id: MEDIA_UUID,
      ownerId: 'other-user',
      kind: CloudMediaKind.IMAGE,
      status: CloudMediaStatus.PENDING,
      cloudId: null,
      deletedAt: null,
      storageKey: 'clouds/2026/11/other.jpg',
    });
    await expect(
      service.create('valid-token', {
        title: 'Teste',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    // 3. Já utilizada (READY / cloudId preenchido)
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      id: MEDIA_UUID,
      ownerId: 'user-1',
      kind: CloudMediaKind.IMAGE,
      status: CloudMediaStatus.READY,
      cloudId: CLOUD_UUID,
      deletedAt: null,
      storageKey: 'clouds/2026/11/used.jpg',
    });
    await expect(
      service.create('valid-token', {
        title: 'Teste',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    // 4. Não enviada ao R2 (headObject exists: false)
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      id: MEDIA_UUID,
      ownerId: 'user-1',
      kind: CloudMediaKind.IMAGE,
      status: CloudMediaStatus.PENDING,
      cloudId: null,
      deletedAt: null,
      storageKey: 'clouds/2026/11/missing.jpg',
    });
    storage.headObject.mockResolvedValueOnce({
      exists: false,
      contentLength: null,
      contentType: null,
    });
    await expect(
      service.create('valid-token', {
        title: 'Teste',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    // 5. Tamanho real no R2 excede 10 MB
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      id: MEDIA_UUID,
      ownerId: 'user-1',
      kind: CloudMediaKind.IMAGE,
      status: CloudMediaStatus.PENDING,
      cloudId: null,
      deletedAt: null,
      storageKey: 'clouds/2026/11/huge.jpg',
    });
    storage.headObject.mockResolvedValueOnce({
      exists: true,
      contentLength: CLOUD_MEDIA_LIMITS.IMAGE.maxSizeBytes + 10,
      contentType: 'image/jpeg',
    });
    await expect(
      service.create('valid-token', {
        title: 'Teste',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.cloud.create).not.toHaveBeenCalled();
  });

  it('vincula CloudMedia READY na criação da Cloud e serializa sizeBytes como number', async () => {
    const { service, prisma, createdCloudBase } = setupCloudMediaService();
    const readyMedia = {
      id: MEDIA_UUID,
      cloudId: CLOUD_UUID,
      ownerId: 'user-1',
      kind: CloudMediaKind.IMAGE,
      status: CloudMediaStatus.READY,
      storageKey: 'clouds/2026/11/photo.webp',
      url: 'https://media.cloudscommunity.com.br/clouds/2026/11/photo.webp',
      mimeType: 'image/webp',
      sizeBytes: BigInt(512_000),
      width: 1080,
      height: 720,
      durationMs: null,
      deletedAt: null,
    };

    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      ...readyMedia,
      cloudId: null,
      status: CloudMediaStatus.PENDING,
    });
    prisma.cloud.findUniqueOrThrow.mockResolvedValueOnce({
      ...createdCloudBase,
      media: readyMedia,
    });

    const result = await service.create('valid-token', {
      title: 'Cloud com foto',
      duration: '30min',
      mediaId: MEDIA_UUID,
    });

    expect(prisma.cloudMedia.updateMany).toHaveBeenCalledWith({
      where: {
        id: MEDIA_UUID,
        ownerId: 'user-1',
        status: CloudMediaStatus.PENDING,
        cloudId: null,
        deletedAt: null,
      },
      data: {
        cloudId: CLOUD_UUID,
        status: CloudMediaStatus.READY,
        sizeBytes: BigInt(512_000),
      },
    });
    expect(result.cloud.media).toEqual({
      id: MEDIA_UUID,
      kind: 'IMAGE',
      url: 'https://media.cloudscommunity.com.br/clouds/2026/11/photo.webp',
      mimeType: 'image/webp',
      sizeBytes: 512_000,
      width: 1080,
      height: 720,
      durationMs: null,
    });
  });

  it('vincula vídeo MP4 até 100 MB na criação da Cloud e rejeita vídeo real acima de 100 MB no headObject', async () => {
    const { service, prisma, storage, createdCloudBase } =
      setupCloudMediaService();
    const videoSize = 60 * 1024 * 1024;
    const readyVideo = {
      id: MEDIA_UUID,
      cloudId: CLOUD_UUID,
      ownerId: 'user-1',
      kind: CloudMediaKind.VIDEO,
      status: CloudMediaStatus.READY,
      storageKey: 'clouds/2026/11/clip.mp4',
      url: 'https://media.cloudscommunity.com.br/clouds/2026/11/clip.mp4',
      mimeType: 'video/mp4',
      sizeBytes: BigInt(videoSize),
      width: 1080,
      height: 1920,
      durationMs: 12_500,
      deletedAt: null,
    };

    // Rejeita se tamanho real no R2 exceder 100 MB
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      ...readyVideo,
      cloudId: null,
      status: CloudMediaStatus.PENDING,
    });
    storage.headObject.mockResolvedValueOnce({
      exists: true,
      contentLength: CLOUD_MEDIA_LIMITS.VIDEO.maxSizeBytes + 1,
      contentType: 'video/mp4',
    });
    await expect(
      service.create('valid-token', {
        title: 'Cloud vídeo grande',
        duration: '30min',
        mediaId: MEDIA_UUID,
      }),
    ).rejects.toThrow(BadRequestException);

    // Aceita vídeo de 60 MB
    prisma.cloudMedia.findUnique.mockResolvedValueOnce({
      ...readyVideo,
      cloudId: null,
      status: CloudMediaStatus.PENDING,
    });
    storage.headObject.mockResolvedValueOnce({
      exists: true,
      contentLength: videoSize,
      contentType: 'video/mp4',
    });
    prisma.cloud.findUniqueOrThrow.mockResolvedValueOnce({
      ...createdCloudBase,
      media: readyVideo,
    });

    const result = await service.create('valid-token', {
      title: 'Cloud com vídeo',
      duration: '30min',
      mediaId: MEDIA_UUID,
    });

    expect(result.cloud.media).toEqual({
      id: MEDIA_UUID,
      kind: 'VIDEO',
      url: 'https://media.cloudscommunity.com.br/clouds/2026/11/clip.mp4',
      mimeType: 'video/mp4',
      sizeBytes: videoSize,
      width: 1080,
      height: 1920,
      durationMs: 12_500,
    });
  });

  it('marca CloudMedia como DELETED e chama deleteObject ao excluir Cloud', async () => {
    const { service, prisma, storage } = setupCloudMediaService();
    prisma.cloud.findFirst.mockResolvedValueOnce({
      id: CLOUD_UUID,
      authorId: 'user-1',
      media: {
        id: MEDIA_UUID,
        status: CloudMediaStatus.READY,
        storageKey: 'clouds/2026/11/delete-me.png',
      },
    });

    await expect(service.delete('valid-token', CLOUD_UUID)).resolves.toEqual({
      ok: true,
    });

    expect(prisma.cloud.update).toHaveBeenCalledWith({
      where: { id: CLOUD_UUID },
      data: {
        deletedAt: expect.any(Date) as unknown,
        status: CloudStatus.ended,
        endedAt: expect.any(Date) as unknown,
      },
    });
    expect(prisma.cloudMedia.update).toHaveBeenCalledWith({
      where: { id: MEDIA_UUID },
      data: {
        status: CloudMediaStatus.DELETED,
        deletedAt: expect.any(Date) as unknown,
      },
    });
    expect(storage.deleteObject).toHaveBeenCalledWith(
      'clouds/2026/11/delete-me.png',
    );
  });

  it('mapCloudMedia omite mídias PENDING ou DELETED', () => {
    expect(
      mapCloudMedia({
        id: MEDIA_UUID,
        kind: 'IMAGE',
        status: 'PENDING',
        url: 'https://media.example.com/a.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: BigInt(100),
        width: null,
        height: null,
        durationMs: null,
        deletedAt: null,
      }),
    ).toBeNull();

    expect(
      mapCloudMedia({
        id: MEDIA_UUID,
        kind: 'IMAGE',
        status: 'READY',
        url: 'https://media.example.com/a.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: BigInt(100),
        width: null,
        height: null,
        durationMs: null,
        deletedAt: new Date(),
      }),
    ).toBeNull();
  });

  it('CloudController encaminha presignMedia e mediaId em create', async () => {
    const cloudService = {
      presignMedia: jest.fn().mockResolvedValue({
        ok: true,
        mediaId: MEDIA_UUID,
        uploadUrl: 'https://r2.example.com/put',
        publicUrl: 'https://cdn.example.com/clouds/2026/11/a.jpg',
        storageKey: 'clouds/2026/11/a.jpg',
        expiresAt: '2026-11-21T21:00:00.000Z',
      }),
      create: jest.fn().mockResolvedValue({
        ok: true,
        userId: 'user-1',
        cloud: { id: CLOUD_UUID },
        leftCloudIds: [],
      }),
    };
    const controller = new CloudController(
      cloudService as never,
      {} as never,
      {} as never,
    );

    const req = { headers: { cookie: 'cc_session=abc' } } as never;
    await controller.presignMedia(
      {
        kind: 'VIDEO',
        mimeType: 'video/mp4',
        sizeBytes: 4096,
        width: 800,
        height: 600,
        durationMs: 5000,
      },
      req,
    );
    expect(cloudService.presignMedia).toHaveBeenCalledWith('abc', {
      kind: 'VIDEO',
      mimeType: 'video/mp4',
      sizeBytes: 4096,
      width: 800,
      height: 600,
      durationMs: 5000,
    });

    await controller.create(
      { title: 'Nova', duration: '10min', mediaId: MEDIA_UUID },
      req,
    );
    expect(cloudService.create).toHaveBeenCalledWith(
      'abc',
      expect.objectContaining({ title: 'Nova', mediaId: MEDIA_UUID }),
      [],
    );
  });
});
