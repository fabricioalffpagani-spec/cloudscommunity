import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PushNotificationsService } from '../infrastructure/push/push-notifications.service';

type Publication = { sparkId: string } | { sequenceId: string };
type Location =
  | { sparkId: string; sequenceId?: never; commentId?: never }
  | { sequenceId: string; sparkId?: string; commentId?: string };
type SequenceInteraction = {
  actorUserId: string;
  room: { id: string; hostId: string; publicSequence: boolean };
  sparkId: string;
  authorId: string;
  commentId?: string;
};
type Notice = {
  users: string[];
  title: string;
  body: string;
  url: string;
  tag: string;
};

function eligibleUsers(
  actorUserId: string,
  otherUserId = actorUserId,
): Prisma.UserWhereInput {
  const excluded = [...new Set([actorUserId, otherUserId])];
  return {
    status: 'active',
    deletedAt: null,
    isGuest: false,
    blockedUsers: { none: { blockedId: { in: excluded } } },
    blockedByUsers: { none: { blockerId: { in: excluded } } },
  };
}

@Injectable()
export class SparkNotificationsService {
  constructor(private readonly push: PushNotificationsService) {}

  async publication(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    location: Publication,
  ) {
    const users = await tx.user.findMany({
      where: {
        ...eligibleUsers(actorUserId),
        id: { not: actorUserId },
        following: { some: { followingId: actorUserId } },
      },
      select: { id: true },
    });
    const sequence = 'sequenceId' in location;
    return this.record(
      tx,
      users.map(({ id }) => id),
      actorUserId,
      location,
      sequence ? 'sequence_publication' : 'spark_publication',
      sequence ? 'Nova sequência' : 'Novo Spark',
      sequence ? 'publicou uma sequência.' : 'publicou um Spark.',
    );
  }

  async interaction(tx: Prisma.TransactionClient, input: SequenceInteraction) {
    const { room, actorUserId, authorId, sparkId, commentId } = input;
    const candidates = [...new Set([room.hostId, authorId])].filter(
      (id) => id !== actorUserId,
    );
    if (!candidates.length) return null;
    const users = await tx.user.findMany({
      where: {
        ...eligibleUsers(actorUserId, room.hostId),
        id: { in: candidates },
        sparkRoomMemberships: { none: { roomId: room.id, banned: true } },
        ...(!room.publicSequence
          ? {
              OR: [
                { id: room.hostId },
                { following: { some: { followingId: room.hostId } } },
              ],
            }
          : {}),
      },
      select: { id: true },
    });
    let recipients = users.map(({ id }) => id);
    if (!commentId && recipients.length) {
      const existing = await tx.notification.findMany({
        where: {
          userId: { in: recipients },
          entityType: 'spark_room',
          entityId: room.id,
          AND: [
            { metadata: { path: ['sparkEvent'], equals: 'sequence_like' } },
            { metadata: { path: ['actorUserId'], equals: actorUserId } },
            { metadata: { path: ['sparkId'], equals: sparkId } },
          ],
        },
        select: { userId: true },
      });
      const notified = new Set(existing.map(({ userId }) => userId));
      recipients = recipients.filter((id) => !notified.has(id));
    }
    return this.record(
      tx,
      recipients,
      actorUserId,
      { sequenceId: room.id, sparkId, ...(commentId ? { commentId } : {}) },
      commentId ? 'sequence_comment' : 'sequence_like',
      commentId ? 'Novo comentário na sequência' : 'Nova curtida na sequência',
      commentId
        ? 'comentou em um Spark da sequência.'
        : 'curtiu um Spark da sequência.',
    );
  }

  private async record(
    tx: Prisma.TransactionClient,
    users: string[],
    actorUserId: string,
    location: Location,
    sparkEvent: string,
    title: string,
    action: string,
  ): Promise<Notice | null> {
    if (!users.length) return null;
    const actor = await tx.user.findUnique({
      where: { id: actorUserId },
      select: { profile: { select: { username: true, displayName: true } } },
    });
    const name = actor?.profile?.username
      ? '@' + actor.profile.username
      : actor?.profile?.displayName || 'Um usuário';
    const body = `${name} ${action}`;
    const entity =
      location.sequenceId !== undefined
        ? { entityType: 'spark_room' as const, entityId: location.sequenceId }
        : { entityType: 'spark' as const, entityId: location.sparkId };
    const params = new URLSearchParams();
    if (location.sequenceId) params.set('id', location.sequenceId);
    if (location.sparkId) params.set('spark', location.sparkId);
    if (location.commentId) params.set('comment', location.commentId);
    const url =
      (location.sequenceId ? '/sparks/sequencias?' : '/sparks?') +
      params.toString();
    await tx.notification.createMany({
      data: users.map((userId) => ({
        userId,
        ...entity,
        type: 'system',
        title,
        body,
        metadata: { actorUserId, sparkEvent, ...location },
      })),
    });
    return {
      users,
      title,
      body,
      url,
      tag: [
        sparkEvent,
        entity.entityId,
        location.commentId || actorUserId,
      ].join('-'),
    };
  }

  async deliver(notice: Notice | null) {
    if (!notice) return;
    const { users, ...message } = notice;
    for (let offset = 0; offset < users.length; offset += 20) {
      await Promise.allSettled(
        users
          .slice(offset, offset + 20)
          .map((id) => this.push.send(id, message)),
      );
    }
  }
}
