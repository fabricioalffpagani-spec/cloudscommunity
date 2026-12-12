import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CloudMediaStatus, Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { AuthService } from '../auth/auth.service';
import { CloudMediaStorageService } from '../clouds/cloud-media-storage.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { reserveSparkSlot } from './spark-room-access';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly cloudMediaStorage: CloudMediaStorageService,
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
    const createdSpark = await this.prisma.$transaction(async (tx) => {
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
        await tx.sparkRoomEntry.create({ data: { roomId, sparkId: spark.id } });
      return tx.spark.findUniqueOrThrow({
        where: { id: spark.id },
        include: this.sparkInclude(),
      });
    });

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
        query.mine ||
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
      ...(query.mine && viewerId ? { authorId: viewerId } : {}),
      media: {
        is: {
          status: CloudMediaStatus.READY,
          deletedAt: null,
        },
      },
    };
    const affinity =
      viewerId && !query.mine && !cursor && offset === undefined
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

  async comments(sparkId: string) {
    await this.requirePublicSpark(sparkId);
    return this.prisma.sparkComment.findMany({
      where: { sparkId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select: {
        id: true,
        body: true,
        author: { select: { profile: { select: { username: true } } } },
      },
    });
  }

  async recordWatch(token: string | null, sparkId: string, watchedMs: unknown) {
    const { user } = await this.requireRegisteredSession(token);
    if (
      typeof watchedMs !== 'number' ||
      !Number.isInteger(watchedMs) ||
      watchedMs < 1
    )
      throw new BadRequestException('Tempo assistido inválido.');
    const { media } = await this.requirePublicSpark(sparkId);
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

  async comment(token: string | null, sparkId: string, value: unknown) {
    const session = await this.requireRegisteredSession(token);
    const body = typeof value === 'string' ? value.trim() : '';
    if (!body || body.length > 1000)
      throw new BadRequestException(
        'Escreva um comentário de até 1000 caracteres.',
      );
    await this.requirePublicSpark(sparkId);
    return this.prisma.sparkComment.create({
      data: { sparkId, authorId: session.user.id, body },
      select: { id: true },
    });
  }

  private async requirePublicSpark(id: string) {
    if (!UUID_RE.test(id)) throw new NotFoundException('Spark não encontrado.');
    const spark = await this.prisma.spark.findFirst({
      where: {
        id,
        roomOnly: false,
        deletedAt: null,
        media: { is: { status: 'READY', deletedAt: null } },
      },
      select: { media: { select: { durationMs: true } } },
    });
    if (!spark?.media) throw new NotFoundException('Spark não encontrado.');
    return { media: spark.media };
  }

  async toggleHype(
    token: string | null,
    sparkId: string,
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
      const existing = await tx.sparkHype.findUnique({
        where: { sparkId_userId: { sparkId: id, userId: current.user.id } },
        select: { id: true },
      });

      let hyped: boolean;
      if (existing) {
        await tx.sparkHype.delete({
          where: { id: existing.id },
        });
        hyped = false;
      } else {
        await tx.sparkHype.create({
          data: {
            sparkId: id,
            userId: current.user.id,
          },
        });
        hyped = true;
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
      isHypedByMe,
    };
  }
}
