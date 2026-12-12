import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { lockRoom, requireMember, reserveSparkSlot } from './spark-room-access';

import { loadSparkAffinity, sparkRelevance } from './spark-affinity';

type Input = Record<string, unknown>;
const profile = {
  select: { profile: { select: { displayName: true, username: true } } },
} as const;
const active = { banned: false };
const reactionLifetimeMs = 6000;
const reactionFields = { id: true, emoji: true, createdAt: true } as const;
const roomEmojis = new Set(['❤️', '😂', '🔥', '👏', '😍', '😮']);
const playable = {
  deletedAt: null,
  media: { is: { status: 'READY' as const, deletedAt: null } },
};

function textField(value: unknown, max: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new BadRequestException(label);
  return value.trim();
}

function positive(value: unknown) {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 2147483647
  )
    throw new BadRequestException('Informe um limite inteiro positivo.');
  return value;
}

@Injectable()
export class SparkRoomsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private processing = false;
  private readonly logger = new Logger(SparkRoomsService.name);
  constructor(
    private readonly db: PrismaService,
    private readonly auth: AuthService,
    private readonly push: PushNotificationsService,
  ) {}

  onModuleInit() {
    void this.openDueRooms();
    this.timer = setInterval(() => void this.openDueRooms(), 5000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async user(token: string | null, required = true) {
    const session = token ? await this.auth.resolveSession(token) : null;
    const id = session && !session.user.isGuest ? session.user.id : null;
    if (!id && required)
      throw new UnauthorizedException('Entre na sua conta para participar.');
    return id;
  }

  async list(userId: string | null, roomId?: string, sequences = false) {
    const following =
      userId && (sequences || roomId)
        ? await this.db.follow.findMany({
            where: { followerId: userId },
            select: { followingId: true },
          })
        : [];
    const followedHosts = new Set(following.map((entry) => entry.followingId));
    const visibleSequence: Prisma.SparkRoomWhereInput = {
      expiresAt: { gt: new Date() },
      ...(userId
        ? {
            host: {
              blockedUsers: { none: { blockedId: userId } },
              blockedByUsers: { none: { blockerId: userId } },
            },
          }
        : {}),
      OR: [
        { publicSequence: true },
        {
          hostId: {
            in: [...followedHosts, ...(userId ? [userId] : [])],
          },
        },
      ],
    };
    const rooms = await this.db.sparkRoom.findMany({
      where: roomId
        ? { id: roomId, OR: [{ expiresAt: null }, visibleSequence] }
        : sequences
          ? visibleSequence
          : { expiresAt: null },
      omit: { notifiedAt: true },
      include: {
        host: {
          select: {
            profile: {
              select: { displayName: true, username: true, avatarUrl: true },
            },
          },
        },
        members: {
          where: userId ? { userId } : { userId: { in: [] } },
          select: { banned: true, spectator: true },
        },
        _count: {
          select: {
            members: { where: active },
            entries: { where: { spark: playable } },
          },
        },
      },
      orderBy: { opensAt: 'desc' },
    });
    return rooms.map(({ members, host, _count, ...room }) => ({
      ...room,
      hostName: host.profile?.displayName,
      hostUsername: host.profile?.username,
      hostAvatarUrl: host.profile?.avatarUrl,
      spectator: members[0]?.spectator ?? false,
      joined: members[0]?.banned === false,
      banned: members[0]?.banned === true,
      memberCount: _count.members,
      sparkCount: _count.entries,
      isHost: userId === room.hostId,
      followingHost: followedHosts.has(room.hostId),
    }));
  }

  async sequences(userId: string | null) {
    const rooms = await this.list(userId, undefined, true);
    const affinity = await loadSparkAffinity(this.db, userId);
    const entries = await this.db.sparkRoomEntry.findMany({
      where: {
        roomId: {
          in: rooms
            .filter((room) => room.publicSequence)
            .map((room) => room.id),
        },
        spark: playable,
      },
      select: {
        roomId: true,
        spark: {
          select: {
            id: true,
            authorId: true,
            caption: true,
            _count: {
              select: {
                hypes: {
                  where: {
                    createdAt: { gte: new Date(Date.now() - 86400000) },
                  },
                },
              },
            },
          },
        },
      },
    });
    const popularity = new Map<string, number>();
    const relevance = new Map<string, number[]>();
    for (const { roomId, spark } of entries) {
      popularity.set(
        roomId,
        (popularity.get(roomId) ?? 0) + spark._count.hypes,
      );
      const values = relevance.get(roomId) ?? [];
      values.push(sparkRelevance(spark, affinity));
      relevance.set(roomId, values);
    }
    return rooms
      .filter((room) => !room.banned)
      .map((room) => {
        const [best = 0, second = 0] = (relevance.get(room.id) ?? []).sort(
          (a, b) => b - a,
        );
        const hypes = popularity.get(room.id) ?? 0;
        const affinityScore = best + second / 2;
        const recommended =
          room.publicSequence &&
          !room.isHost &&
          (affinityScore >= 2.5 || hypes >= 5);
        return {
          room: { ...room, recommended },
          score: affinityScore + Math.log1p(hypes),
        };
      })
      .filter(
        ({ room }) => room.isHost || room.followingHost || room.recommended,
      )
      .sort(
        (a, b) =>
          Number(b.room.isHost || b.room.followingHost) -
            Number(a.room.isHost || a.room.followingHost) || b.score - a.score,
      )
      .map(({ room }) => room);
  }

  async detail(userId: string | null, id: string) {
    const [room] = await this.list(userId, id);
    if (!room) throw new NotFoundException('Sala não encontrada.');
    if (room.banned || (!room.joined && !room.expiresAt))
      return { room, serverTime: Date.now() };
    const [queue, messages, members, reactions] = await Promise.all([
      this.db.sparkRoomEntry.findMany({
        where: { roomId: id, spark: playable },
        orderBy: { position: 'asc' },
        select: {
          spark: {
            select: {
              id: true,
              authorId: true,
              caption: true,
              roomOnly: true,
              hypes: {
                where: userId ? { userId } : { userId: { in: [] } },
                select: { id: true },
              },
              _count: { select: { hypes: true } },
              author: profile,
              media: { select: { url: true, durationMs: true } },
            },
          },
        },
      }),
      this.db.sparkRoomMessage.findMany({
        where: { roomId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
        select: { id: true, body: true, user: profile },
      }),
      room.isHost
        ? this.db.sparkRoomMember.findMany({
            where: { roomId: id, banned: false },
            select: { userId: true, user: profile },
          })
        : Promise.resolve<
            Prisma.SparkRoomMemberGetPayload<{
              select: { userId: true; user: typeof profile };
            }>[]
          >([]),
      this.db.sparkRoomReaction.findMany({
        where: {
          roomId: id,
          createdAt: { gt: new Date(Date.now() - reactionLifetimeMs) },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
        select: reactionFields,
      }),
    ]);
    const live = room.opensAt.getTime() <= Date.now();
    return {
      room,
      reactions,
      queue: queue.map(({ spark }) => ({
        id: spark.id,
        mine: spark.authorId === userId,
        caption: spark.caption,
        roomOnly: spark.roomOnly,
        liked: spark.hypes.length > 0,
        likes: spark._count.hypes,
        author:
          spark.author.profile?.displayName ||
          spark.author.profile?.username ||
          spark.authorId,
        url: live ? spark.media?.url : undefined,
        durationMs: spark.media!.durationMs,
      })),
      messages: messages.reverse().map((m) => ({
        id: m.id,
        body: m.body,
        author: m.user.profile?.displayName,
      })),
      members: members.map((m) => ({
        id: m.userId,
        name: m.user.profile?.displayName,
      })),
      serverTime: Date.now(),
    };
  }

  async destinations(userId: string) {
    const rooms = await this.db.sparkRoom.findMany({
      where: {
        OR: [
          { expiresAt: null, opensAt: { gt: new Date() } },
          {
            expiresAt: { gt: new Date() },
            OR: [{ publicSequence: true }, { hostId: userId }],
          },
        ],
        members: { some: { userId, banned: false, spectator: false } },
      },
      orderBy: [{ opensAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        opensAt: true,
        expiresAt: true,
        perMember: true,
        host: profile,
        entries: {
          where: { spark: { authorId: userId, ...playable } },
          select: { sparkId: true },
        },
      },
    });
    return rooms.map(({ host, entries, ...room }) => ({
      ...room,
      hostName:
        host.profile?.displayName ?? host.profile?.username ?? 'anfitrião',
      selectedIds: entries.map((entry) => entry.sparkId),
    }));
  }

  async library(userId: string) {
    return this.db.spark.findMany({
      where: { authorId: userId, roomOnly: false, ...playable },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        caption: true,
        createdAt: true,
        media: { select: { url: true } },
      },
    });
  }

  create(hostId: string, input: Input) {
    const isSequence = input.durationMinutes !== undefined;
    const minutes = isSequence ? positive(input.durationMinutes) : 0;
    if (minutes > 1440)
      throw new BadRequestException('A sequência pode durar até 24 horas.');
    const opensAt = isSequence
      ? new Date()
      : new Date(typeof input.opensAt === 'string' ? input.opensAt : '');
    if (!isSequence && !(opensAt.getTime() > Date.now()))
      throw new BadRequestException(
        'Escolha um horário de abertura no futuro.',
      );
    return this.db.sparkRoom.create({
      data: {
        hostId,
        opensAt,
        ...(isSequence
          ? {
              expiresAt: new Date(opensAt.getTime() + minutes * 60000),
              publicSequence: input.publicSequence === true,
              notifiedAt: opensAt,
            }
          : {}),
        title: textField(
          input.title,
          100,
          'Informe o nome da sala (até 100 caracteres).',
        ),
        description: textField(
          input.description,
          2000,
          'Descreva a sala e suas regras (até 2000 caracteres).',
        ),
        perMember: positive(input.perMember),
        capacity: input.capacity == null ? null : positive(input.capacity),
        members: { create: { userId: hostId } },
      },
      select: { id: true },
    });
  }

  async join(userId: string, roomId: string, role: unknown = 'collaborator') {
    if (role !== 'spectator' && role !== 'collaborator')
      throw new BadRequestException('Modo de participação inválido.');
    const notice = await this.db.$transaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      if (
        room.expiresAt &&
        room.hostId !== userId &&
        (await tx.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: room.hostId, blockedId: userId },
              { blockerId: userId, blockedId: room.hostId },
            ],
          },
          select: { blockerId: true },
        }))
      )
        throw new ForbiddenException('Esta sequência está indisponível.');
      if (room.expiresAt && !room.publicSequence && room.hostId !== userId) {
        const follows = await tx.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: userId,
              followingId: room.hostId,
            },
          },
        });
        if (!follows || role === 'collaborator')
          throw new ForbiddenException(
            'Esta sequência aceita contribuições apenas do criador.',
          );
      }
      const existing = await tx.sparkRoomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
      });
      if (existing?.banned)
        throw new ForbiddenException('O anfitrião removeu você desta sala.');
      if (existing) {
        if (
          room.expiresAt &&
          room.publicSequence &&
          existing.spectator &&
          role === 'collaborator'
        ) {
          await tx.sparkRoomMember.update({
            where: { roomId_userId: { roomId, userId } },
            data: { spectator: false },
          });
        }
        return;
      }
      const count = await tx.sparkRoomMember.count({
        where: { roomId, ...active },
      });
      if (room.capacity && count >= room.capacity)
        throw new BadRequestException('Esta sala está lotada.');
      await tx.sparkRoomMember.create({
        data: { userId, roomId, spectator: role === 'spectator' },
      });
      if (room.opensAt.getTime() > Date.now())
        return this.notify(
          tx,
          roomId,
          [room.hostId],
          room.title,
          count === 1
            ? '1 pessoa aguarda a abertura da sua sala.'
            : count + ' pessoas aguardam a abertura da sua sala.',
        );
    });
    if (notice) await this.deliver(notice);
    return { ok: true };
  }

  async settings(userId: string, roomId: string, input: Input) {
    return this.db.$transaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      if (room.hostId !== userId) throw new ForbiddenException();
      const capacity = input.capacity == null ? null : positive(input.capacity);
      const perMember = positive(input.perMember);
      const count = await tx.sparkRoomMember.count({
        where: { roomId, ...active },
      });
      if (capacity && capacity < count)
        throw new BadRequestException(
          'O limite precisa comportar os participantes atuais.',
        );
      const contributors = await tx.spark.groupBy({
        by: ['authorId'],
        where: { roomEntries: { some: { roomId } }, ...playable },
        _count: true,
      });
      if (contributors.some((c) => c._count > perMember))
        throw new BadRequestException(
          'Já há participantes com mais Sparks que esse limite.',
        );
      return tx.sparkRoom.update({
        where: { id: roomId },
        data: { capacity, perMember },
      });
    });
  }

  async ban(userId: string, roomId: string, target: string) {
    return this.db.$transaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      if (room.hostId !== userId || target === userId)
        throw new ForbiddenException();
      await requireMember(tx, roomId, target);
      await tx.sparkRoomMember.update({
        where: { roomId_userId: { roomId, userId: target } },
        data: { banned: true },
      });
      if (room.opensAt.getTime() > Date.now())
        await tx.sparkRoomEntry.deleteMany({
          where: { roomId, spark: { authorId: target } },
        });
      return { ok: true };
    });
  }

  async select(
    userId: string,
    roomId: string,
    sparkId: string,
    remove: boolean,
  ) {
    return this.db.$transaction(async (tx) => {
      if (remove) {
        const room = await lockRoom(tx, roomId);
        await requireMember(tx, roomId, userId);
        if (!room.expiresAt && room.opensAt.getTime() <= Date.now())
          throw new BadRequestException('A sequência já começou.');
        await tx.sparkRoomEntry.deleteMany({
          where: { roomId, sparkId, spark: { authorId: userId } },
        });
      } else {
        await reserveSparkSlot(tx, roomId, userId, sparkId);
        const spark = await tx.spark.findFirst({
          where: {
            id: sparkId,
            authorId: userId,
            roomOnly: false,
            ...playable,
          },
        });
        if (!spark) throw new NotFoundException('Spark indisponível.');
        await tx.sparkRoomEntry.upsert({
          where: { roomId_sparkId: { roomId, sparkId } },
          update: {},
          create: { roomId, sparkId },
        });
      }
      return { ok: true };
    });
  }

  async like(userId: string, roomId: string, sparkId: string, liked: unknown) {
    if (typeof liked !== 'boolean')
      throw new BadRequestException('Curtida inválida.');
    return this.db.$transaction(async (tx) => {
      await lockRoom(tx, roomId);
      await requireMember(tx, roomId, userId);
      const entry = await tx.sparkRoomEntry.findFirst({
        where: { roomId, sparkId, spark: playable },
        select: { position: true },
      });
      if (!entry) throw new NotFoundException('Spark indisponível nesta sala.');
      if (liked)
        await tx.sparkHype.createMany({
          data: [{ sparkId, userId }],
          skipDuplicates: true,
        });
      else await tx.sparkHype.deleteMany({ where: { sparkId, userId } });
      return { ok: true };
    });
  }

  async chat(userId: string, roomId: string, body: unknown) {
    return this.db.$transaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      await requireMember(tx, roomId, userId);
      if (room.opensAt.getTime() > Date.now())
        throw new BadRequestException('O chat abre junto com a sala.');
      return tx.sparkRoomMessage.create({
        data: {
          roomId,
          userId,
          body: textField(
            body,
            1000,
            'Escreva uma mensagem de até 1000 caracteres.',
          ),
        },
        select: { id: true },
      });
    });
  }

  async react(userId: string, roomId: string, emoji: unknown) {
    if (typeof emoji !== 'string' || !roomEmojis.has(emoji)) {
      throw new BadRequestException('Escolha um emoji da sala.');
    }
    return this.db.$transaction(async (tx) => {
      const room = await lockRoom(tx, roomId);
      await requireMember(tx, roomId, userId);
      if (room.opensAt.getTime() > Date.now())
        throw new BadRequestException(
          'As reações começam quando a sala abrir.',
        );
      return tx.sparkRoomReaction.create({
        data: { roomId, emoji },
        select: reactionFields,
      });
    });
  }

  private async notify(
    tx: Prisma.TransactionClient,
    roomId: string,
    users: string[],
    title: string,
    body: string,
  ) {
    await tx.notification.createMany({
      data: users.map((userId) => ({
        userId,
        entityType: 'spark_room',
        entityId: roomId,
        type: 'system',
        title,
        body,
      })),
    });
    return { users, title, body, roomId };
  }

  private async deliver(n: {
    users: string[];
    title: string;
    body: string;
    roomId: string;
  }) {
    await Promise.allSettled(
      n.users.map((id) =>
        this.push.send(id, {
          title: n.title,
          body: n.body,
          url: '/sparks/juntos?room=' + n.roomId,
          tag: 'spark-room-' + n.roomId,
        }),
      ),
    );
  }

  private async openDueRooms() {
    if (this.processing) return;
    this.processing = true;
    try {
      await this.db.sparkRoomReaction.deleteMany({
        where: { createdAt: { lt: new Date(Date.now() - reactionLifetimeMs) } },
      });
      const due = await this.db.sparkRoom.findMany({
        where: { opensAt: { lte: new Date() }, notifiedAt: null },
        take: 50,
        orderBy: { opensAt: 'asc' },
        select: { id: true },
      });
      for (const { id } of due) {
        const notice = await this.db.$transaction(async (tx) => {
          const room = await lockRoom(tx, id);
          if (room.notifiedAt) return;
          const members = await tx.sparkRoomMember.findMany({
            where: { roomId: id, ...active },
            select: { userId: true },
          });
          await tx.sparkRoom.update({
            where: { id },
            data: { notifiedAt: new Date() },
          });
          return this.notify(
            tx,
            id,
            members.map((m) => m.userId),
            room.title,
            'A sala abriu! Entre para assistir aos Sparks com o grupo.',
          );
        });
        if (notice) await this.deliver(notice);
      }
    } catch (error) {
      this.logger.error(
        'Falha ao notificar abertura das salas de Sparks',
        error,
      );
    } finally {
      this.processing = false;
    }
  }
}
