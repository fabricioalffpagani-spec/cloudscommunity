import type { Prisma } from '@prisma/client';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../infrastructure/prisma/prisma.service';
import type { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { SparkNotificationsService } from './spark-notifications.service';
import { SparkRoomsService } from './spark-rooms.service';

function setup() {
  const room = {
    id: 'seq',
    hostId: 'host',
    publicSequence: false,
    expiresAt: new Date(Date.now() + 60_000),
  };
  const db = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    sparkRoom: {
      findUnique: jest.fn().mockResolvedValue(room),
      create: jest.fn().mockResolvedValue({ id: room.id }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    sparkRoomMember: {
      findUnique: jest.fn().mockResolvedValue({ banned: false }),
    },
    sparkRoomEntry: {
      findFirst: jest.fn().mockResolvedValue({ spark: { authorId: 'author' } }),
    },
    sparkHype: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([{ id: 'follower' }]),
      findUnique: jest.fn().mockResolvedValue({ profile: { username: 'ana' } }),
    },
    notification: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
    },
  };
  db.$transaction.mockImplementation((operation: (tx: typeof db) => unknown) =>
    operation(db),
  );
  const push = { send: jest.fn().mockResolvedValue(undefined) };
  const notifications = new SparkNotificationsService(
    push as unknown as PushNotificationsService,
  );
  const rooms = new SparkRoomsService(
    db as unknown as PrismaService,
    {} as AuthService,
    push as unknown as PushNotificationsService,
    notifications,
  );
  return {
    room,
    rooms,
    db,
    tx: db as unknown as Prisma.TransactionClient,
    notifications,
    push,
  };
}

describe('Spark and sequence notifications', () => {
  it('notifies eligible followers when a public Spark is published', async () => {
    const { db, tx, notifications, push } = setup();
    const notice = await notifications.publication(tx, 'publisher', {
      sparkId: 'spark',
    });
    await notifications.deliver(notice);
    const [query] = db.user.findMany.mock.calls[0] as [Prisma.UserFindManyArgs];
    expect(query.where).toMatchObject({
      id: { not: 'publisher' },
      following: { some: { followingId: 'publisher' } },
      blockedUsers: { none: { blockedId: { in: ['publisher'] } } },
      blockedByUsers: { none: { blockerId: { in: ['publisher'] } } },
    });
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: 'follower',
          entityType: 'spark',
          entityId: 'spark',
          metadata: {
            actorUserId: 'publisher',
            sparkEvent: 'spark_publication',
            sparkId: 'spark',
          },
        }),
      ],
    });
    expect(push.send).toHaveBeenCalledWith(
      'follower',
      expect.objectContaining({ url: '/sparks?spark=spark' }),
    );
  });

  it('publishes a sequence to followers without triggering the scheduled room notice', async () => {
    const { rooms, db, push } = setup();
    const settings = { title: 'Cinema', description: 'Filmes', perMember: 3 };
    await rooms.create('host', { ...settings, durationMinutes: 30 });
    const [create] = db.sparkRoom.create.mock.calls[0] as [
      { data: { opensAt: Date; expiresAt: Date } },
    ];
    expect(
      create.data.expiresAt.getTime() - create.data.opensAt.getTime(),
    ).toBe(24 * 60 * 60 * 1000);
    expect(db.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: 'follower',
          entityType: 'spark_room',
          entityId: 'seq',
          metadata: {
            actorUserId: 'host',
            sparkEvent: 'sequence_publication',
            sequenceId: 'seq',
          },
        }),
      ],
    });
    expect(push.send).toHaveBeenCalledWith(
      'follower',
      expect.objectContaining({ url: '/sparks/sequencias?id=seq' }),
    );
    await rooms.create('host', {
      ...settings,
      opensAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(db.notification.createMany).toHaveBeenCalledTimes(1);
  });

  it('deletes only a sequence owned by the requesting creator', async () => {
    const { rooms, db } = setup();
    db.sparkRoom.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(rooms.deleteSequence('viewer', 'seq')).rejects.toThrow(
      'Sequência não encontrada.',
    );
    expect(db.sparkRoom.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'seq', hostId: 'viewer', expiresAt: { not: null } },
    });
    await expect(rooms.deleteSequence('host', 'seq')).resolves.toEqual({
      ok: true,
    });
    expect(db.sparkRoom.deleteMany).toHaveBeenNthCalledWith(2, {
      where: { id: 'seq', hostId: 'host', expiresAt: { not: null } },
    });
  });

  it('notifies only for a newly added like and skips a previously notified like', async () => {
    const { db, rooms, push } = setup();
    db.user.findMany.mockResolvedValue([{ id: 'host' }]);
    await rooms.like('viewer', 'seq', 'spark', true);
    db.sparkHype.createMany.mockResolvedValueOnce({ count: 0 });
    await rooms.like('viewer', 'seq', 'spark', true);
    await rooms.like('viewer', 'seq', 'spark', false);
    db.notification.findMany.mockResolvedValueOnce([{ userId: 'host' }]);
    await rooms.like('viewer', 'seq', 'spark', true);
    expect(db.notification.createMany).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(
      'host',
      expect.objectContaining({
        url: '/sparks/sequencias?id=seq&spark=spark',
      }),
    );
  });

  it('keeps private-sequence comments inside the audience and links to the precise comment', async () => {
    const { room, db, tx, notifications, push } = setup();
    db.user.findMany.mockResolvedValue([{ id: 'host' }]);
    const notice = await notifications.interaction(tx, {
      room,
      actorUserId: 'viewer',
      authorId: 'author',
      sparkId: 'spark',
      commentId: 'comment',
    });
    await notifications.deliver(notice);
    const [query] = db.user.findMany.mock.calls[0] as [Prisma.UserFindManyArgs];
    expect(query.where).toMatchObject({
      id: { in: ['host', 'author'] },
      OR: [{ id: 'host' }, { following: { some: { followingId: 'host' } } }],
      sparkRoomMemberships: { none: { roomId: 'seq', banned: true } },
    });
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(
      'host',
      expect.objectContaining({
        url: '/sparks/sequencias?id=seq&spark=spark&comment=comment',
      }),
    );
    await expect(
      notifications.interaction(tx, {
        room,
        actorUserId: 'host',
        authorId: 'host',
        sparkId: 'spark',
        commentId: 'own-comment',
      }),
    ).resolves.toBeNull();
    expect(db.notification.createMany).toHaveBeenCalledTimes(1);
  });
});
