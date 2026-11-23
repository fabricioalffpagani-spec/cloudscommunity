import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CloudStatus, Prisma, UserStatus } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { DirectMessagesGateway } from '../direct-messages/direct-messages.gateway';
import { mapCloudMedia } from '../clouds/cloud.types';
import {
  MeetResponse,
  CreatorResultsResponse,
  PublicUserProfilePayload,
  ReceivedHypesResponse,
  UserProfileResponse,
  UsersSearchResponse,
} from './users.types';

type UserWithProfile = Prisma.UserGetPayload<{
  include: {
    profile: true;
  };
}>;

const DEFAULT_SEARCH_LIMIT = 10;
const MAX_SEARCH_LIMIT = 10;
const MAX_SEARCH_HISTORY_PER_KIND = 50;

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function searchScore(query: string, user: UserWithProfile) {
  const profile = user.profile;
  if (!profile) {
    return -1;
  }

  if (!query) {
    return 0;
  }

  const normalizedName = normalizeText(profile.displayName);
  const normalizedUsername = normalizeText(profile.username);
  const normalizedBio = normalizeText(profile.bio ?? '');

  if (normalizedUsername === query) return 1000;
  if (normalizedName === query) return 980;
  if (normalizedUsername.startsWith(query)) return 900;
  if (normalizedName.startsWith(query)) return 850;
  if (normalizedUsername.includes(query)) return 750;
  if (normalizedName.includes(query)) return 700;
  if (normalizedBio.includes(query)) return 200;
  return 0;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly pushNotifications: PushNotificationsService,
    private readonly directMessagesGateway: DirectMessagesGateway,
  ) {}

  async search(
    token: string | null,
    queryInput: string,
    limitInput?: string | null,
  ): Promise<UsersSearchResponse> {
    const current = await this.resolveCurrentSession(token);
    const query = normalizeText(queryInput ?? '');
    const parsedLimit = Number.parseInt(limitInput ?? '', 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;

    const candidates = await this.prisma.user.findMany({
      where: {
        status: UserStatus.active,
        deletedAt: null,
        isGuest: false,
      },
      include: {
        profile: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 50,
    });

    const ranked = candidates
      .filter((user) => Boolean(user.profile))
      .map((user) => ({
        user,
        score: searchScore(query, user),
      }))
      .filter(({ score }) => (query ? score > 0 : true))
      .sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }

        return right.user.createdAt.getTime() - left.user.createdAt.getTime();
      })
      .slice(0, limit);

    const users = await Promise.all(
      ranked.map(({ user }) =>
        this.mapPublicProfile(user, current?.user.id ?? null),
      ),
    );

    return {
      ok: true,
      users,
    };
  }

  async getProfile(
    token: string | null,
    identifierInput: string,
  ): Promise<UserProfileResponse> {
    const current = await this.resolveCurrentSession(token);
    const user = await this.findUserByIdentifier(identifierInput);

    if (!user) {
      throw new NotFoundException({
        message: 'Perfil não encontrado.',
      });
    }

    const response: UserProfileResponse = {
      ok: true,
      user: await this.mapPublicProfile(user, current?.user.id ?? null),
    };

    if (
      current &&
      !current.user.isGuest &&
      current.user.id !== user.id &&
      !response.user.isBlockedByMe &&
      !response.user.isBlockedByUser
    ) {
      await this.prisma.profileVisit.upsert({
        where: {
          profileId_visitorId: {
            profileId: user.id,
            visitorId: current.user.id,
          },
        },
        create: { profileId: user.id, visitorId: current.user.id },
        update: {},
      });
    }

    return response;
  }

  async getCreatorResults(
    token: string | null,
  ): Promise<CreatorResultsResponse> {
    const current = await this.requireRegisteredSession(token);
    const authorId = current.user.id;
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const clouds = await this.prisma.cloud.findMany({
      where: { authorId, deletedAt: null },
      select: {
        id: true,
        title: true,
        _count: {
          select: {
            hypes: true,
            members: { where: { userId: { not: authorId } } },
          },
        },
      },
    });
    const cloudIds = clouds.map((cloud) => cloud.id);
    const [
      profileVisitors,
      followers,
      newFollowersLast30Days,
      totalHypes,
      totalMessages,
      uniqueCloudMembers,
      deliveries,
    ] = await Promise.all([
      this.prisma.profileVisit.count({ where: { profileId: authorId } }),
      this.prisma.follow.count({ where: { followingId: authorId } }),
      this.prisma.follow.count({
        where: { followingId: authorId, createdAt: { gte: since } },
      }),
      this.prisma.cloudHype.count({
        where: { cloud: { authorId, deletedAt: null } },
      }),
      this.prisma.cloudMessage.count({
        where: {
          cloud: { authorId, deletedAt: null },
          deletedAt: null,
          type: { not: 'system' },
        },
      }),
      this.prisma.cloudMember.findMany({
        where: { cloudId: { in: cloudIds }, userId: { not: authorId } },
        select: { userId: true },
        distinct: ['userId'],
      }),
      this.prisma.cloudForYouImpression.findMany({
        where: { cloudId: { in: cloudIds } },
        select: { cloudId: true, userId: true, firstSeenAt: true },
      }),
    ]);
    const recipientIds = [
      ...new Set(deliveries.map((delivery) => delivery.userId)),
    ];
    const recommendationMembers = recipientIds.length
      ? await this.prisma.cloudMember.findMany({
          where: {
            cloudId: { in: cloudIds },
            userId: { in: recipientIds },
          },
          select: { cloudId: true, userId: true, joinedAt: true },
        })
      : [];
    const deliveredAt = new Map(
      deliveries.map((delivery) => [
        `${delivery.cloudId}:${delivery.userId}`,
        delivery.firstSeenAt,
      ]),
    );
    const forYouAccesses = new Set(
      recommendationMembers
        .filter((member) => {
          const deliveryAt = deliveredAt.get(
            `${member.cloudId}:${member.userId}`,
          );
          return deliveryAt ? member.joinedAt >= deliveryAt : false;
        })
        .map((member) => member.userId),
    ).size;
    const bestCloud = clouds.reduce<(typeof clouds)[number] | null>(
      (best, cloud) =>
        !best ||
        cloud._count.members > best._count.members ||
        (cloud._count.members === best._count.members &&
          cloud._count.hypes > best._count.hypes)
          ? cloud
          : best,
      null,
    );

    return {
      ok: true,
      results: {
        profileVisitors,
        forYouReach: recipientIds.length,
        forYouAccessRate:
          recipientIds.length > 0
            ? Math.round((forYouAccesses / recipientIds.length) * 1000) / 10
            : null,
        forYouAccesses,
        followers,
        newFollowersLast30Days,
        totalClouds: clouds.length,
        uniqueCloudVisitors: uniqueCloudMembers.length,
        totalHypes,
        totalMessages,
        bestCloud: bestCloud
          ? {
              title: bestCloud.title,
              participants: bestCloud._count.members,
              hypes: bestCloud._count.hypes,
            }
          : null,
      },
    };
  }

  async follow(
    token: string | null,
    identifierInput: string,
  ): Promise<UserProfileResponse> {
    const current = await this.requireRegisteredSession(token);
    const target = await this.requireTargetUser(identifierInput);

    if (target.id === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode seguir seu próprio perfil.',
      });
    }

    await this.ensureUsersCanInteract(current.user.id, target.id);

    const existingFollow = await this.prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: current.user.id,
          followingId: target.id,
        },
      },
    });

    if (!existingFollow) {
      if (target.profile?.isPrivate) {
        await this.createFollowRequest(
          current.user.id,
          target.id,
          current.user.profile?.displayName ?? 'Alguém',
        );
      } else {
        await this.createFollow(
          current.user.id,
          target.id,
          current.user.profile?.displayName ?? 'Alguém',
        );
        this.emitProfileStatsUpdated(current.user.id, target.id);
      }
    }

    return {
      ok: true,
      user: await this.mapPublicProfile(target, current.user.id),
    };
  }

  async unfollow(
    token: string | null,
    identifierInput: string,
  ): Promise<UserProfileResponse> {
    const current = await this.requireRegisteredSession(token);
    const target = await this.requireTargetUser(identifierInput);

    if (target.id === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode deixar de seguir seu próprio perfil.',
      });
    }

    const deleted = await this.prisma.follow.deleteMany({
      where: {
        followerId: current.user.id,
        followingId: target.id,
      },
    });

    await this.cancelFollowRequest(current.user.id, target.id);

    // Remove follow notification when unfollowing
    await this.prisma.notification.deleteMany({
      where: {
        userId: target.id,
        type: 'follow',
        entityId: current.user.id,
      },
    });

    if (deleted.count > 0) {
      this.emitProfileStatsUpdated(current.user.id, target.id);
    }

    return {
      ok: true,
      user: await this.mapPublicProfile(target, current.user.id),
    };
  }

  async getSearchHistory(token: string | null) {
    const current = await this.requireRegisteredSession(token);
    const searches = await this.prisma.searchHistory.findMany({
      where: { userId: current.user.id },
      orderBy: { updatedAt: 'desc' },
      take: MAX_SEARCH_HISTORY_PER_KIND * 3,
      select: {
        query: true,
        kind: true,
        targetId: true,
        subtitle: true,
        avatarUrl: true,
      },
    });
    return { ok: true, searches };
  }

  async saveSearchHistory(
    token: string | null,
    input: {
      query?: string;
      kind?: string;
      targetId?: string;
      subtitle?: string;
      avatarUrl?: string | null;
    },
  ) {
    const current = await this.requireRegisteredSession(token);
    const query = (input.query ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!query)
      throw new BadRequestException({ message: 'Informe uma busca.' });
    const kind =
      input.kind === 'profile' || input.kind === 'cloud' ? input.kind : 'query';
    const targetId = (input.targetId ?? query).trim().slice(0, 255);

    await this.prisma.searchHistory.upsert({
      where: {
        userId_kind_targetId: { userId: current.user.id, kind, targetId },
      },
      create: {
        userId: current.user.id,
        query,
        kind,
        targetId,
        subtitle: input.subtitle?.slice(0, 255) ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
      update: {
        query,
        subtitle: input.subtitle?.slice(0, 255) ?? null,
        avatarUrl: input.avatarUrl ?? null,
        updatedAt: new Date(),
      },
    });
    const staleSearches = await this.prisma.searchHistory.findMany({
      where: { userId: current.user.id, kind },
      orderBy: { updatedAt: 'desc' },
      skip: MAX_SEARCH_HISTORY_PER_KIND,
      select: { id: true },
    });
    if (staleSearches.length) {
      await this.prisma.searchHistory.deleteMany({
        where: { id: { in: staleSearches.map(({ id }) => id) } },
      });
    }
    return this.getSearchHistory(token);
  }

  async clearSearchHistory(token: string | null) {
    const current = await this.requireRegisteredSession(token);
    await this.prisma.searchHistory.deleteMany({
      where: { userId: current.user.id },
    });
    return { ok: true, searches: [] };
  }

  async deleteSearchHistory(
    token: string | null,
    kind: string,
    targetId: string,
  ) {
    const current = await this.requireRegisteredSession(token);
    await this.prisma.searchHistory.deleteMany({
      where: { userId: current.user.id, kind, targetId },
    });
    return this.getSearchHistory(token);
  }

  async block(
    token: string | null,
    identifierInput: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const target = await this.requireTargetUser(identifierInput);
    if (target.id === current.user.id)
      throw new BadRequestException({
        message: 'Você não pode bloquear a si mesmo.',
      });
    const [, removedFollows] = await this.prisma.$transaction([
      this.prisma.userBlock.upsert({
        where: {
          blockerId_blockedId: {
            blockerId: current.user.id,
            blockedId: target.id,
          },
        },
        update: {},
        create: { blockerId: current.user.id, blockedId: target.id },
      }),
      this.prisma.follow.deleteMany({
        where: {
          OR: [
            { followerId: current.user.id, followingId: target.id },
            { followerId: target.id, followingId: current.user.id },
          ],
        },
      }),
      this.prisma.followRequest.deleteMany({
        where: {
          OR: [
            { requesterId: current.user.id, targetId: target.id },
            { requesterId: target.id, targetId: current.user.id },
          ],
        },
      }),
    ]);
    if (removedFollows.count > 0) {
      this.emitProfileStatsUpdated(current.user.id, target.id);
    }
    return { ok: true };
  }

  async unblock(
    token: string | null,
    identifierInput: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const target = await this.requireTargetUser(identifierInput);
    await this.prisma.userBlock.deleteMany({
      where: { blockerId: current.user.id, blockedId: target.id },
    });
    return { ok: true };
  }

  async removeFollower(
    token: string | null,
    identifierInput: string,
    followerId: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const target = await this.requireTargetUser(identifierInput);

    if (target.id !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Você só pode remover seguidores do seu próprio perfil.',
      });
    }

    const deleted = await this.prisma.follow.deleteMany({
      where: { followerId, followingId: current.user.id },
    });
    await this.cancelFollowRequest(followerId, current.user.id);

    // Remove follow notification when removing follower
    await this.prisma.notification.deleteMany({
      where: {
        userId: current.user.id,
        type: 'follow',
        entityId: followerId,
      },
    });

    if (deleted.count > 0) {
      this.emitProfileStatsUpdated(followerId, current.user.id);
    }

    return { ok: true };
  }

  async acceptFollowRequest(
    token: string | null,
    requesterIdentifier: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const requester = await this.requireTargetUser(requesterIdentifier);

    if (requester.id === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode aceitar uma solicitação da sua própria conta.',
      });
    }

    const request = await this.prisma.followRequest.findUnique({
      where: {
        requesterId_targetId: {
          requesterId: requester.id,
          targetId: current.user.id,
        },
      },
    });

    if (!request) {
      throw new NotFoundException({
        message: 'Solicitação para seguir não encontrada.',
      });
    }

    await this.createFollow(
      requester.id,
      current.user.id,
      requester.profile?.displayName ?? 'Alguém',
    );
    this.emitProfileStatsUpdated(requester.id, current.user.id);
    await this.cancelFollowRequest(requester.id, current.user.id);
    const acceptedNotification = await this.prisma.notification.create({
      data: {
        userId: requester.id,
        type: 'system',
        entityType: 'user',
        entityId: current.user.id,
        title: 'Solicitação aceita',
        body: `${current.user.profile?.displayName ?? 'A pessoa'} aceitou sua solicitação para seguir.`,
      },
    });
    await this.pushNotifications.send(requester.id, {
      title: acceptedNotification.title,
      body: acceptedNotification.body,
      url: '/profile?notifications=1',
      tag: acceptedNotification.id,
    });

    return { ok: true };
  }

  async declineFollowRequest(
    token: string | null,
    requesterIdentifier: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    const requester = await this.requireTargetUser(requesterIdentifier);

    if (requester.id === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode recusar uma solicitação da sua própria conta.',
      });
    }

    const request = await this.prisma.followRequest.findUnique({
      where: {
        requesterId_targetId: {
          requesterId: requester.id,
          targetId: current.user.id,
        },
      },
    });

    if (!request) {
      throw new NotFoundException({
        message: 'Solicitação para seguir não encontrada.',
      });
    }

    await this.cancelFollowRequest(requester.id, current.user.id);

    return { ok: true };
  }

  async getFollowers(
    token: string | null,
    identifierInput: string,
  ): Promise<UsersSearchResponse> {
    const current = await this.resolveCurrentSession(token);
    const target = await this.requireTargetUser(identifierInput);

    const followers = await this.prisma.follow.findMany({
      where: { followingId: target.id },
      include: {
        follower: {
          include: {
            profile: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const users: PublicUserProfilePayload[] = [];

    for (const entry of followers) {
      const user = entry.follower;

      if (
        !user.profile ||
        user.status !== UserStatus.active ||
        user.deletedAt !== null
      ) {
        continue;
      }

      users.push(await this.mapPublicProfile(user, current?.user.id ?? null));
    }

    return {
      ok: true,
      users,
    };
  }

  async getUserFollowing(
    token: string | null,
    identifierInput: string,
  ): Promise<UsersSearchResponse> {
    const current = await this.resolveCurrentSession(token);
    const target = await this.requireTargetUser(identifierInput);

    const following = await this.prisma.follow.findMany({
      where: { followerId: target.id },
      include: {
        following: {
          include: {
            profile: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const users: PublicUserProfilePayload[] = [];

    for (const entry of following) {
      const user = entry.following;

      if (
        !user.profile ||
        user.status !== UserStatus.active ||
        user.deletedAt !== null
      ) {
        continue;
      }

      users.push(await this.mapPublicProfile(user, current?.user.id ?? null));
    }

    return {
      ok: true,
      users,
    };
  }

  async getReceivedHypes(
    token: string | null,
    identifierInput: string,
  ): Promise<ReceivedHypesResponse> {
    const current = await this.resolveCurrentSession(token);
    const target = await this.requireTargetUser(identifierInput);
    if (!target.profile?.showHypesCount && target.id !== current?.user.id) {
      throw new ForbiddenException({
        message: 'Este perfil ocultou os hypes recebidos.',
      });
    }
    const hypes = await this.prisma.cloudHype.findMany({
      where: { cloud: { authorId: target.id, deletedAt: null } },
      include: { user: { include: { profile: true } } },
    });

    const grouped = new Map<string, ReceivedHypesResponse['users'][number]>();
    for (const hype of hypes) {
      const profile = hype.user.profile;
      if (
        !profile ||
        hype.user.status !== UserStatus.active ||
        hype.user.deletedAt !== null
      )
        continue;
      const existing = grouped.get(hype.userId);
      if (existing) {
        existing.hypesCount += 1;
      } else {
        grouped.set(hype.userId, {
          id: hype.userId,
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          hypesCount: 1,
        });
      }
    }

    return {
      ok: true,
      users: [...grouped.values()].sort(
        (a, b) =>
          b.hypesCount - a.hypesCount ||
          a.displayName.localeCompare(b.displayName, 'pt-BR'),
      ),
    };
  }

  async getConnectionIds(token: string | null) {
    const current = await this.requireRegisteredSession(token);
    const follows = await this.prisma.follow.findMany({
      where: {
        OR: [{ followerId: current.user.id }, { followingId: current.user.id }],
      },
      select: { followerId: true, followingId: true },
    });
    return {
      ok: true,
      userIds: [
        ...new Set(
          follows.map((follow) =>
            follow.followerId === current.user.id
              ? follow.followingId
              : follow.followerId,
          ),
        ),
      ],
    };
  }

  async following(
    token: string | null,
    sort?: string,
    limit?: string,
  ): Promise<UsersSearchResponse> {
    void sort;
    void limit; // Compatibility parameters; the existing query has fixed ordering.
    const current = await this.requireRegisteredSession(token);

    const following = await this.prisma.follow.findMany({
      where: { followerId: current.user.id },
      include: {
        following: {
          include: {
            profile: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const users: PublicUserProfilePayload[] = [];

    for (const entry of following) {
      const user = entry.following;

      if (
        !user.profile ||
        user.status !== UserStatus.active ||
        user.deletedAt !== null
      ) {
        continue;
      }

      users.push(await this.mapPublicProfile(user, current.user.id));
    }

    return {
      ok: true,
      users,
    };
  }

  async followingContacts(token: string | null) {
    const current = await this.requireRegisteredSession(token);
    const following = await this.prisma.follow.findMany({
      where: {
        followerId: current.user.id,
        following: {
          status: UserStatus.active,
          deletedAt: null,
          profile: { isNot: null },
        },
      },
      select: {
        following: {
          select: {
            id: true,
            profile: {
              select: { username: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      ok: true,
      users: following.flatMap(({ following: user }) =>
        user.profile ? [{ id: user.id, ...user.profile }] : [],
      ),
    };
  }

  async meet(token: string | null): Promise<MeetResponse> {
    const current = await this.resolveCurrentSession(token);
    const currentUserId = current?.user.id ?? null;
    const now = new Date();
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [allHypes, recentHypes, followers, referrals] = await Promise.all([
      this.prisma.cloudHype.findMany({
        where: { cloud: { deletedAt: null } },
        select: { cloud: { select: { authorId: true } } },
      }),
      this.prisma.cloudHype.findMany({
        where: { createdAt: { gte: last24Hours }, cloud: { deletedAt: null } },
        select: { cloud: { select: { authorId: true } } },
      }),
      currentUserId
        ? this.prisma.follow.findMany({
            where: { followingId: currentUserId },
            select: { followerId: true },
          })
        : Promise.resolve([]),
      this.prisma.invitationReferral.groupBy({
        by: ['inviterUserId'],
        where: { creditedAt: { not: null } },
        _count: { _all: true },
      }),
    ]);

    const countAuthors = (entries: Array<{ cloud: { authorId: string } }>) => {
      const counts = new Map<string, number>();
      for (const entry of entries) {
        if (entry.cloud.authorId !== currentUserId) {
          counts.set(
            entry.cloud.authorId,
            (counts.get(entry.cloud.authorId) ?? 0) + 1,
          );
        }
      }
      return counts;
    };

    const popularRecentCounts = countAuthors(recentHypes);
    const popularAllTimeCounts = countAuthors(allHypes);
    for (const referral of referrals) {
      if (referral.inviterUserId !== currentUserId)
        popularAllTimeCounts.set(
          referral.inviterUserId,
          (popularAllTimeCounts.get(referral.inviterUserId) ?? 0) +
            referral._count._all * 10,
        );
    }
    const followerIds = (followers as Array<{ followerId: string }>).map(
      (follower) => follower.followerId,
    );
    const nearbyCounts = new Map<string, number>();
    const nearbyFollowers = new Map<
      string,
      Array<{
        id: string;
        username: string;
        displayName: string;
        avatarUrl: string | null;
        profileUrl: string;
      }>
    >();

    if (followerIds.length > 0) {
      const followedByFollowers = await this.prisma.follow.findMany({
        where: {
          followerId: { in: followerIds },
          ...(currentUserId ? { followingId: { not: currentUserId } } : {}),
          follower: {
            status: UserStatus.active,
            deletedAt: null,
            profile: { isNot: null },
            ...(currentUserId
              ? {
                  blockedUsers: { none: { blockedId: currentUserId } },
                  blockedByUsers: { none: { blockerId: currentUserId } },
                }
              : {}),
          },
        },
        select: {
          followingId: true,
          follower: {
            select: {
              id: true,
              profile: {
                select: { username: true, displayName: true, avatarUrl: true },
              },
            },
          },
        },
      });

      for (const entry of followedByFollowers) {
        if (!entry.follower.profile) continue;
        const profile = entry.follower.profile;
        const list = nearbyFollowers.get(entry.followingId) ?? [];
        list.push({
          id: entry.follower.id,
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          profileUrl: `/users/${encodeURIComponent(profile.username)}`,
        });
        nearbyFollowers.set(entry.followingId, list);
        nearbyCounts.set(
          entry.followingId,
          (nearbyCounts.get(entry.followingId) ?? 0) + 1,
        );
      }
    }

    const rankProfiles = async (counts: Map<string, number>) => {
      const rankedIds = [...counts.entries()]
        .sort(([, left], [, right]) => right - left)
        .slice(0, 10)
        .map(([id]) => id);

      if (rankedIds.length === 0) return [];

      const candidates = await this.prisma.user.findMany({
        where: {
          id: { in: rankedIds },
          status: UserStatus.active,
          deletedAt: null,
          isGuest: false,
        },
        include: { profile: true },
      });
      const byId = new Map(
        candidates
          .filter((candidate) => candidate.profile)
          .map((candidate) => [candidate.id, candidate]),
      );

      return Promise.all(
        rankedIds.flatMap(async (id) => {
          const candidate = byId.get(id);
          if (!candidate) return [];
          return [
            {
              ...(await this.mapPublicProfile(candidate, currentUserId)),
              score: counts.get(id) ?? 0,
            },
          ];
        }),
      );
    };

    const [recentRanked, allTimeRanked, nearbyRanked, newestUsers] =
      await Promise.all([
        rankProfiles(popularRecentCounts),
        rankProfiles(popularAllTimeCounts),
        rankProfiles(nearbyCounts),
        this.prisma.user.findMany({
          where: {
            ...(currentUserId ? { id: { not: currentUserId } } : {}),
            status: UserStatus.active,
            deletedAt: null,
            isGuest: false,
          },
          include: { profile: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
      ]);

    return {
      ok: true,
      popularRecent: recentRanked
        .flat()
        .map(({ score, ...user }) => ({ ...user, hypes: score })),
      popularAllTime: allTimeRanked
        .flat()
        .map(({ score, ...user }) => ({ ...user, hypes: score })),
      nearby: nearbyRanked.flat().map(({ score, ...user }) => ({
        ...user,
        mutualFollowersCount: score,
        mutualFollowers: (nearbyFollowers.get(user.id) ?? [])
          .sort(
            (a, b) =>
              a.displayName.localeCompare(b.displayName, 'pt-BR') ||
              a.username.localeCompare(b.username),
          )
          .slice(0, 4),
      })),
      newUsers: await Promise.all(
        newestUsers
          .filter((candidate) => candidate.profile)
          .map((candidate) => this.mapPublicProfile(candidate, currentUserId)),
      ),
    };
  }

  async getMutualFollowers(token: string | null, identifier: string) {
    const current = await this.requireSession(token);
    const target = await this.requireTargetUser(identifier);
    const entries = await this.prisma.follow.findMany({
      where: {
        followingId: target.id,
        follower: {
          status: UserStatus.active,
          deletedAt: null,
          profile: { isNot: null },
          following: { some: { followingId: current.user.id } },
          blockedUsers: { none: { blockedId: current.user.id } },
          blockedByUsers: { none: { blockerId: current.user.id } },
        },
      },
      select: {
        follower: {
          select: {
            id: true,
            profile: {
              select: { username: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
    });
    const followers = entries.flatMap(({ follower }) =>
      follower.profile
        ? [
            {
              id: follower.id,
              ...follower.profile,
              profileUrl: `/users/${encodeURIComponent(follower.profile.username)}`,
            },
          ]
        : [],
    );
    followers.sort(
      (a, b) =>
        a.displayName.localeCompare(b.displayName, 'pt-BR') ||
        a.username.localeCompare(b.username),
    );
    return { ok: true, followers };
  }

  async getNearbyUsers(token: string | null): Promise<UsersSearchResponse> {
    const current = await this.requireSession(token);

    // Get users that the current user's followers also follow
    const followers = await this.prisma.follow.findMany({
      where: { followingId: current.user.id },
      select: { followerId: true },
    });

    if (followers.length === 0) {
      return { ok: true, users: [] };
    }

    const followerIds = followers.map((f) => f.followerId);

    // Get follows of those followers
    const followsOfFollowers = await this.prisma.follow.findMany({
      where: {
        followerId: { in: followerIds },
        followingId: { not: current.user.id },
      },
      include: {
        following: {
          include: {
            profile: true,
          },
        },
      },
    });

    // Count how many followers also follow each user
    const userFollowCount = new Map<string, number>();
    for (const follow of followsOfFollowers) {
      const userId = follow.followingId;
      userFollowCount.set(userId, (userFollowCount.get(userId) || 0) + 1);
    }

    // Get unique users and sort by follower overlap count
    const uniqueUsers = new Map<string, (typeof followsOfFollowers)[0]>();
    for (const follow of followsOfFollowers) {
      if (!uniqueUsers.has(follow.followingId)) {
        uniqueUsers.set(follow.followingId, follow);
      }
    }

    const sortedUsers = Array.from(uniqueUsers.values())
      .sort((a, b) => {
        const countA = userFollowCount.get(a.followingId) || 0;
        const countB = userFollowCount.get(b.followingId) || 0;
        return countB - countA;
      })
      .slice(0, 20);

    const users: PublicUserProfilePayload[] = [];

    for (const entry of sortedUsers) {
      const user = entry.following;

      if (
        !user.profile ||
        user.status !== UserStatus.active ||
        user.deletedAt !== null
      ) {
        continue;
      }

      users.push(await this.mapPublicProfile(user, current.user.id));
    }

    return {
      ok: true,
      users,
    };
  }

  private async resolveCurrentSession(token: string | null) {
    if (!token) {
      return null;
    }

    const session = await this.authService.resolveSession(token);
    return session ? { ...session, user: session.user } : null;
  }

  private async requireSession(token: string | null) {
    const current = await this.resolveCurrentSession(token);

    if (!current) {
      throw new UnauthorizedException({
        message: 'Sessão não encontrada.',
      });
    }

    return current;
  }

  private async requireRegisteredSession(token: string | null) {
    const current = await this.requireSession(token);
    if (current.user.isGuest) {
      throw new UnauthorizedException({
        message: 'Crie sua conta para realizar esta ação.',
      });
    }
    return current;
  }

  private async requireTargetUser(identifierInput: string) {
    const user = await this.findUserByIdentifier(identifierInput);

    if (!user || !user.profile) {
      throw new NotFoundException({
        message: 'Perfil não encontrado.',
      });
    }

    return user;
  }

  private async findUserByIdentifier(identifierInput: string) {
    const identifier = identifierInput.trim();

    if (!identifier) {
      return null;
    }

    const normalizedUsername = identifier.startsWith('@')
      ? identifier.slice(1)
      : identifier;

    if (isUuid(identifier)) {
      const byId = await this.prisma.user.findUnique({
        where: { id: identifier },
        include: { profile: true },
      });

      if (byId?.profile && !byId.isGuest) {
        return byId;
      }
    }

    const byUsername = await this.prisma.user.findFirst({
      where: {
        isGuest: false,
        profile: {
          username: normalizedUsername,
        },
      },
      include: { profile: true },
    });

    if (byUsername?.profile) {
      return byUsername;
    }

    const normalizedIdentifier = normalizeText(identifier);
    const candidates = await this.prisma.user.findMany({
      where: {
        status: UserStatus.active,
        deletedAt: null,
        isGuest: false,
      },
      include: { profile: true },
      take: 100,
    });

    const byDisplayName = candidates.find((candidate) => {
      const profile = candidate.profile;
      return profile
        ? normalizeText(profile.displayName) === normalizedIdentifier
        : false;
    });

    return byDisplayName?.profile ? byDisplayName : null;
  }

  private async createFollow(
    followerId: string,
    followingId: string,
    followerName: string,
  ) {
    await this.prisma.follow.upsert({
      where: {
        followerId_followingId: {
          followerId,
          followingId,
        },
      },
      update: {},
      create: {
        followerId,
        followingId,
      },
    });

    await this.prisma.followRequest.deleteMany({
      where: {
        requesterId: followerId,
        targetId: followingId,
      },
    });

    await this.prisma.notification.deleteMany({
      where: {
        userId: followingId,
        type: 'follow_request',
        entityId: followerId,
      },
    });

    const followNotification = await this.prisma.notification.create({
      data: {
        userId: followingId,
        type: 'follow',
        entityType: 'follow',
        entityId: followerId,
        title: 'Novo seguidor',
        body: `${followerName} começou a seguir você`,
      },
    });
    await this.pushNotifications.send(followingId, {
      title: followNotification.title,
      body: followNotification.body,
      url: '/profile?notifications=1',
      tag: followNotification.id,
    });
  }

  private emitProfileStatsUpdated(...userIds: string[]) {
    this.directMessagesGateway.emitProfileStatsUpdated(userIds);
  }

  private async createFollowRequest(
    requesterId: string,
    targetId: string,
    requesterName: string,
  ) {
    const existing = await this.prisma.followRequest.findUnique({
      where: {
        requesterId_targetId: {
          requesterId,
          targetId,
        },
      },
    });

    if (existing) {
      return;
    }

    await this.prisma.followRequest.create({
      data: {
        requesterId,
        targetId,
      },
    });

    const requestNotification = await this.prisma.notification.create({
      data: {
        userId: targetId,
        type: 'follow_request',
        entityType: 'follow',
        entityId: requesterId,
        title: 'Solicitação para seguir',
        body: `${requesterName} quer seguir você`,
      },
    });
    await this.pushNotifications.send(targetId, {
      title: requestNotification.title,
      body: requestNotification.body,
      url: '/profile?notifications=1',
      tag: requestNotification.id,
    });
  }

  private async cancelFollowRequest(requesterId: string, targetId: string) {
    await this.prisma.followRequest.deleteMany({
      where: {
        requesterId,
        targetId,
      },
    });

    await this.prisma.notification.deleteMany({
      where: {
        userId: targetId,
        type: 'follow_request',
        entityId: requesterId,
      },
    });
  }

  private async mapPublicProfile(
    user: UserWithProfile,
    currentUserId: string | null,
  ): Promise<PublicUserProfilePayload> {
    const profile = user.profile;

    if (!profile) {
      throw new Error('User profile is required.');
    }

    const [
      followersCount,
      followingCount,
      cloudsCount,
      cloudHypesCount,
      referralCount,
      blockRelation,
    ] = await Promise.all([
      this.prisma.follow.count({ where: { followingId: user.id } }),
      this.prisma.follow.count({ where: { followerId: user.id } }),
      this.prisma.cloud.count({
        where: { authorId: user.id, deletedAt: null },
      }),
      this.prisma.cloudHype.count({
        where: { cloud: { authorId: user.id, deletedAt: null } },
      }),
      this.prisma.invitationReferral.count({
        where: { inviterUserId: user.id, creditedAt: { not: null } },
      }),
      currentUserId && currentUserId !== user.id
        ? this.prisma.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: currentUserId, blockedId: user.id },
                { blockerId: user.id, blockedId: currentUserId },
              ],
            },
            select: { blockerId: true },
          })
        : null,
    ]);
    const hypesCount = cloudHypesCount + referralCount * 10;
    const isFollowing = currentUserId
      ? Boolean(
          await this.prisma.follow.findFirst({
            where: {
              followerId: currentUserId,
              followingId: user.id,
            },
            select: { followerId: true },
          }),
        )
      : false;
    const isFollowRequested =
      currentUserId && !isFollowing
        ? Boolean(
            await this.prisma.followRequest.findUnique({
              where: {
                requesterId_targetId: {
                  requesterId: currentUserId,
                  targetId: user.id,
                },
              },
              select: { requesterId: true },
            }),
          )
        : false;

    const isSelf = currentUserId === user.id;
    const isBlockedByMe = blockRelation?.blockerId === currentUserId;
    const isBlockedByUser = blockRelation?.blockerId === user.id;
    const canViewContent =
      !blockRelation && (isSelf || isFollowing || !profile.isPrivate);

    const cloudVisibilityFilter =
      !isSelf && !isFollowing ? { visibility: 'public' as const } : {};
    const activeClouds = canViewContent
      ? await this.prisma.cloud.findMany({
          where: {
            authorId: user.id,
            deletedAt: null,
            status: CloudStatus.active,
            // Non-followers can only see public clouds even when profile is public
            ...cloudVisibilityFilter,
          },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            content: true,
            duration: true,
            createdAt: true,
            scheduledAt: true,
            visibility: true,
            authorId: true,
            media: true,
            members: {
              where: { leftAt: null },
              orderBy: { joinedAt: 'asc' },
              select: {
                userId: true,
                user: {
                  select: {
                    profile: {
                      select: {
                        displayName: true,
                        username: true,
                        avatarUrl: true,
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : [];

    const serializedActiveClouds = activeClouds.map<
      PublicUserProfilePayload['activeClouds'][number]
    >((cloud) => ({
      id: cloud.id,
      title: cloud.title,
      description: cloud.content,
      duration: cloud.duration,
      createdAt: cloud.createdAt.toISOString(),
      scheduledAt: cloud.scheduledAt?.toISOString() ?? null,
      authorId: cloud.authorId,
      participantProfiles: cloud.members
        .filter((member) => member.user.profile)
        .map((member) => ({
          id: member.userId,
          name: member.user.profile!.displayName,
          username: member.user.profile!.username,
          avatarUrl: member.user.profile!.avatarUrl,
        })),
      visibility: cloud.visibility === 'private' ? 'private' : 'public',
      media: mapCloudMedia(cloud.media),
      href: `/cloud/${cloud.id}?source=for-you`,
    }));

    const endedClouds =
      canViewContent && (isSelf || profile.showArchivedClouds)
        ? await this.prisma.cloud.findMany({
            where: {
              authorId: user.id,
              deletedAt: null,
              status: CloudStatus.ended,
              visibility: 'public',
            },
            orderBy: [{ endedAt: 'desc' }, { createdAt: 'desc' }],
            select: {
              id: true,
              title: true,
              content: true,
              duration: true,
              createdAt: true,
              endedAt: true,
              visibility: true,
              authorId: true,
              media: true,
              members: {
                where: { leftAt: null },
                orderBy: { joinedAt: 'asc' },
                select: {
                  userId: true,
                  user: {
                    select: {
                      profile: {
                        select: {
                          displayName: true,
                          username: true,
                          avatarUrl: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          })
        : [];

    const serializedEndedClouds = endedClouds.map<
      PublicUserProfilePayload['endedClouds'][number]
    >((cloud) => ({
      id: cloud.id,
      title: cloud.title,
      description: cloud.content,
      duration: cloud.duration,
      createdAt: cloud.createdAt.toISOString(),
      endedAt: cloud.endedAt?.toISOString() ?? null,
      authorId: cloud.authorId,
      participantProfiles: cloud.members
        .filter((member) => member.user.profile)
        .map((member) => ({
          id: member.userId,
          name: member.user.profile!.displayName,
          username: member.user.profile!.username,
          avatarUrl: member.user.profile!.avatarUrl,
        })),
      visibility: cloud.visibility === 'private' ? 'private' : 'public',
      media: mapCloudMedia(cloud.media),
      href: `/cloud/${cloud.id}/conversation`,
    }));

    const recloudRecords = canViewContent
      ? await this.prisma.recloud.findMany({
          where: {
            userId: user.id,
            cloud: {
              deletedAt: null,
              author: { deletedAt: null },
              ...(currentUserId
                ? { bans: { none: { userId: currentUserId } } }
                : {}),
              OR: [
                {
                  visibility: 'public',
                  author: { profile: { isPrivate: false } },
                },
                ...(currentUserId
                  ? [
                      {
                        visibility: 'public' as const,
                        authorId: currentUserId,
                      },
                      {
                        visibility: 'public' as const,
                        author: {
                          followers: { some: { followerId: currentUserId } },
                        },
                      },
                      {
                        visibility: 'private' as const,
                        status: CloudStatus.active,
                        OR: [
                          { authorId: currentUserId },
                          { members: { some: { userId: currentUserId } } },
                        ],
                      },
                    ]
                  : []),
              ],
            },
          },
          orderBy: { createdAt: 'desc' },
          include: {
            cloud: {
              include: {
                author: { include: { profile: true } },
                media: true,
                members: {
                  where: { leftAt: null },
                  take: 4,
                  orderBy: { joinedAt: 'asc' },
                  include: { user: { include: { profile: true } } },
                },
              },
            },
          },
        })
      : [];
    const blockedAuthors = currentUserId
      ? await this.prisma.userBlock.findMany({
          where: {
            OR: [{ blockerId: currentUserId }, { blockedId: currentUserId }],
          },
          select: { blockerId: true, blockedId: true },
        })
      : [];
    const blockedIds = new Set(
      blockedAuthors.map((block) =>
        block.blockerId === currentUserId ? block.blockedId : block.blockerId,
      ),
    );
    const reclouds: PublicUserProfilePayload['reclouds'] = recloudRecords
      .filter(
        ({ cloud }) =>
          !blockedIds.has(cloud.authorId) && !!cloud.author.profile,
      )
      .map(({ cloud }) => ({
        id: cloud.id,
        title: cloud.title,
        description: cloud.content,
        duration: cloud.duration,
        createdAt: cloud.createdAt.toISOString(),
        scheduledAt: cloud.scheduledAt?.toISOString() ?? null,
        endedAt: cloud.endedAt?.toISOString() ?? null,
        status: cloud.status === CloudStatus.ended ? 'ended' : 'active',
        authorId: cloud.authorId,
        author: {
          name: cloud.author.profile!.displayName,
          username: cloud.author.profile!.username,
          avatarUrl: cloud.author.profile!.avatarUrl,
        },
        participantProfiles: cloud.members
          .filter((m) => m.user.profile)
          .map((m) => ({
            id: m.userId,
            name: m.user.profile!.displayName,
            avatarUrl: m.user.profile!.avatarUrl,
          })),
        visibility: cloud.visibility,
        media: mapCloudMedia(cloud.media),
        href:
          cloud.status === CloudStatus.ended
            ? `/cloud/${cloud.id}/conversation`
            : `/cloud/${cloud.id}?source=for-you`,
      }));

    const participatingNow =
      canViewContent && (isSelf || profile.showParticipatingNow)
        ? await this.prisma.cloudMember.findFirst({
            where: {
              userId: user.id,
              leftAt: null,
              cloud: {
                deletedAt: null,
                status: CloudStatus.active,
                ...cloudVisibilityFilter,
              },
            },
            orderBy: { joinedAt: 'desc' },
            select: {
              cloud: { select: { id: true, title: true, duration: true } },
            },
          })
        : null;

    return {
      id: user.id,
      username: profile.username,
      name: profile.displayName,
      displayName: profile.displayName,
      bio: profile.bio,
      avatarUrl: profile.avatarUrl,
      coverUrl: profile.coverUrl,
      location: profile.location,
      website: profile.website,
      isPrivate: profile.isPrivate,
      showArchivedClouds: isSelf || profile.showArchivedClouds,
      showParticipatingNow: isSelf || profile.showParticipatingNow,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      followersCount,
      followingCount,
      cloudsCount,
      hypesCount: isSelf || profile.showHypesCount ? hypesCount : 0,
      showHypesCount: isSelf || profile.showHypesCount,
      isFollowing,
      isFollowRequested,
      isBlockedByMe,
      isBlockedByUser,
      isSelf,
      profileUrl: `/users/${profile.username}`,
      activeCloud: serializedActiveClouds[0] ?? null,
      participatingNow: participatingNow
        ? {
            id: participatingNow.cloud.id,
            title: participatingNow.cloud.title,
            duration: participatingNow.cloud.duration,
            href: `/cloud/${participatingNow.cloud.id}`,
          }
        : null,
      reclouds,
      activeClouds: serializedActiveClouds,
      endedClouds: serializedEndedClouds,
    };
  }

  private async ensureUsersCanInteract(
    firstUserId: string,
    secondUserId: string,
  ) {
    const block = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: firstUserId, blockedId: secondUserId },
          { blockerId: secondUserId, blockedId: firstUserId },
        ],
      },
      select: { blockerId: true },
    });

    if (block) {
      throw new ForbiddenException({
        message: 'Não é possível interagir com este perfil.',
      });
    }
  }

  async getInviteContacts(token: string | null): Promise<{
    ok: true;
    contacts: Array<{
      identifier: string;
      displayName: string;
      type: 'email' | 'phone';
    }>;
  }> {
    const current = await this.requireRegisteredSession(token);
    const contacts: Array<{
      identifier: string;
      displayName: string;
      type: 'email' | 'phone';
    }> = [];

    if (current.user.email) {
      contacts.push({
        identifier: current.user.email,
        displayName: current.user.email,
        type: 'email',
      });
    }

    return { ok: true, contacts };
  }

  async invitationPreview(code: string) {
    if (!/^[a-z0-9]{1,7}$/i.test(code)) return { ok: false };
    const normalizedCode = code.toUpperCase();
    const invitation =
      (await this.prisma.invitationCode.findUnique({
        where: { code: normalizedCode },
      })) ??
      (await this.prisma.invitationCode.findUnique({
        where: { legacyCode: normalizedCode },
      }));
    if (!invitation) return { ok: false };
    const user = await this.prisma.user.findUnique({
      where: { id: invitation.userId },
      select: {
        profile: {
          select: { displayName: true, username: true, avatarUrl: true },
        },
      },
    });
    if (!user?.profile) return { ok: false };
    return { ok: true, profile: user.profile };
  }

  async sendInvite(
    token: string | null,
    identifier: string,
  ): Promise<{ ok: true; inviteUrl: string; code: string }> {
    void identifier;
    const current = await this.requireRegisteredSession(token);
    let invitation = await this.prisma.invitationCode.findUnique({
      where: { userId: current.user.id },
    });
    const letters = (current.user.profile?.username ?? 'user')
      .replace(/[^a-z]/gi, '')
      .slice(0, 4)
      .toUpperCase()
      .padEnd(4, 'X');
    const start = randomInt(1000);
    for (let attempt = 0; !invitation && attempt < 1000; attempt++) {
      const code = `${letters}${((start + attempt) % 1000).toString().padStart(3, '0')}`;
      const legacyCollision = await this.prisma.invitationCode.findUnique({
        where: { legacyCode: code },
      });
      if (legacyCollision) continue;
      try {
        invitation = await this.prisma.invitationCode.create({
          data: { userId: current.user.id, code },
        });
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        )
          throw error;
        invitation = await this.prisma.invitationCode.findUnique({
          where: { userId: current.user.id },
        });
      }
    }
    if (!invitation)
      throw new Error('Não foi possível criar o código de convite.');

    const appUrl =
      process.env.APP_WEB_ORIGIN?.split(',')[0]?.trim() ??
      'http://localhost:3000';
    const inviteUrl = `${appUrl}/entrenoclouds?ref=${encodeURIComponent(invitation.code)}`;

    return { ok: true, inviteUrl, code: invitation.code };
  }
}
