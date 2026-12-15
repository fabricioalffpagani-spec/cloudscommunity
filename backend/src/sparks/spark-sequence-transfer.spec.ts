import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../infrastructure/prisma/prisma.service';
import type { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { SparkRoomsService } from './spark-rooms.service';
import type { SparkNotificationsService } from './spark-notifications.service';

function setup() {
  const expiresAt = new Date(Date.now() + 60_000);
  const db = {
    $queryRaw: jest.fn(),
    sparkRoom: {
      findUnique: jest.fn().mockResolvedValue({
        hostId: 'viewer',
        expiresAt,
        perMember: 2,
        publicSequence: true,
      }),
      findMany: jest.fn(),
    },
    follow: {
      findMany: jest.fn().mockResolvedValue([{ followingId: 'host' }]),
    },
    sparkRoomMember: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ spectator: false, banned: false }),
    },
    sparkRoomEntry: {
      findFirst: jest.fn().mockResolvedValue({
        spark: { roomOnly: false },
        availableUntil: null,
      }),
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn(),
    },
    spark: { findFirst: jest.fn() },
    user: {
      findUnique: jest.fn().mockResolvedValue({ profile: { username: 'ana' } }),
    },
    notification: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation((operation: (tx: typeof db) => unknown) =>
    operation(db),
  );
  const push = { send: jest.fn().mockResolvedValue(undefined) };
  const service = new SparkRoomsService(
    db as unknown as PrismaService,
    {} as AuthService,
    push as unknown as PushNotificationsService,
    {} as SparkNotificationsService,
  );
  const source = {
    hostId: 'host',
    publicSequence: true,
    expiresAt,
  } as Awaited<ReturnType<SparkRoomsService['requireOpenSequence']>>;
  const requireOpen = jest
    .spyOn(service, 'requireOpenSequence')
    .mockResolvedValue(source);
  return { service, db, push, requireOpen, source };
}

describe('add a Spark to an owned sequence', () => {
  it('scopes profile sequences to the host and enforces the host audience on direct playback', async () => {
    const { service, db } = setup();
    db.sparkRoom.findMany.mockResolvedValue([]);
    await expect(service.sequences('viewer', 'host')).resolves.toEqual([]);
    const [directory] = db.sparkRoom.findMany.mock.calls[0] as [
      Prisma.SparkRoomFindManyArgs,
    ];
    expect(directory.where).toMatchObject({
      hostId: 'host',
      host: {
        blockedUsers: { none: { blockedId: 'viewer' } },
        blockedByUsers: { none: { blockerId: 'viewer' } },
        OR: [
          { profile: { is: { isPrivate: false } } },
          { id: 'viewer' },
          { followers: { some: { followerId: 'viewer' } } },
        ],
      },
      OR: [{ publicSequence: true }, { hostId: { in: ['host', 'viewer'] } }],
    });
    await expect(service.detail(null, 'sequence')).rejects.toThrow(
      NotFoundException,
    );
    const [detail] = db.sparkRoom.findMany.mock.calls[1] as [
      Prisma.SparkRoomFindManyArgs,
    ];
    expect(detail.where?.OR?.[1]?.host).toMatchObject({
      profile: { is: { isPrivate: false } },
    });
  });

  it('keeps the Spark id, credits the contributor and notifies the source host only once', async () => {
    const { service, db, push } = setup();
    await service.addToOwnSequence('viewer', 'source', 'spark', 'destination');
    expect(db.sparkRoomEntry.createMany).toHaveBeenCalledWith({
      data: [
        {
          roomId: 'destination',
          sparkId: 'spark',
          contributorId: 'viewer',
          availableUntil: null,
        },
      ],
      skipDuplicates: true,
    });
    const [countQuery] = db.sparkRoomEntry.count.mock.calls[0] as [
      Prisma.SparkRoomEntryCountArgs,
    ];
    expect(countQuery.where).toMatchObject({
      roomId: 'destination',
      contributorId: 'viewer',
    });
    const [notification] = db.notification.create.mock.calls[0] as [
      Prisma.NotificationCreateArgs,
    ];
    expect(notification.data).toMatchObject({
      userId: 'host',
      body: '@ana adicionou um Spark da sua sequência na própria sequência.',
      metadata: {
        actorUserId: 'viewer',
        sequenceId: 'source',
        sparkId: 'spark',
      },
    });
    expect(push.send).toHaveBeenCalledWith(
      'host',
      expect.objectContaining({
        url: '/sparks/sequencias?id=source&spark=spark',
      }),
    );

    db.sparkRoomEntry.createMany.mockResolvedValueOnce({ count: 0 });
    await service.addToOwnSequence('viewer', 'source', 'spark', 'destination');
    expect(db.notification.create).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledTimes(1);
  });

  it('keeps the earliest expiration of an exclusive clip and refuses a private source', async () => {
    const { service, db, requireOpen, source } = setup();
    const earlier = new Date(source.expiresAt.getTime() - 10_000);
    db.sparkRoomEntry.findFirst.mockResolvedValue({
      spark: { roomOnly: true },
      availableUntil: earlier,
    });
    await service.addToOwnSequence('viewer', 'source', 'spark', 'destination');
    expect(db.sparkRoomEntry.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ availableUntil: earlier })],
      }),
    );

    requireOpen.mockResolvedValueOnce({ ...source, publicSequence: false });
    await expect(
      service.addToOwnSequence('viewer', 'source', 'spark', 'destination'),
    ).rejects.toThrow(ForbiddenException);
    expect(db.sparkRoomEntry.createMany).toHaveBeenCalledTimes(1);
  });

  it('does not write or notify when another person owns the destination or the quota is full', async () => {
    const { service, db } = setup();
    db.sparkRoom.findUnique.mockResolvedValueOnce({
      hostId: 'other',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(
      service.addToOwnSequence('viewer', 'source', 'spark', 'destination'),
    ).rejects.toThrow(ForbiddenException);
    db.sparkRoomEntry.count.mockResolvedValueOnce(30);
    await expect(
      service.addToOwnSequence('viewer', 'source', 'spark', 'destination'),
    ).rejects.toThrow(BadRequestException);
    expect(db.sparkRoomEntry.createMany).not.toHaveBeenCalled();
    expect(db.notification.create).not.toHaveBeenCalled();
  });
});

describe('curate Sparks from the feed', () => {
  it.each([
    ['viewer', 30],
    ['collaborator', 5],
  ] as const)(
    'allows %s to reach %i Sparks and rejects the next one',
    async (userId, limit) => {
      const { service, db } = setup();
      db.spark.findFirst.mockResolvedValue({ id: 'spark' });
      db.sparkRoomEntry.count
        .mockResolvedValueOnce(limit - 1)
        .mockResolvedValueOnce(limit);
      await expect(
        service.select(userId, 'destination', 'spark', false),
      ).resolves.toEqual({ ok: true });
      await expect(
        service.select(userId, 'destination', 'another', false),
      ).rejects.toThrow(`${limit} Sparks`);
      expect(db.sparkRoomEntry.upsert).toHaveBeenCalledTimes(1);
    },
  );

  it('returns per-viewer sequence quotas and preserves the configured quota in scheduled rooms', async () => {
    const { service, db, source } = setup();
    const room = {
      hostId: 'viewer',
      expiresAt: source.expiresAt,
      perMember: 2,
      host: {},
      entries: [],
    };
    db.sparkRoom.findMany.mockResolvedValue([
      { ...room, id: 'owned' },
      { ...room, id: 'public', hostId: 'other' },
      { ...room, id: 'scheduled', expiresAt: null },
    ]);
    expect(await service.destinations('viewer')).toMatchObject([
      { id: 'owned', perMember: 30 },
      { id: 'public', perMember: 5 },
      { id: 'scheduled', perMember: 2 },
    ]);
  });

  it('adds a playable public Spark for the creator of the destination sequence', async () => {
    const { service, db } = setup();
    db.spark.findFirst.mockResolvedValue({ id: 'spark' });
    await service.select('viewer', 'destination', 'spark', false);
    const [{ where }] = db.spark.findFirst.mock.calls[0] as [
      Prisma.SparkFindFirstArgs,
    ];
    expect(where).toMatchObject({
      id: 'spark',
      roomOnly: false,
      deletedAt: null,
      author: {
        blockedUsers: { none: { blockedId: 'viewer' } },
        blockedByUsers: { none: { blockerId: 'viewer' } },
      },
      media: { is: { status: 'READY', deletedAt: null } },
    });
    expect(where).not.toHaveProperty('authorId');
    expect(db.sparkRoomEntry.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: {
          roomId: 'destination',
          sparkId: 'spark',
          contributorId: 'viewer',
        },
      }),
    );
  });

  it('keeps contributions from other members restricted to their own Sparks', async () => {
    const { service, db } = setup();
    db.spark.findFirst.mockResolvedValue(null);
    await expect(
      service.select('collaborator', 'destination', 'spark', false),
    ).rejects.toThrow(NotFoundException);
    const [{ where }] = db.spark.findFirst.mock.calls[0] as [
      Prisma.SparkFindFirstArgs,
    ];
    expect(where).toMatchObject({ authorId: 'collaborator', roomOnly: false });
    expect(db.sparkRoomEntry.upsert).not.toHaveBeenCalled();
  });
});
