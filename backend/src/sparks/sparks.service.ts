import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CloudMediaStatus, Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { Resend } from 'resend';
import { AuthService } from '../auth/auth.service';
import { CloudMediaStorageService } from '../clouds/cloud-media-storage.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { availableRoomEntry, reserveSparkSlot } from './spark-room-access';
import {
  visibleSequenceSpark,
  visibleSparkProfile,
} from './spark-profile-visibility';
import { SparkNotificationsService } from './spark-notifications.service';
import { loadSparkAffinity, rankSparks } from './spark-affinity';
import type {
  CreateSparkInput,
  ListSparksQuery,
  ListSparksResponse,
  PresignSparkMediaInput,
  PresignSparkMediaResponse,
  SparkPayload,
  ToggleSparkHypeResponse,
} from './sparks.types';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERSONALIZED_WINDOW = 60;
const DISCUSSION_DURATION_MS = 48 * 60 * 60_000;
const REPORT_REASONS = new Map([
  ['spam', 'Spam ou publicidade'],
  ['harassment', 'Assédio ou bullying'],
  ['violence', 'Violência ou ameaças'],
  ['inappropriate', 'Conteúdo impróprio'],
  ['other', 'Outro motivo'],
]);

export const SPARK_MEDIA_LIMITS = {
  allowedMimeType: 'video/mp4',
  maxSizeBytes: 100 * 1024 * 1024,
  maxDurationMs: 60_500,
  maxDimension: 20_000,
  presignExpiresSeconds: 600,
  maxCaptionLength: 500,
  defaultFeedLimit: 10,
  maxFeedLimit: 20,
} as const;

type SparkWithRelations = Prisma.SparkGetPayload<{
  include: {
    author: {
      include: {
        profile: true;
      };
    };
    media: true;
    _count: {
      select: {
        hypes: true;
        comments: true;
      };
    };
  };
}>;

@Injectable()
export class SparksService {
  private readonly logger = new Logger(SparksService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly cloudMediaStorage: CloudMediaStorageService,
    private readonly notifications: SparkNotificationsService,
  ) {}

  async presignMedia(
    token: string | null,
    input: PresignSparkMediaInput,
  ): Promise<PresignSparkMediaResponse> {
    const current = await this.requireRegisteredSession(token);

    const mimeType = input.mimeType?.trim().toLowerCase() ?? '';
    if (mimeType !== SPARK_MEDIA_LIMITS.allowedMimeType) {
      throw new BadRequestException({
        message: 'Formato de vídeo não suportado. Use MP4 (video/mp4).',
      });
    }

    const sizeBytes = input.sizeBytes;
    if (
      typeof sizeBytes !== 'number' ||
      !Number.isInteger(sizeBytes) ||
      sizeBytes <= 0
    ) {
      throw new BadRequestException({
        message: 'Informe um tamanho de arquivo válido.',
      });
    }
    if (sizeBytes > SPARK_MEDIA_LIMITS.maxSizeBytes) {
      throw new BadRequestException({
        message: 'O vídeo excede o limite máximo de 100 MB.',
      });
    }

    const durationMs = input.durationMs;
    if (
      typeof durationMs !== 'number' ||
      !Number.isInteger(durationMs) ||
      durationMs <= 0
    ) {
      throw new BadRequestException({
        message: 'Informe a duração do vídeo em milissegundos.',
      });
    }
    if (durationMs > SPARK_MEDIA_LIMITS.maxDurationMs) {
      throw new BadRequestException({
        message: 'O Spark deve ter no máximo 1 minuto (60 segundos).',
      });
    }

    const width = input.width;
    const height = input.height;
    if (
      typeof width !== 'number' ||
      !Number.isInteger(width) ||
      width <= 0 ||
      width > SPARK_MEDIA_LIMITS.maxDimension ||
      typeof height !== 'number' ||
      !Number.isInteger(height) ||
      height <= 0 ||
      height > SPARK_MEDIA_LIMITS.maxDimension
    ) {
      throw new BadRequestException({
        message: 'Dimensões de vídeo inválidas.',
      });
    }

    const now = new Date();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const storageKey = `sparks/${year}/${month}/${crypto.randomUUID()}.mp4`;

    const publicUrl = this.cloudMediaStorage.buildPublicUrl(storageKey);
    const { uploadUrl, expiresAt } =
      await this.cloudMediaStorage.createPresignedUploadUrl({
        storageKey,
        mimeType,
        sizeBytes,
        expiresInSeconds: SPARK_MEDIA_LIMITS.presignExpiresSeconds,
      });

    const created = await this.prisma.sparkMedia.create({
      data: {
        ownerId: current.user.id,
        status: CloudMediaStatus.PENDING,
        storageKey,
        url: publicUrl,
        mimeType,
        sizeBytes: BigInt(sizeBytes),
        width,
        height,
        durationMs,
      },
      select: { id: true },
    });

    return {
      ok: true,
      mediaId: created.id,
      uploadUrl,
      publicUrl,
      storageKey,
      expiresAt,
    };
  }

  async create(
    token: string | null,
    input: CreateSparkInput,
  ): Promise<{ ok: true; spark: SparkPayload }> {
    const current = await this.requireRegisteredSession(token);

    const mediaId = input.mediaId?.trim() ?? '';
    if (!mediaId || !UUID_RE.test(mediaId)) {
      throw new BadRequestException({
        message: 'Informe um vídeo válido para publicar o Spark.',
      });
    }

    let caption: string | null = null;
    if (input.caption !== undefined) {
      if (typeof input.caption !== 'string') {
        throw new BadRequestException({
          message: 'Legenda inválida.',
        });
      }
      const trimmed = input.caption.trim();
      if (trimmed.length > SPARK_MEDIA_LIMITS.maxCaptionLength) {
        throw new BadRequestException({
          message: `A legenda pode ter no máximo ${SPARK_MEDIA_LIMITS.maxCaptionLength} caracteres.`,
        });
      }
      caption = trimmed.length > 0 ? trimmed : null;
    }

    const pendingMedia = await this.prisma.sparkMedia.findUnique({
      where: { id: mediaId },
    });

    if (
      !pendingMedia ||
      pendingMedia.ownerId !== current.user.id ||
      pendingMedia.status !== CloudMediaStatus.PENDING ||
      pendingMedia.sparkId !== null ||
      pendingMedia.deletedAt !== null
    ) {
      throw new BadRequestException({
        message: 'Vídeo inválido, já utilizado ou não pertence à sua conta.',
      });
    }

    const head = await this.cloudMediaStorage.headObject(
      pendingMedia.storageKey,
    );
    if (!head.exists) {
      throw new BadRequestException({
        message:
          'O envio do vídeo ainda não foi concluído. Tente enviar novamente.',
      });
    }

    if (
      head.contentLength !== null &&
      (head.contentLength <= 0 ||
        head.contentLength > SPARK_MEDIA_LIMITS.maxSizeBytes)
    ) {
      throw new BadRequestException({
        message: 'O vídeo excede o limite máximo de 100 MB.',
      });
    }

    const roomId = input.roomId;
    if (roomId !== undefined && !UUID_RE.test(roomId))
      throw new BadRequestException('Sala inválida.');
    const { createdSpark, notice } = await this.prisma.$transaction(
      async (tx) => {
        if (roomId) await reserveSparkSlot(tx, roomId, current.user.id);
        const spark = await tx.spark.create({
          data: {
            authorId: current.user.id,
            caption,
            ...(roomId ? { roomOnly: true } : {}),
          },
          select: { id: true },
        });

        const linked = await tx.sparkMedia.updateMany({
          where: {
            id: pendingMedia.id,
            ownerId: current.user.id,
            status: CloudMediaStatus.PENDING,
            sparkId: null,
            deletedAt: null,
          },
          data: {
            sparkId: spark.id,
            status: CloudMediaStatus.READY,
            sizeBytes:
              head.contentLength !== null
                ? BigInt(head.contentLength)
                : pendingMedia.sizeBytes,
          },
        });

        if (linked.count !== 1) {
          throw new BadRequestException({
            message: 'Vídeo inválido ou já utilizado em outro Spark.',
          });
        }

        if (roomId)
          await tx.sparkRoomEntry.create({
            data: { roomId, sparkId: spark.id, contributorId: current.user.id },
          });
        const createdSpark = await tx.spark.findUniqueOrThrow({
          where: { id: spark.id },
          include: this.sparkInclude(),
        });
        const notice = roomId
          ? null
          : await this.notifications.publication(tx, current.user.id, {
              sparkId: spark.id,
            });
        return { createdSpark, notice };
      },
    );
    void this.notifications.deliver(notice);

    return {
      ok: true,
      spark: this.mapSpark(createdSpark, false),
    };
  }

  async listFeed(
    token: string | null,
    query: ListSparksQuery = {},
  ): Promise<ListSparksResponse> {
    const session = token ? await this.authService.resolveSession(token) : null;
    const viewerId = session && !session.user.isGuest ? session.user.id : null;

    if (query.mine && !viewerId)
      throw new UnauthorizedException('Entre para ver seus Sparks.');
    if (
      query.authorId !== undefined &&
      (typeof query.authorId !== 'string' || !UUID_RE.test(query.authorId))
    )
      throw new BadRequestException('Perfil inválido.');
    const authorId = query.mine ? viewerId : query.authorId;
    if (query.reposted && !authorId)
      throw new BadRequestException('Informe o perfil dos republicados.');
    const rawLimit = query.limit;
    const limit =
      typeof rawLimit === 'number' && Number.isInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, SPARK_MEDIA_LIMITS.maxFeedLimit)
        : SPARK_MEDIA_LIMITS.defaultFeedLimit;

    const cursor = query.cursor?.trim() || undefined;
    const personalized = cursor?.startsWith('p~')
      ? cursor.split('~').slice(1)
      : null;
    if (
      personalized &&
      (!viewerId ||
        authorId ||
        personalized.length < 2 ||
        personalized.length > PERSONALIZED_WINDOW + 1 ||
        (personalized[0] !== '-' && !UUID_RE.test(personalized[0])) ||
        !personalized.slice(1).every((id) => UUID_RE.test(id)))
    ) {
      throw new BadRequestException({ message: 'Cursor inválido.' });
    }
    if (cursor && !personalized && !UUID_RE.test(cursor)) {
      throw new BadRequestException({ message: 'Cursor inválido.' });
    }

    const offset =
      !cursor &&
      typeof query.offset === 'number' &&
      Number.isInteger(query.offset) &&
      query.offset > 0
        ? query.offset
        : undefined;

    const where: Prisma.SparkWhereInput = {
      deletedAt: null,
      roomOnly: false,
      ...(query.reposted && authorId
        ? {
            reposts: {
              some: { userId: authorId, user: visibleSparkProfile(viewerId) },
            },
          }
        : authorId
          ? { authorId }
          : {}),
      author: visibleSparkProfile(viewerId),
      media: {
        is: {
          status: CloudMediaStatus.READY,
          deletedAt: null,
        },
      },
    };
    const affinity =
      viewerId && !authorId && !cursor && offset === undefined
        ? await loadSparkAffinity(this.prisma, viewerId)
        : null;
    let pageRows: SparkWithRelations[];
    let nextCursor: string | null;
    if (personalized) {
      const [tail, ...ids] = personalized;
      const rows = await this.prisma.spark.findMany({
        where: { ...where, id: { in: ids } },
        include: this.sparkInclude(),
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const remaining = [...new Set(ids)].flatMap((id) => {
        const row = byId.get(id);
        return row ? [row] : [];
      });
      pageRows = remaining.slice(0, limit);
      nextCursor =
        remaining.length > limit
          ? ['p', tail, ...remaining.slice(limit).map((row) => row.id)].join(
              '~',
            )
          : tail === '-'
            ? null
            : tail;
    } else {
      const windowSize = affinity?.authors.size ? PERSONALIZED_WINDOW : limit;
      const rows = await this.prisma.spark.findMany({
        where,
        include: this.sparkInclude(),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: windowSize + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        ...(offset !== undefined ? { skip: offset } : {}),
      });
      const window = rows.slice(0, windowSize);
      const tail = rows.length > windowSize ? window.at(-1)!.id : '-';
      const ranked =
        windowSize > limit && affinity ? rankSparks(window, affinity) : window;
      pageRows = ranked.slice(0, limit);
      nextCursor =
        ranked.length > limit
          ? ['p', tail, ...ranked.slice(limit).map((row) => row.id)].join('~')
          : tail === '-'
            ? null
            : tail;
    }
    const hasMore = nextCursor !== null;

    const hypedIds = new Set<string>();
    if (viewerId && pageRows.length > 0) {
      const hypes = await this.prisma.sparkHype.findMany({
        where: {
          userId: viewerId,
          sparkId: { in: pageRows.map((row) => row.id) },
        },
        select: { sparkId: true },
      });
      for (const hype of hypes) {
        hypedIds.add(hype.sparkId);
      }
    }

    return {
      ok: true,
      sparks: pageRows.map((row) => this.mapSpark(row, hypedIds.has(row.id))),
      nextCursor,
      hasMore,
    };
  }

  async findById(
    token: string | null,
    sparkId: string,
  ): Promise<{ ok: true; spark: SparkPayload }> {
    const id = sparkId?.trim() ?? '';
    if (!UUID_RE.test(id)) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    const session = token ? await this.authService.resolveSession(token) : null;
    const viewerId = session && !session.user.isGuest ? session.user.id : null;

    const spark = await this.prisma.spark.findFirst({
      where: {
        id,
        deletedAt: null,
        roomOnly: false,
        author: visibleSparkProfile(viewerId),
        media: {
          is: {
            status: CloudMediaStatus.READY,
            deletedAt: null,
          },
        },
      },
      include: this.sparkInclude(),
    });

    if (!spark) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    let isHypedByMe = false;
    if (viewerId) {
      const existing = await this.prisma.sparkHype.findUnique({
        where: { sparkId_userId: { sparkId: spark.id, userId: viewerId } },
        select: { id: true },
      });
      isHypedByMe = Boolean(existing);
    }

    return {
      ok: true,
      spark: this.mapSpark(spark, isHypedByMe),
    };
  }

  async comments(
    sparkId: string,
    sequenceId?: string,
    highlightedComment?: string,
    token?: string | null,
  ) {
    const session = token ? await this.authService.resolveSession(token) : null;
    const viewerId = session && !session.user.isGuest ? session.user.id : null;
    await this.requireAvailableSpark(
      sparkId,
      sequenceId,
      this.prisma,
      viewerId,
    );
    const author = { select: { profile: { select: { username: true } } } };
    const select = {
      id: true,
      body: true,
      authorId: true,
      author,
      replyTo: { select: { id: true, body: true, author } },
      _count: { select: { likes: true } },
      likes: {
        where: { userId: viewerId ?? { in: [] } },
        select: { userId: true },
      },
    } satisfies Prisma.SparkCommentSelect;
    const recent = await this.prisma.sparkComment.findMany({
      where: { sparkId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select,
    });
    if (
      highlightedComment &&
      UUID_RE.test(highlightedComment) &&
      !recent.some(({ id }) => id === highlightedComment)
    ) {
      const highlighted = await this.prisma.sparkComment.findFirst({
        where: { id: highlightedComment, sparkId },
        select,
      });
      if (highlighted) recent.unshift(highlighted);
    }
    return recent.map(({ likes, _count, ...comment }) => ({
      ...comment,
      likesCount: _count.likes,
      likedByMe: likes.length > 0,
    }));
  }

  async recordWatch(token: string | null, sparkId: string, watchedMs: unknown) {
    const { user } = await this.requireRegisteredSession(token);
    if (
      typeof watchedMs !== 'number' ||
      !Number.isInteger(watchedMs) ||
      watchedMs < 1
    )
      throw new BadRequestException('Tempo assistido inválido.');
    const { media } = await this.requireAvailableSpark(sparkId);
    if (watchedMs > media.durationMs)
      throw new BadRequestException('Tempo assistido excede a duração.');
    await this.prisma.$executeRaw`
      INSERT INTO "SparkWatchProgress" ("userId", "sparkId", "watchedMs", "updatedAt")
      VALUES (${user.id}::uuid, ${sparkId}::uuid, ${watchedMs}, CURRENT_TIMESTAMP)
      ON CONFLICT ("userId", "sparkId") DO UPDATE SET
        "watchedMs" = EXCLUDED."watchedMs", "updatedAt" = EXCLUDED."updatedAt"
      WHERE EXCLUDED."watchedMs" > "SparkWatchProgress"."watchedMs"
    `;
    return { ok: true };
  }

  async comment(
    token: string | null,
    sparkId: string,
    value: unknown,
    room?: { id: string; hostId: string; publicSequence: boolean },
    replyToId?: unknown,
  ) {
    const session = await this.requireRegisteredSession(token);
    const body = typeof value === 'string' ? value.trim() : '';
    if (!body || body.length > 1000)
      throw new BadRequestException(
        'Escreva um comentário de até 1000 caracteres.',
      );
    if (room) {
      const { comment, notice } = await this.prisma.$transaction(async (tx) => {
        const spark = await this.requireAvailableSpark(
          sparkId,
          room.id,
          tx,
          session.user.id,
        );
        const parent =
          replyToId === undefined
            ? null
            : await this.requireSparkComment(sparkId, replyToId, tx);
        const comment = await tx.sparkComment.create({
          data: {
            sparkId,
            authorId: session.user.id,
            body,
            ...(parent ? { replyToId: parent.id } : {}),
          },
          select: { id: true },
        });
        const notice = await this.notifications.interaction(tx, {
          actorUserId: session.user.id,
          room,
          sparkId,
          authorId: spark.authorId,
          commentId: comment.id,
        });
        return { comment, notice };
      });
      void this.notifications.deliver(notice);
      return comment;
    }
    await this.requireAvailableSpark(
      sparkId,
      undefined,
      this.prisma,
      session.user.id,
    );
    const parent =
      replyToId === undefined
        ? null
        : await this.requireSparkComment(sparkId, replyToId);
    return this.prisma.sparkComment.create({
      data: {
        sparkId,
        authorId: session.user.id,
        body,
        ...(parent ? { replyToId: parent.id } : {}),
      },
      select: { id: true },
    });
  }

  private async requireSparkComment(
    sparkId: string,
    commentId: unknown,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) {
      throw new NotFoundException('Comentário não encontrado.');
    }
    const comment = await db.sparkComment.findFirst({
      where: { id: commentId, sparkId },
      select: { id: true, authorId: true, body: true },
    });
    if (!comment) throw new NotFoundException('Comentário não encontrado.');
    return comment;
  }

  async likeComment(
    token: string | null,
    sparkId: string,
    commentId: string,
    liked: unknown,
    sequenceId?: string,
  ) {
    const { user } = await this.requireRegisteredSession(token);
    if (typeof liked !== 'boolean')
      throw new BadRequestException('Curtida inválida.');
    return this.prisma.$transaction(async (tx) => {
      await this.requireAvailableSpark(sparkId, sequenceId, tx, user.id);
      await this.requireSparkComment(sparkId, commentId, tx);
      const where = { commentId, userId: user.id };
      if (liked)
        await tx.sparkCommentLike.createMany({
          data: [where],
          skipDuplicates: true,
        });
      else await tx.sparkCommentLike.deleteMany({ where });
      const likesCount = await tx.sparkCommentLike.count({
        where: { commentId },
      });
      return { ok: true, likedByMe: liked, likesCount };
    });
  }

  async reportComment(
    token: string | null,
    sparkId: string,
    commentId: string,
    reason: unknown,
    sequenceId?: string,
  ) {
    const { user } = await this.requireRegisteredSession(token);
    if (typeof reason !== 'string' || !REPORT_REASONS.has(reason)) {
      throw new BadRequestException('Selecione um motivo para a denúncia.');
    }
    await this.requireAvailableSpark(sparkId, sequenceId, this.prisma, user.id);
    const comment = await this.requireSparkComment(sparkId, commentId);
    const reporterId = user.id;
    if (comment.authorId === reporterId)
      throw new ForbiddenException(
        'Você não pode denunciar o próprio comentário.',
      );
    const where = { commentId_reporterId: { commentId, reporterId } };
    await this.prisma.sparkCommentReport.createMany({
      data: [{ commentId, reporterId, reason }],
      skipDuplicates: true,
    });
    const report = await this.prisma.sparkCommentReport.findUniqueOrThrow({
      where,
    });
    if (!report.notificationSentAt) {
      await this.notifyReport(
        'DENÚNCIA DE COMENTÁRIO DE SPARK',
        [
          'Spark: ' + sparkId,
          'Comentário: ' + commentId,
          'Autor: ' + comment.authorId,
          'Denunciante: ' + reporterId,
          'Motivo: ' + REPORT_REASONS.get(report.reason),
          '',
          comment.body,
        ],
        'spark-comment-report/' + commentId + '/' + reporterId,
        () =>
          this.prisma.sparkCommentReport.update({
            where,
            data: { notificationSentAt: new Date() },
          }),
      );
    }
    return { ok: true };
  }

  private async requireAvailableSpark(
    id: string,
    sequenceId?: string,
    db: Prisma.TransactionClient = this.prisma,
    viewerId?: string | null,
  ) {
    const spark = await db.spark.findFirst({
      where: {
        ...this.availableSparkWhere(id, sequenceId),
        ...(viewerId === undefined
          ? {}
          : sequenceId
            ? visibleSequenceSpark(viewerId)
            : { author: visibleSparkProfile(viewerId) }),
      },
      select: { authorId: true, media: { select: { durationMs: true } } },
    });
    if (!spark?.media) throw new NotFoundException('Spark não encontrado.');
    return { authorId: spark.authorId, media: spark.media };
  }

  private availableSparkWhere(
    id: string,
    sequenceId?: string,
  ): Prisma.SparkWhereInput {
    if (!UUID_RE.test(id)) throw new NotFoundException('Spark não encontrado.');
    const now = new Date();
    return {
      id,
      ...(sequenceId
        ? {
            roomEntries: {
              some: {
                roomId: sequenceId,
                ...availableRoomEntry(now),
                room: { opensAt: { lte: now }, expiresAt: { gt: now } },
              },
            },
          }
        : { roomOnly: false }),
      deletedAt: null,
      media: { is: { status: CloudMediaStatus.READY, deletedAt: null } },
    };
  }

  private openDiscussion(
    cloud: {
      id: string;
      status: string;
      deletedAt: Date | null;
      startedAt: Date | null;
      createdAt: Date;
    } | null,
    now = Date.now(),
  ) {
    return Boolean(
      cloud &&
      !cloud.deletedAt &&
      cloud.status === 'active' &&
      (cloud.startedAt ?? cloud.createdAt).getTime() + DISCUSSION_DURATION_MS >
        now,
    );
  }

  async engagement(token: string | null, sparkId: string) {
    const { user } = await this.requireRegisteredSession(token);
    await this.requireAvailableSpark(sparkId, undefined, this.prisma, user.id);
    const where = { sparkId_userId: { sparkId, userId: user.id } };
    const [repost, vote, cloud] = await Promise.all([
      this.prisma.sparkRepost.findUnique({ where, select: { sparkId: true } }),
      this.prisma.sparkDiscussionVote.findUnique({
        where,
        select: { sparkId: true },
      }),
      this.prisma.cloud.findUnique({
        where: { sourceSparkId: sparkId },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          startedAt: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      reposted: Boolean(repost),
      interested: Boolean(vote),
      cloudId: this.openDiscussion(cloud) ? (cloud?.id ?? null) : null,
      closed: Boolean(cloud && !this.openDiscussion(cloud)),
    };
  }

  async repost(token: string | null, sparkId: string, reposted: unknown) {
    const { user } = await this.requireRegisteredSession(token);
    if (typeof reposted !== 'boolean')
      throw new BadRequestException('Republicação inválida.');
    await this.requireAvailableSpark(sparkId, undefined, this.prisma, user.id);
    const key = { sparkId, userId: user.id };
    if (reposted)
      await this.prisma.sparkRepost.createMany({
        data: [key],
        skipDuplicates: true,
      });
    else await this.prisma.sparkRepost.deleteMany({ where: key });
    return { reposted };
  }

  async discuss(token: string | null, sparkId: string) {
    const { user } = await this.requireRegisteredSession(token);
    const available = this.availableSparkWhere(sparkId);
    return this.prisma.$transaction(async (tx) => {
      // Serialize votes for the same Spark, including the first vote before a Cloud exists.
      await tx.$queryRaw`SELECT id FROM "Spark" WHERE id = ${sparkId}::uuid FOR UPDATE`;
      const spark = await tx.spark.findFirst({
        where: {
          ...available,
          author: {
            ...visibleSparkProfile(user.id),
            profile: { is: { isPrivate: false } },
          },
        },
        select: { caption: true },
      });
      if (!spark)
        throw new NotFoundException(
          'A conversa está disponível para Sparks públicos.',
        );
      const cloud = await tx.cloud.findUnique({
        where: { sourceSparkId: sparkId },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          startedAt: true,
          createdAt: true,
        },
      });
      if (cloud) {
        await tx.$queryRaw`SELECT id FROM "Cloud" WHERE id = ${cloud.id}::uuid FOR UPDATE`;
        const current = await tx.cloud.findUniqueOrThrow({
          where: { id: cloud.id },
        });
        if (!this.openDiscussion(current))
          return { interested: false, cloudId: null, closed: true };
        const banned = await tx.cloudBan.findUnique({
          where: { cloudId_userId: { cloudId: cloud.id, userId: user.id } },
          select: { id: true },
        });
        if (banned)
          throw new ForbiddenException('Você foi banido desta Cloud.');
      }
      const vote = { sparkId, userId: user.id };
      await tx.sparkDiscussionVote.createMany({
        data: [vote],
        skipDuplicates: true,
      });
      if (cloud) {
        await tx.cloudMember.upsert({
          where: { cloudId_userId: { cloudId: cloud.id, userId: user.id } },
          create: { cloudId: cloud.id, userId: user.id },
          update: { leftAt: null },
        });
        return { interested: true, cloudId: cloud.id, closed: false };
      }
      const participants = await tx.sparkDiscussionVote.findMany({
        where: {
          sparkId,
          user: { status: 'active', isGuest: false, deletedAt: null },
        },
        orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
        select: { userId: true },
      });
      if (participants.length < 2)
        return { interested: true, cloudId: null, closed: false };
      const hostId = participants[0].userId;
      const created = await tx.cloud.create({
        data: {
          authorId: hostId,
          sourceSparkId: sparkId,
          category: 'general',
          duration: '48h',
          startedAt: new Date(),
          title:
            spark.caption?.trim().slice(0, 180) || 'Conversa sobre um Spark',
          members: {
            create: participants.map(({ userId }) => ({
              userId,
              role: userId === hostId ? 'host' : 'member',
            })),
          },
          messages: {
            create: {
              userId: hostId,
              type: 'link',
              content: '/sparks?spark=' + sparkId,
              isPinned: true,
            },
          },
        },
        select: { id: true },
      });
      return { interested: true, cloudId: created.id, closed: false };
    });
  }

  async sharingClouds(token: string | null) {
    const { user } = await this.requireRegisteredSession(token);
    const memberships = await this.prisma.cloudMember.findMany({
      where: {
        userId: user.id,
        leftAt: null,
        cloud: {
          status: 'active',
          deletedAt: null,
          OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }],
        },
      },
      orderBy: { joinedAt: 'desc' },
      take: 25,
      select: { cloud: { select: { id: true, title: true } } },
    });
    return { clouds: memberships.map(({ cloud }) => cloud) };
  }

  async recordShare(id: string): Promise<{ ok: true; sharesCount: number }> {
    const [spark] = await this.prisma.spark.updateManyAndReturn({
      where: this.availableSparkWhere(id),
      data: { sharesCount: { increment: 1 } },
      select: { sharesCount: true },
    });
    if (!spark) throw new NotFoundException('Spark não encontrado.');
    return { ok: true, sharesCount: spark.sharesCount };
  }

  async report(
    token: string | null,
    sparkId: string,
    reason: unknown,
    sequenceId?: string,
  ) {
    const reporter = await this.requireRegisteredSession(token);
    if (typeof reason !== 'string' || !REPORT_REASONS.has(reason)) {
      throw new BadRequestException('Selecione um motivo para a denúncia.');
    }
    const spark = await this.requireAvailableSpark(sparkId, sequenceId);
    const reporterId = reporter.user.id;
    if (spark.authorId === reporterId) {
      throw new ForbiddenException('Você não pode denunciar o próprio Spark.');
    }
    const where = { sparkId_reporterId: { sparkId, reporterId } };
    await this.prisma.sparkReport.createMany({
      data: [{ sparkId, reporterId, reason }],
      skipDuplicates: true,
    });
    const report = await this.prisma.sparkReport.findUniqueOrThrow({ where });

    if (!report.notificationSentAt) {
      await this.notifyReport(
        'DENÚNCIA DE SPARK',
        [
          'Spark: ' + sparkId,
          'Criador: ' + spark.authorId,
          'Denunciante: ' + reporterId,
          'Motivo: ' + REPORT_REASONS.get(report.reason),
        ],
        'spark-report/' + sparkId + '/' + reporterId,
        () =>
          this.prisma.sparkReport.update({
            where,
            data: { notificationSentAt: new Date() },
          }),
      );
    }
    return { ok: true };
  }

  private async notifyReport(
    subject: string,
    lines: string[],
    idempotencyKey: string,
    markSent: () => Promise<unknown>,
  ) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) return;
    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send(
        {
          from:
            process.env.RESEND_FROM_EMAIL?.trim() ||
            'Clouds <no-reply@cloudscommunity.com.br>',
          to: ['cloudscomunidade@gmail.com'],
          subject,
          text: lines.join('\n'),
        },
        { idempotencyKey },
      );
      if (error) throw new Error(error.message);
      await markSent();
    } catch {
      this.logger.warn(
        'A denúncia foi registrada, mas o aviso à moderação falhou: ' +
          idempotencyKey,
      );
    }
  }

  async toggleHype(
    token: string | null,
    sparkId: string,
    liked?: boolean,
  ): Promise<ToggleSparkHypeResponse> {
    const current = await this.requireRegisteredSession(token);
    const id = sparkId?.trim() ?? '';
    if (!UUID_RE.test(id)) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    const spark = await this.prisma.spark.findFirst({
      where: {
        id,
        deletedAt: null,
        roomOnly: false,
        media: {
          is: {
            status: CloudMediaStatus.READY,
            deletedAt: null,
          },
        },
      },
      select: { id: true },
    });

    if (!spark) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const userId = current.user.id;
      let hyped: boolean;
      if (liked !== undefined) {
        hyped = liked;
        if (liked) {
          await tx.sparkHype.createMany({
            data: [{ sparkId: id, userId }],
            skipDuplicates: true,
          });
        } else {
          await tx.sparkHype.deleteMany({ where: { sparkId: id, userId } });
        }
      } else {
        const existing = await tx.sparkHype.findUnique({
          where: { sparkId_userId: { sparkId: id, userId } },
          select: { id: true },
        });
        hyped = !existing;
        if (existing) {
          await tx.sparkHype.delete({ where: { id: existing.id } });
        } else {
          await tx.sparkHype.create({ data: { sparkId: id, userId } });
        }
      }

      const hypesCount = await tx.sparkHype.count({
        where: { sparkId: id },
      });

      return { hyped, hypesCount };
    });

    return {
      ok: true,
      hyped: result.hyped,
      hypesCount: result.hypesCount,
    };
  }

  async delete(token: string | null, sparkId: string): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const id = sparkId?.trim() ?? '';
    if (!UUID_RE.test(id)) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    const spark = await this.prisma.spark.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        media: true,
      },
    });

    if (!spark) {
      throw new NotFoundException({ message: 'Spark não encontrado.' });
    }

    if (spark.authorId !== current.user.id) {
      throw new ForbiddenException({
        message: 'Apenas o autor pode excluir este Spark.',
      });
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.spark.update({
        where: { id: spark.id },
        data: { deletedAt: now },
      });

      if (spark.media) {
        await tx.sparkMedia.update({
          where: { id: spark.media.id },
          data: {
            status: CloudMediaStatus.DELETED,
            deletedAt: now,
          },
        });
      }
    });

    if (spark.media?.storageKey) {
      await this.cloudMediaStorage.deleteObject(spark.media.storageKey);
    }

    return { ok: true };
  }

  private sparkInclude() {
    return {
      author: {
        include: {
          profile: true,
        },
      },
      media: true,
      _count: {
        select: {
          hypes: true,
          comments: true,
        },
      },
    };
  }

  private async requireRegisteredSession(token: string | null) {
    const session = await this.authService.resolveSession(token);
    if (!session) {
      throw new UnauthorizedException({ message: 'Sessão não encontrada.' });
    }
    if (session.user.isGuest) {
      throw new UnauthorizedException({
        message: 'Crie sua conta para realizar esta ação.',
      });
    }
    return session;
  }

  private mapSpark(
    spark: SparkWithRelations,
    isHypedByMe: boolean,
  ): SparkPayload {
    const profile = spark.author.profile;
    const media = spark.media;

    if (!profile) {
      throw new Error('Author profile is required.');
    }
    if (!media) {
      throw new Error('Spark media is required.');
    }

    return {
      id: spark.id,
      caption: spark.caption,
      createdAt: spark.createdAt.toISOString(),
      author: {
        id: spark.author.id,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      },
      media: {
        id: media.id,
        url: media.url,
        mimeType: media.mimeType,
        sizeBytes: Number(media.sizeBytes),
        width: media.width,
        height: media.height,
        durationMs: media.durationMs,
      },
      hypesCount: spark._count.hypes,
      commentsCount: spark._count.comments ?? 0,
      sharesCount: spark.sharesCount,
      isHypedByMe,
    };
  }
}
