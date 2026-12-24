import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CloudMediaKind,
  CloudMediaStatus,
  CloudMode,
  CloudStatus,
  CloudVisibility,
  Prisma,
} from '@prisma/client';
import * as crypto from 'crypto';
import { Resend } from 'resend';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { PushNotificationsService } from '../infrastructure/push/push-notifications.service';
import { visibleSparkProfile } from '../sparks/spark-profile-visibility';
import { CloudMediaStorageService } from './cloud-media-storage.service';
import { CloudTopicClassifierService } from './topic-classification/cloud-topic-classifier.service';
import { TOPIC_DEFINITIONS } from './topic-classification/topic-classification.config';
import type { TopicId } from './topic-classification/topic-classification.types';
import {
  CloudInvitePayload,
  CloudMessagePayload,
  CloudMention,
  CloudMessageReactionPayload,
  CloudPayload,
  CreateCloudInput,
  CreateCloudMessageInput,
  ListCloudMessagesQuery,
  PresignCloudMediaInput,
  PresignCloudMediaResponse,
  TrendingTopicPayload,
  UpdateCloudInput,
  mapCloudMedia,
} from './cloud.types';

const ALLOWED_DURATIONS = ['10min', '30min', '2h', '5h', '24h'] as const;
const RAPID_HYPES_THRESHOLD = 5;
const RAPID_HYPES_WINDOW_MS = 15 * 60 * 1000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRESIGN_EXPIRES_SECONDS = 300;
const VIDEO_PRESIGN_EXPIRES_SECONDS = 600;
const MAX_MEDIA_DIMENSION = 20_000;
const MAX_MEDIA_DURATION_MS = 24 * 60 * 60 * 1000;

export const CLOUD_MEDIA_LIMITS = {
  IMAGE: {
    maxSizeBytes: 10 * 1024 * 1024,
    allowedMimeTypes: {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    } as Record<string, string>,
  },
  VIDEO: {
    maxSizeBytes: 100 * 1024 * 1024,
    allowedMimeTypes: {
      'video/mp4': 'mp4',
    } as Record<string, string>,
  },
} as const;

type CloudWithRelations = Prisma.CloudGetPayload<{
  include: {
    author: {
      include: {
        profile: true;
      };
    };
    originCloud: { select: { id: true; title: true } };
    media: true;
    members: {
      orderBy: { joinedAt: 'asc' };
      include: {
        user: {
          include: {
            profile: true;
          };
        };
      };
    };
    _count: {
      select: {
        hypes: true;
        members: { where: { leftAt: null } };
      };
    };
  };
}>;

type CloudMessageWithRelations = Prisma.CloudMessageGetPayload<{
  include: {
    user: {
      include: {
        profile: true;
      };
    };
    replyToMessage: {
      include: {
        user: {
          include: {
            profile: true;
          };
        };
      };
    };
    reactions: {
      include: {
        user: {
          include: {
            profile: true;
          };
        };
      };
    };
  };
}>;

const DURATION_TO_SECONDS: Record<string, number> = {
  '10min': 10 * 60,
  '30min': 30 * 60,
  '2h': 2 * 60 * 60,
  '5h': 5 * 60 * 60,
  '24h': 24 * 60 * 60,
  '48h': 48 * 60 * 60,
};

function normalizeDuration(
  value: string,
): (typeof ALLOWED_DURATIONS)[number] | null {
  const compactValue = value.trim().toLowerCase().replace(/[\s.]/g, '');
  const aliases: Record<string, (typeof ALLOWED_DURATIONS)[number]> = {
    '10min': '10min',
    '10m': '10min',
    '10minutos': '10min',
    '30min': '30min',
    '30m': '30min',
    '30minutos': '30min',
    '2h': '2h',
    '2horas': '2h',
    '5h': '5h',
    '5horas': '5h',
    '24h': '24h',
    '24horas': '24h',
  };

  return aliases[compactValue] ?? null;
}

@Injectable()
export class CloudService {
  private readonly resend: Resend | null;
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly pushNotifications: PushNotificationsService,
    private readonly topicClassifier: CloudTopicClassifierService,
    @Optional()
    private readonly cloudMediaStorage: CloudMediaStorageService = new CloudMediaStorageService(),
  ) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    this.resend = apiKey ? new Resend(apiKey) : null;
  }

  async findById(
    token: string | null,
    cloudId: string,
    visitorIp = 'unknown',
  ): Promise<{ ok: true; cloud: CloudPayload }> {
    const session = await this.authService.resolveSession(token);
    await this.expireDueClouds();

    const UUID_RE =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID_RE.test(cloudId)) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    // Block banned users from accessing the cloud
    if (session) {
      const ban = await this.prisma.cloudBan.findUnique({
        where: { cloudId_userId: { cloudId, userId: session.user.id } },
      });
      if (ban) {
        throw new NotFoundException({ message: 'Cloud não encontrada.' });
      }
    }

    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
      include: this.cloudInclude(),
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.scheduledAt && cloud.scheduledAt.getTime() > Date.now()) {
      throw new NotFoundException({
        message: 'Esta Cloud ainda não estreou.',
      });
    }

    if (session) {
      await this.requireCloudVisibility(cloud, session.user.id);
      await this.requireAdmissionForAccess(cloud, session.user.id);
    } else if (cloud.visibility !== CloudVisibility.public) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    // A visitor's allowance covers both active Clouds and archived conversations.
    // The IP hash is kept separately so read-only visitors never become members.
    if (!session) await this.recordAnonymousVisit(visitorIp, cloudId);

    const currentUserHype = session
      ? await this.prisma.cloudHype.findUnique({
          where: { cloudId_userId: { cloudId, userId: session.user.id } },
          select: { cloudId: true },
        })
      : null;

    return {
      ok: true,
      cloud: {
        ...this.mapCloud(cloud),
        hyped: currentUserHype !== null,
      },
    };
  }

  /**
   * Topics are based on activity in public Clouds that are open right now.
   * Message volume has the greatest weight because this list is meant to
   * suggest subjects people are actually discussing, with participation and
   * hypes breaking ties between equally active conversations.
   */
  async listTrendingTopics(): Promise<{
    ok: true;
    topics: TrendingTopicPayload[];
  }> {
    const now = new Date();
    const activitySince = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const clouds = await this.prisma.cloud.findMany({
      where: {
        deletedAt: null,
        visibility: CloudVisibility.public,
        status: CloudStatus.active,
        primaryTopic: { not: null },
        startedAt: { lte: now },
        OR: [{ endedAt: null }, { endedAt: { gt: now } }],
      },
      select: {
        primaryTopic: true,
        createdAt: true,
        _count: {
          select: {
            messages: {
              where: {
                deletedAt: null,
                type: { not: 'system' },
                createdAt: { gte: activitySince },
              },
            },
            members: { where: { leftAt: null } },
            hypes: true,
          },
        },
      },
    });

    const scores = new Map<string, number>();
    for (const cloud of clouds) {
      const topic = cloud.primaryTopic;
      const definition = topic
        ? TOPIC_DEFINITIONS[topic as TopicId]
        : undefined;
      if (!topic || !definition) continue;

      const createdRecently = cloud.createdAt >= activitySince ? 1 : 0;
      const score =
        cloud._count.messages * 5 +
        cloud._count.members * 2 +
        cloud._count.hypes * 3 +
        createdRecently;
      scores.set(topic, (scores.get(topic) ?? 0) + score);
    }

    return {
      ok: true,
      topics: [...scores.entries()]
        .sort(([, leftScore], [, rightScore]) => rightScore - leftScore)
        .slice(0, 5)
        .map(([id]) => ({
          id,
          name: TOPIC_DEFINITIONS[id as TopicId].publicName,
        })),
    };
  }

  async listTrendingClouds(token: string | null) {
    const [session] = await Promise.all([
      this.authService.resolveSession(token),
      this.expireDueClouds(),
    ]);
    const viewerId = session?.user.id ?? null;
    const now = new Date();
    const where: Prisma.CloudWhereInput = {
      deletedAt: null,
      visibility: CloudVisibility.public,
      status: CloudStatus.active,
      acceptingMembers: true,
      hypes: { some: {} },
      AND: [
        { OR: [{ startedAt: { lte: now } }, { startedAt: null }] },
        { OR: [{ scheduledAt: { lte: now } }, { scheduledAt: null }] },
        { OR: [{ endedAt: { gt: now } }, { endedAt: null }] },
      ],
      author: visibleSparkProfile(viewerId),
      ...(viewerId ? { bans: { none: { userId: viewerId } } } : {}),
    };
    const [clouds, totalActiveClouds] = await Promise.all([
      this.prisma.cloud.findMany({
        where,
        orderBy: [
          { hypes: { _count: 'desc' } },
          { createdAt: 'desc' },
          { id: 'asc' },
        ],
        take: 25,
        select: {
          id: true,
          title: true,
          duration: true,
          author: {
            select: {
              profile: {
                select: {
                  displayName: true,
                  username: true,
                  avatarUrl: true,
                  location: true,
                },
              },
            },
          },
          _count: {
            select: { hypes: true, members: { where: { leftAt: null } } },
          },
        },
      }),
      this.prisma.cloud.count({ where }),
    ]);
    return {
      ok: true,
      clouds: clouds.map(({ author, _count, ...cloud }, index) => ({
        ...cloud,
        author: author.profile
          ? { ...author.profile, name: author.profile.displayName }
          : undefined,
        rank: index + 1,
        hypesCount: _count.hypes,
        membersCount: _count.members,
      })),
      totalActiveClouds,
      nearbyUnavailable: false,
    };
  }

  async listFeed(
    token: string | null,
    includePreviews = false,
  ): Promise<{ ok: true; clouds: CloudPayload[] }> {
    const current = await this.authService.resolveSession(token);
    await this.expireDueClouds();

    if (!current) {
      const publicClouds = await this.prisma.cloud.findMany({
        where: {
          deletedAt: null,
          status: CloudStatus.active,
          visibility: CloudVisibility.public,
          author: { isGuest: false },
        },
        include: this.cloudInclude(),
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return {
        ok: true,
        clouds: publicClouds.map((cloud) => ({
          ...this.mapCloud(cloud),
          hyped: false,
        })),
      };
    }

    const clouds = await this.prisma.cloud.findMany({
      where: {
        deletedAt: null,
        status: CloudStatus.active,
        author: { isGuest: false },
        ...(current.user.isGuest ? { visibility: CloudVisibility.public } : {}),
        AND: [
          { OR: [{ acceptingMembers: true }, { authorId: current.user.id }] },
        ],
        OR: [
          { authorId: current.user.id },
          {
            visibility: CloudVisibility.private,
            members: { some: { userId: current.user.id } },
          },
          {
            visibility: CloudVisibility.public,
            OR: [
              { author: { profile: { is: { isPrivate: false } } } },
              {
                sourceSparkId: { not: null },
                members: { some: { userId: current.user.id } },
                bans: { none: { userId: current.user.id } },
              },
              {
                author: {
                  followers: { some: { followerId: current.user.id } },
                },
              },
            ],
          },
        ],
        // Clouds públicas aparecem para todos, independente do tipo de perfil do criador
        // Clouds privadas só aparecem para o criador ou para quem foi convidado
      },
      include: this.cloudInclude(),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // For You combines declared interests with the themes the member actually
    // engages with. A small discovery lane is added after ranking below.
    const now = Date.now();
    const [
      blocks,
      profiles,
      userHypes,
      memberships,
      messages,
      shares,
      following,
    ] = await Promise.all([
      this.prisma.userBlock.findMany({
        where: {
          OR: [{ blockerId: current.user.id }, { blockedId: current.user.id }],
        },
        select: { blockerId: true, blockedId: true },
      }),
      this.prisma.profile.findMany({
        where: { userId: current.user.id },
        select: { interests: true },
      }),
      this.prisma.cloudHype.findMany({
        where: { userId: current.user.id },
        select: { cloudId: true, cloud: { select: { primaryTopic: true } } },
      }),
      this.prisma.cloudMember.findMany({
        where: { userId: current.user.id },
        select: { cloud: { select: { primaryTopic: true } } },
      }),
      this.prisma.cloudMessage.findMany({
        where: {
          userId: current.user.id,
          deletedAt: null,
          type: { not: 'system' },
        },
        select: { cloud: { select: { primaryTopic: true } } },
      }),
      this.prisma.cloudShare.findMany({
        where: { userId: current.user.id },
        select: { cloud: { select: { primaryTopic: true } } },
      }),
      this.prisma.follow.findMany({
        where: { followerId: current.user.id },
        select: { followingId: true },
      }),
    ]);
    const blockedUserIds = new Set(
      blocks.map((block) =>
        block.blockerId === current.user.id ? block.blockedId : block.blockerId,
      ),
    );
    const topicAffinity = new Map<string, number>();
    const addTopicWeight = (topic: string | null, weight: number) => {
      if (topic)
        topicAffinity.set(topic, (topicAffinity.get(topic) ?? 0) + weight);
    };
    profiles[0]?.interests.forEach((topic) => addTopicWeight(topic, 4));
    userHypes.forEach(({ cloud }) => addTopicWeight(cloud.primaryTopic, 6));
    memberships.forEach(({ cloud }) => addTopicWeight(cloud.primaryTopic, 2));
    messages.forEach(({ cloud }) => addTopicWeight(cloud.primaryTopic, 5));
    shares.forEach(({ cloud }) => addTopicWeight(cloud.primaryTopic, 7));

    const scored = clouds
      .filter((cloud) => !blockedUserIds.has(cloud.authorId))
      .map((cloud) => {
        const ageHours = (now - cloud.createdAt.getTime()) / 3_600_000;
        const recency = Math.max(0, 1 - ageHours / 72);
        const popularity = cloud._count.hypes * 3 + recency * 10;
        const affinity = topicAffinity.get(cloud.primaryTopic ?? '') ?? 0;
        return {
          cloud,
          score: popularity + affinity * 4,
          popularity,
          affinity,
        };
      })
      .sort((a, b) => b.score - a.score);
    const discovery = [...scored]
      .filter((item) => item.affinity === 0)
      .sort((a, b) => b.popularity - a.popularity);
    const chosen = new Set<string>();
    const diversified: typeof scored = [];
    let rankedIndex = 0;
    while (diversified.length < scored.length) {
      let candidate =
        diversified.length % 5 === 4
          ? discovery.find((entry) => !chosen.has(entry.cloud.id))
          : undefined;
      if (!candidate) {
        while (chosen.has(scored[rankedIndex].cloud.id)) rankedIndex++;
        candidate = scored[rankedIndex++];
      }
      chosen.add(candidate.cloud.id);
      diversified.push(candidate);
    }
    const userHypeIds = new Set(userHypes.map((hype) => hype.cloudId));
    const followingIds = new Set(
      following.map(({ followingId }) => followingId),
    );
    if (!current.user.isGuest) {
      const impressions = diversified
        .map(({ cloud }) => cloud)
        .filter(
          (cloud) =>
            cloud.authorId !== current.user.id &&
            !followingIds.has(cloud.authorId),
        )
        .map((cloud) => ({ cloudId: cloud.id, userId: current.user.id }));
      if (impressions.length > 0) {
        await this.prisma.cloudForYouImpression.createMany({
          data: impressions,
          skipDuplicates: true,
        });
      }
    }

    const feed = diversified.map(({ cloud }) => ({
      ...this.mapCloud(cloud),
      hyped: userHypeIds.has(cloud.id),
    }));
    return {
      ok: true,
      clouds:
        includePreviews && !current.user.isGuest
          ? await this.withFeedPreviews(feed, current.user.id)
          : feed,
    };
  }

  private async withFeedPreviews(clouds: CloudPayload[], viewerId: string) {
    const now = new Date();
    const ids = clouds
      .filter(
        (cloud) => cloud.visibility === 'public' && cloud.acceptingMembers,
      )
      .slice(0, 100)
      .map(({ id }) => id);
    if (!ids.length) return clouds;

    // Feed previews are limited to public conversations with open admission.
    // Keep the checks in the same query as the text, including both authors'
    // visibility, so a stale feed entry cannot grant access to a message.
    const rows = await this.prisma.cloud.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
        status: CloudStatus.active,
        visibility: CloudVisibility.public,
        acceptingMembers: true,
        OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
        author: {
          AND: [
            visibleSparkProfile(viewerId),
            { profile: { is: { isPrivate: false } } },
          ],
        },
        bans: { none: { userId: viewerId } },
      },
      select: {
        id: true,
        messages: {
          where: {
            deletedAt: null,
            type: 'text',
            content: { not: null },
            user: {
              AND: [
                visibleSparkProfile(viewerId),
                { profile: { is: { isPrivate: false } } },
              ],
            },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 2,
          select: {
            id: true,
            content: true,
            user: {
              select: {
                id: true,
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
    });
    const byId = new Map(
      rows.map(({ id, messages }) => [
        id,
        messages.reverse().flatMap(({ id, content, user }) => {
          const text = content?.replace(/\s+/g, ' ').trim();
          if (!text || !user.profile) return [];
          return [
            {
              id,
              text: text.length > 140 ? text.slice(0, 139) + '…' : text,
              author: {
                id: user.id,
                name: user.profile.displayName,
                username: user.profile.username,
                avatarUrl: user.profile.avatarUrl,
              },
            },
          ];
        }),
      ]),
    );
    return clouds.map((cloud) => {
      const feedPreview = byId.get(cloud.id);
      return feedPreview?.length ? { ...cloud, feedPreview } : cloud;
    });
  }

  private async readableArchiveWhere(
    userId: string | null,
    includePrivateMembership = false,
    isGuest = false,
  ): Promise<Prisma.CloudWhereInput> {
    if (!userId || isGuest) {
      return {
        deletedAt: null,
        status: CloudStatus.ended,
        visibility: CloudVisibility.public,
        author: { isGuest: false },
        ...(userId ? { bans: { none: { userId } } } : {}),
      };
    }
    const blocks = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return {
      deletedAt: null,
      status: CloudStatus.ended,
      ...(includePrivateMembership
        ? {}
        : { visibility: CloudVisibility.public }),
      authorId: {
        notIn: blocks.map((block) =>
          block.blockerId === userId ? block.blockedId : block.blockerId,
        ),
      },
      bans: { none: { userId } },
      OR: [
        { authorId: userId },
        {
          ...(includePrivateMembership
            ? { visibility: CloudVisibility.public }
            : {}),
          author: { profile: { is: { isPrivate: false } } },
        },
        {
          ...(includePrivateMembership
            ? { visibility: CloudVisibility.public }
            : {}),
          author: { followers: { some: { followerId: userId } } },
        },
        {
          visibility: CloudVisibility.public,
          sourceSparkId: { not: null },
          members: { some: { userId } },
        },
        ...(includePrivateMembership
          ? [
              {
                visibility: CloudVisibility.private,
                members: { some: { userId } },
              },
            ]
          : []),
      ],
    };
  }

  async listRead(
    token: string | null,
    scope: 'for-you' | 'following' = 'for-you',
    offset = 0,
  ) {
    const current = await this.authService.resolveSession(token);
    // Neither operation depends on the other. Running them together keeps the
    // archive feed responsive while still ensuring expired Clouds are included.
    const [, archiveWhere] = await Promise.all([
      this.expireDueClouds(),
      this.readableArchiveWhere(
        current?.user.id ?? null,
        false,
        current?.user.isGuest ?? false,
      ),
    ]);
    let where = archiveWhere;

    if (scope === 'following') {
      if (!current) return { ok: true, clouds: [], nextOffset: null };
      const following = await this.prisma.follow.findMany({
        where: { followerId: current.user.id },
        select: { followingId: true },
      });
      const followingIds = following.map((entry) => entry.followingId);
      if (followingIds.length === 0)
        return { ok: true, clouds: [], nextOffset: null };
      where = { AND: [archiveWhere, { authorId: { in: followingIds } }] };
    }

    const clouds = await this.prisma.cloud.findMany({
      where,
      // Read exposes the complete participant list, matching Talk's sheet.
      select: {
        id: true,
        title: true,
        duration: true,
        content: true,
        editCount: true,
        endedAt: true,
        media: true,
        author: {
          select: {
            id: true,
            profile: {
              select: { displayName: true, username: true, avatarUrl: true },
            },
          },
        },
        members: {
          orderBy: { joinedAt: 'asc' },
          select: {
            user: {
              select: {
                id: true,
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
        _count: {
          select: {
            members: true,
            messages: { where: { deletedAt: null, type: { not: 'system' } } },
          },
        },
      },
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: 11,
    });
    const hasMore = clouds.length > 10;
    return {
      ok: true,
      clouds: clouds.slice(0, 10).map((cloud) => ({
        id: cloud.id,
        title: cloud.title,
        duration: cloud.duration,
        description: cloud.content,
        editCount: cloud.editCount,
        endedAt: cloud.endedAt?.toISOString() ?? null,
        messagesCount: cloud._count.messages,
        participantsCount: cloud._count.members,
        media: mapCloudMedia(cloud.media),
        author: {
          name: cloud.author.profile?.displayName ?? 'Usuário',
          id: cloud.author.id,
          username: cloud.author.profile?.username ?? '',
          avatarUrl: cloud.author.profile?.avatarUrl ?? null,
        },
        participantProfiles: cloud.members.flatMap((member) => {
          const profile = member.user.profile;
          return profile
            ? [
                {
                  id: member.user.id,
                  name: profile.displayName,
                  username: profile.username,
                  avatarUrl: profile.avatarUrl,
                },
              ]
            : [];
        }),
      })),
      nextOffset: hasMore ? offset + 10 : null,
    };
  }

  async getPreview(
    token: string | null,
    cloudId: string,
    visitorIp = 'unknown',
  ) {
    const current = await this.authService.resolveSession(token);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cloudId,
      )
    ) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }
    await this.expireDueClouds();
    const cloud = await this.prisma.cloud.findFirst({
      where: {
        ...(await this.readableArchiveWhere(
          current?.user.id ?? null,
          false,
          current?.user.isGuest ?? false,
        )),
        id: cloudId,
      },
      include: this.cloudInclude(),
    });
    if (!cloud)
      throw new NotFoundException({
        message: 'Cloud encerrada não encontrada.',
      });
    if (!current) await this.recordAnonymousVisit(visitorIp, cloudId);
    const messages = await this.prisma.cloudMessage.findMany({
      where: { cloudId, deletedAt: null, type: { not: 'system' } },
      select: {
        id: true,
        type: true,
        content: true,
        mediaUrl: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            profile: {
              select: { displayName: true, username: true, avatarUrl: true },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 10,
    });
    return {
      ok: true,
      cloud: this.mapCloud(cloud),
      messages: messages.map(({ user, ...message }) => ({
        ...message,
        sender: { id: user.id, ...user.profile },
      })),
    };
  }

  async getArchivedMessages(
    token: string | null,
    cloudId: string,
    query: ListCloudMessagesQuery = {},
    visitorIp = 'unknown',
  ): Promise<{
    ok: true;
    cloud: CloudPayload;
    messages: CloudMessagePayload[];
  }> {
    const current = await this.authService.resolveSession(token);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cloudId,
      )
    ) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }
    await this.expireDueClouds();
    const cloud = await this.prisma.cloud.findFirst({
      where: {
        ...(await this.readableArchiveWhere(
          current?.user.id ?? null,
          Boolean(current),
          current?.user.isGuest ?? false,
        )),
        id: cloudId,
      },
      include: this.cloudInclude(),
    });
    if (!cloud)
      throw new NotFoundException({
        message: 'Cloud encerrada não encontrada.',
      });
    if (!current) await this.recordAnonymousVisit(visitorIp, cloudId);

    const before = query.before ? new Date(query.before) : null;
    const after = query.after ? new Date(query.after) : null;
    const fromStart = Boolean(query.fromStart || after);
    const messages = await this.prisma.cloudMessage.findMany({
      where: {
        cloudId,
        deletedAt: null,
        ...(before && !Number.isNaN(before.getTime())
          ? { createdAt: { lt: before } }
          : {}),
        ...(after && !Number.isNaN(after.getTime())
          ? { createdAt: { gt: after } }
          : {}),
      },
      include: this.messageInclude(),
      orderBy: { createdAt: fromStart ? 'asc' : 'desc' },
      take: this.normalizeTake(query.take),
    });
    return {
      ok: true,
      cloud: {
        ...this.mapCloud(cloud),
        participantProfiles: cloud.members.flatMap((member) =>
          member.user.profile
            ? [
                {
                  id: member.user.id,
                  name: member.user.profile.displayName,
                  username: member.user.profile.username,
                  avatarUrl: member.user.profile.avatarUrl,
                },
              ]
            : [],
        ),
      },
      messages: (fromStart ? messages : messages.reverse()).map((message) =>
        this.mapMessage(message),
      ),
    };
  }

  private requireActiveCloud(cloud: {
    status: CloudStatus;
    startedAt: Date | null;
    createdAt: Date;
    duration: string;
  }) {
    const end =
      (cloud.startedAt ?? cloud.createdAt).getTime() +
      (DURATION_TO_SECONDS[cloud.duration] ?? 1800) * 1000;
    if (cloud.status !== CloudStatus.active || Date.now() >= end) {
      throw new BadRequestException({
        message: 'Esta cloud está encerrada e disponível apenas para leitura.',
      });
    }
  }

  async listFollowing(
    token: string | null,
    includePreviews = false,
  ): Promise<{ ok: true; clouds: CloudPayload[] }> {
    const current = await this.requireSession(token);
    await this.expireDueClouds();

    const following = await this.prisma.follow.findMany({
      where: { followerId: current.user.id },
      select: { followingId: true },
    });

    const blocks = await this.prisma.userBlock.findMany({
      where: {
        OR: [{ blockerId: current.user.id }, { blockedId: current.user.id }],
      },
      select: { blockerId: true, blockedId: true },
    });
    const blockedUserIds = new Set(
      blocks.map((block) =>
        block.blockerId === current.user.id ? block.blockedId : block.blockerId,
      ),
    );
    const followingIds = following
      .map((entry) => entry.followingId)
      .filter((id) => !blockedUserIds.has(id));

    if (followingIds.length === 0) {
      return {
        ok: true,
        clouds: [],
      };
    }

    const clouds = await this.prisma.cloud.findMany({
      where: {
        deletedAt: null,
        status: CloudStatus.active,
        visibility: CloudVisibility.public,
        acceptingMembers: true,
        authorId: { in: followingIds },
        bans: { none: { userId: current.user.id } },
      },
      include: this.cloudInclude(),
      orderBy: { createdAt: 'desc' },
    });

    const feed = clouds.map((cloud) => this.mapCloud(cloud));
    return {
      ok: true,
      clouds:
        includePreviews && !current.user.isGuest
          ? await this.withFeedPreviews(feed, current.user.id)
          : feed,
    };
  }

  async recloudStatus(token: string | null, cloudId: string) {
    const current = await this.requireSession(token);
    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      select: {
        id: true,
        authorId: true,
        status: true,
        visibility: true,
        sourceSparkId: true,
        author: { select: { profile: { select: { isPrivate: true } } } },
      },
    });
    if (!cloud)
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    await this.requireCloudVisibility(cloud, current.user.id);
    const [member, recloud] = await Promise.all([
      this.prisma.cloudMember.findFirst({
        where: {
          cloudId,
          userId: current.user.id,
          ...(cloud.status === CloudStatus.ended ? {} : { leftAt: null }),
        },
        select: { id: true },
      }),
      this.prisma.recloud.findUnique({
        where: { cloudId_userId: { cloudId, userId: current.user.id } },
      }),
    ]);
    return {
      ok: true,
      canRecloud: cloud.authorId !== current.user.id && !!member,
      reclouded: !!recloud,
    };
  }

  async recloud(token: string | null, cloudId: string) {
    const current = await this.requireRegisteredSession(token);
    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      select: {
        id: true,
        authorId: true,
        status: true,
        visibility: true,
        sourceSparkId: true,
        author: { select: { profile: { select: { isPrivate: true } } } },
      },
    });
    if (!cloud)
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    if (cloud.authorId === current.user.id)
      throw new BadRequestException({
        message: 'Você não pode republicar sua própria Cloud.',
      });
    await this.requireCloudVisibility(cloud, current.user.id);
    if (cloud.status === CloudStatus.ended) {
      const member = await this.prisma.cloudMember.findFirst({
        where: { cloudId, userId: current.user.id },
        select: { id: true },
      });
      if (!member)
        throw new UnauthorizedException({
          message:
            'Você precisa ter participado desta Cloud para republicá-la.',
        });
    } else {
      await this.requireCloudMembership(cloudId, current.user.id);
    }
    const actorName =
      current.user.profile?.displayName ||
      current.user.profile?.username ||
      'Alguém';
    const notification = await this.prisma.$transaction(async (tx) => {
      const inserted = await tx.recloud.createMany({
        data: [{ cloudId, userId: current.user.id }],
        skipDuplicates: true,
      });
      if (!inserted.count) return null;
      return tx.notification.create({
        data: {
          userId: cloud.authorId,
          type: 'cloud_recloud',
          entityType: 'cloud',
          entityId: cloudId,
          title: 'Novo Recloud',
          body: `${actorName} republicou sua cloud em seu perfil`,
          metadata: { actorUserId: current.user.id },
        },
      });
    });
    if (notification) {
      await this.pushNotifications
        .send(cloud.authorId, {
          title: notification.title,
          body: notification.body,
          url: `/cloud/${cloudId}/notification`,
          tag: notification.id,
        })
        .catch(() => undefined);
    }
    return { ok: true };
  }

  async removeRecloud(token: string | null, cloudId: string) {
    const current = await this.requireRegisteredSession(token);
    await this.prisma.recloud.deleteMany({
      where: { cloudId, userId: current.user.id },
    });
    return { ok: true };
  }

  async listMine(
    token: string | null,
  ): Promise<{ ok: true; clouds: CloudPayload[] }> {
    const current = await this.requireRegisteredSession(token);
    await this.expireDueClouds();

    const clouds = await this.prisma.cloud.findMany({
      where: {
        deletedAt: null,
        authorId: current.user.id,
        OR: [
          { status: CloudStatus.active },
          { status: CloudStatus.ended, visibility: CloudVisibility.public },
        ],
      },
      include: this.cloudInclude(),
      orderBy: { createdAt: 'desc' },
    });

    return {
      ok: true,
      clouds: clouds.map((cloud) => this.mapCloud(cloud)),
    };
  }

  async presignMedia(
    token: string | null,
    input: PresignCloudMediaInput,
  ): Promise<PresignCloudMediaResponse> {
    const current = await this.requireRegisteredSession(token);
    const rawKind = input.kind?.trim().toUpperCase();

    if (rawKind !== CloudMediaKind.IMAGE && rawKind !== CloudMediaKind.VIDEO) {
      throw new BadRequestException({
        message: 'Tipo de mídia inválido. Envie IMAGE ou VIDEO.',
      });
    }

    const kind: CloudMediaKind = rawKind;
    const isVideo = kind === CloudMediaKind.VIDEO;
    const policy = isVideo
      ? CLOUD_MEDIA_LIMITS.VIDEO
      : CLOUD_MEDIA_LIMITS.IMAGE;

    const mimeType = input.mimeType?.trim().toLowerCase() ?? '';
    const extension = policy.allowedMimeTypes[mimeType];
    if (!extension) {
      throw new BadRequestException({
        message: isVideo
          ? 'Formato de vídeo não suportado. Use MP4 (video/mp4).'
          : 'Formato de imagem não suportado. Use JPEG, PNG ou WebP.',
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

    if (sizeBytes > policy.maxSizeBytes) {
      throw new BadRequestException({
        message: isVideo
          ? 'O vídeo excede o limite máximo de 100 MB.'
          : 'A imagem excede o limite máximo de 10 MB.',
      });
    }

    const width =
      input.width === undefined
        ? null
        : Number.isInteger(input.width) &&
            input.width > 0 &&
            input.width <= MAX_MEDIA_DIMENSION
          ? input.width
          : (() => {
              throw new BadRequestException({
                message: 'Largura da mídia inválida.',
              });
            })();

    const height =
      input.height === undefined
        ? null
        : Number.isInteger(input.height) &&
            input.height > 0 &&
            input.height <= MAX_MEDIA_DIMENSION
          ? input.height
          : (() => {
              throw new BadRequestException({
                message: 'Altura da mídia inválida.',
              });
            })();

    const durationMs =
      input.durationMs === undefined
        ? null
        : Number.isInteger(input.durationMs) &&
            input.durationMs > 0 &&
            input.durationMs <= MAX_MEDIA_DURATION_MS
          ? input.durationMs
          : (() => {
              throw new BadRequestException({
                message: 'Duração da mídia inválida.',
              });
            })();

    const now = new Date();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const storageKey = `clouds/${year}/${month}/${crypto.randomUUID()}.${extension}`;

    const publicUrl = this.cloudMediaStorage.buildPublicUrl(storageKey);
    const { uploadUrl, expiresAt } =
      await this.cloudMediaStorage.createPresignedUploadUrl({
        storageKey,
        mimeType,
        sizeBytes,
        expiresInSeconds: isVideo
          ? VIDEO_PRESIGN_EXPIRES_SECONDS
          : PRESIGN_EXPIRES_SECONDS,
      });

    const media = await this.prisma.cloudMedia.create({
      data: {
        ownerId: current.user.id,
        kind,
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
      mediaId: media.id,
      uploadUrl,
      publicUrl,
      storageKey,
      expiresAt,
    };
  }

  async create(
    token: string | null,
    input: CreateCloudInput,
    invitedUserIds?: string[],
  ): Promise<{
    ok: true;
    userId: string;
    cloud: CloudPayload;
    leftCloudIds: string[];
  }> {
    const current = await this.requireRegisteredSession(token);
    const title = (input.title ?? '').trim();
    const description = (input.description ?? '').trim();
    const originCloudId = input.originCloudId?.trim() || null;
    const mediaId = input.mediaId?.trim() || null;
    const duration = input.duration ?? '';
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const visibility =
      input.visibility === 'private'
        ? CloudVisibility.private
        : CloudVisibility.public;

    if (!title) {
      throw new BadRequestException({
        message: 'Título obrigatório.',
        fieldErrors: { title: 'Informe o título da cloud.' },
      });
    }

    if (description.length > 2000) {
      throw new BadRequestException({
        message: 'Descrição muito longa.',
        fieldErrors: {
          description: 'A descrição deve ter até 2000 caracteres.',
        },
      });
    }

    if (!duration) {
      throw new BadRequestException({
        message: 'Duração obrigatória.',
        fieldErrors: { duration: 'Selecione uma duração.' },
      });
    }

    if (
      input.scheduledAt &&
      (!scheduledAt ||
        Number.isNaN(scheduledAt.getTime()) ||
        scheduledAt.getTime() <= Date.now() ||
        scheduledAt.getTime() > Date.now() + 15 * 24 * 60 * 60 * 1000)
    ) {
      throw new BadRequestException({
        message: 'Escolha uma data e horário futuros para abrir a cloud.',
      });
    }

    const normalizedDuration = normalizeDuration(duration);

    if (!normalizedDuration) {
      throw new BadRequestException({
        message: 'Duração inválida.',
        fieldErrors: { duration: 'Selecione 10min, 30min, 2h, 5h ou 24h.' },
      });
    }

    let origin: { id: string; authorId: string; title: string } | null = null;
    if (originCloudId) {
      origin = await this.prisma.cloud.findFirst({
        where: {
          id: originCloudId,
          status: CloudStatus.ended,
          deletedAt: null,
        },
        select: { id: true, authorId: true, title: true },
      });
      if (!origin)
        throw new BadRequestException({
          message: 'A conversa de origem não está disponível.',
        });
    }

    let verifiedMedia: { id: string; sizeBytes: number } | null = null;
    if (mediaId) {
      if (!UUID_RE.test(mediaId)) {
        throw new BadRequestException({
          message: 'A mídia informada não é válida.',
        });
      }

      const pendingMedia = await this.prisma.cloudMedia.findUnique({
        where: { id: mediaId },
      });

      if (
        !pendingMedia ||
        pendingMedia.ownerId !== current.user.id ||
        pendingMedia.status !== CloudMediaStatus.PENDING ||
        pendingMedia.cloudId !== null ||
        pendingMedia.deletedAt !== null
      ) {
        throw new BadRequestException({
          message: 'A mídia informada não está disponível para vinculação.',
        });
      }

      const head = await this.cloudMediaStorage.headObject(
        pendingMedia.storageKey,
      );
      if (!head.exists) {
        throw new BadRequestException({
          message: 'O upload da mídia ainda não foi concluído.',
        });
      }

      const mediaPolicy =
        pendingMedia.kind === CloudMediaKind.VIDEO
          ? CLOUD_MEDIA_LIMITS.VIDEO
          : CLOUD_MEDIA_LIMITS.IMAGE;

      if (
        head.contentLength === null ||
        head.contentLength <= 0 ||
        head.contentLength > mediaPolicy.maxSizeBytes
      ) {
        throw new BadRequestException({
          message: 'O arquivo enviado excede o limite permitido ou está vazio.',
        });
      }

      const normalizedHeadType = head.contentType
        ?.split(';')[0]
        ?.trim()
        .toLowerCase();
      if (
        normalizedHeadType &&
        !mediaPolicy.allowedMimeTypes[normalizedHeadType]
      ) {
        throw new BadRequestException({
          message: 'O tipo do arquivo enviado não é permitido.',
        });
      }

      verifiedMedia = {
        id: pendingMedia.id,
        sizeBytes: head.contentLength,
      };
    }

    const classification = this.topicClassifier.classifyCloudTopic({
      title,
      description,
    });

    const creation = await this.prisma.$transaction(async (tx) => {
      const cloud = await tx.cloud.create({
        data: {
          authorId: current.user.id,
          title,
          content: description || null,
          category: 'general',
          mode: CloudMode.text,
          visibility,
          status: CloudStatus.active,
          duration: normalizedDuration,
          scheduledAt,
          startedAt: scheduledAt ?? new Date(),
          originCloudId,
          primaryTopic: classification.primaryTopic,
          topicScores: classification.topics,
          topicKeywords: classification.matchedTerms,
          topicConfidence: classification.confidence,
          classificationVersion: classification.classificationVersion,
          classifiedAt: new Date(),
        },
        include: this.cloudInclude(),
      });

      if (verifiedMedia) {
        const claimed = await tx.cloudMedia.updateMany({
          where: {
            id: verifiedMedia.id,
            ownerId: current.user.id,
            status: CloudMediaStatus.PENDING,
            cloudId: null,
            deletedAt: null,
          },
          data: {
            cloudId: cloud.id,
            status: CloudMediaStatus.READY,
            sizeBytes: BigInt(verifiedMedia.sizeBytes),
          },
        });
        if (claimed.count !== 1) {
          throw new BadRequestException({
            message:
              'A mídia informada já foi utilizada ou não está mais disponível.',
          });
        }
      }

      await tx.cloudMember.create({
        data: {
          cloudId: cloud.id,
          userId: current.user.id,
          role: 'host',
        },
      });

      const previousMemberships = scheduledAt
        ? []
        : await tx.cloudMember.findMany({
            where: {
              userId: current.user.id,
              cloudId: { not: cloud.id },
              leftAt: null,
              cloud: { status: CloudStatus.active, deletedAt: null },
            },
            select: { cloudId: true },
          });
      const leftCloudIds = previousMemberships.map(
        (membership) => membership.cloudId,
      );
      if (leftCloudIds.length > 0) {
        await tx.cloudMember.updateMany({
          where: {
            userId: current.user.id,
            cloudId: { in: leftCloudIds },
            leftAt: null,
          },
          data: { leftAt: new Date() },
        });
      }

      // Add invited users as members for private clouds
      if (
        visibility === CloudVisibility.private &&
        invitedUserIds &&
        invitedUserIds.length > 0
      ) {
        const validUserIds = [...new Set(invitedUserIds)]; // Remove duplicates
        for (const userId of validUserIds) {
          if (userId !== current.user.id) {
            // Don't add the author again
            await tx.cloudMember
              .create({
                data: {
                  cloudId: cloud.id,
                  userId,
                  role: 'member',
                },
              })
              .catch(() => {
                // Ignore errors if user doesn't exist or is already a member
              });
          }
        }
      }

      if (origin && origin.authorId !== current.user.id) {
        const creatorName =
          current.user.profile?.displayName ??
          current.user.profile?.username ??
          'Um usuário';
        await tx.notification.create({
          data: {
            userId: origin.authorId,
            type: 'cloud_continuation',
            entityType: 'cloud',
            entityId: cloud.id,
            title: `${creatorName} continuou uma conversa sua`,
            body: `Criou a Cloud “${title}” com base em “${origin.title}”.`,
            metadata: {
              actorUserId: current.user.id,
              continuationCloudId: cloud.id,
              continuationCloudTitle: title,
              originCloudId: origin.id,
              originCloudTitle: origin.title,
            },
          },
        });
      }

      return {
        cloud: await tx.cloud.findUniqueOrThrow({
          where: { id: cloud.id },
          include: this.cloudInclude(),
        }),
        leftCloudIds,
      };
    });
    const created = creation.cloud;

    await Promise.all([
      (async () => {
        if (!origin || origin.authorId === current.user.id) return;
        const notification = await this.prisma.notification.findFirst({
          where: {
            userId: origin.authorId,
            type: 'cloud_continuation',
            entityType: 'cloud',
            entityId: created.id,
          },
          orderBy: { createdAt: 'desc' },
        });
        if (notification) {
          await this.pushNotifications.send(origin.authorId, {
            title: notification.title,
            body: notification.body,
            url: `/cloud/${created.id}`,
            tag: notification.id,
          });
        }
      })(),
      (async () => {
        const followers =
          visibility === CloudVisibility.public
            ? await this.prisma.follow.findMany({
                where: { followingId: current.user.id },
                select: { followerId: true },
              })
            : [];
        await Promise.all(
          followers.map(async ({ followerId }) => {
            const notification = await this.prisma.notification.create({
              data: {
                userId: followerId,
                type: 'cloud_comment',
                entityType: 'cloud',
                entityId: created.id,
                title: 'Nova Cloud de alguém que você segue',
                body: `${current.user.profile?.displayName || 'Alguém'} criou “${created.title}”.`,
                metadata: { actorUserId: current.user.id },
              },
            });
            await this.pushNotifications.send(followerId, {
              title: notification.title,
              body: notification.body,
              url: `/cloud/${created.id}`,
              tag: notification.id,
            });
          }),
        );
      })(),
    ]);

    return {
      ok: true,
      userId: current.user.id,
      cloud: this.mapCloud(created),
      leftCloudIds: creation.leftCloudIds,
    };
  }

  /** Internal maintenance entry point for a future batch reclassification job. */
  async reclassifyCloud(cloudId: string) {
    const cloud = await this.prisma.cloud.findUnique({
      where: { id: cloudId },
      select: { id: true, title: true, content: true },
    });
    if (!cloud)
      throw new NotFoundException({ message: 'Cloud não encontrada.' });

    const classification = this.topicClassifier.classifyCloudTopic({
      title: cloud.title,
      description: cloud.content,
    });
    await this.prisma.cloud.update({
      where: { id: cloud.id },
      data: {
        primaryTopic: classification.primaryTopic,
        topicScores: classification.topics,
        topicKeywords: classification.matchedTerms,
        topicConfidence: classification.confidence,
        classificationVersion: classification.classificationVersion,
        classifiedAt: new Date(),
      },
    });
    return classification;
  }

  async hype(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true; hypesCount: number }> {
    const current = await this.requireRegisteredSession(token);
    const cloud = await this.requireCloudAccess(cloudId, current.user.id);

    const existing = await this.prisma.cloudHype.findUnique({
      where: { cloudId_userId: { cloudId, userId: current.user.id } },
      select: { cloudId: true },
    });

    await this.prisma.cloudHype.upsert({
      where: { cloudId_userId: { cloudId, userId: current.user.id } },
      create: { cloudId, userId: current.user.id },
      update: {},
    });

    // A repeated tap is idempotent and must not create duplicate alerts. The
    // cloud's own host also never receives a notification about their own hype.
    if (!existing && cloud.authorId !== current.user.id) {
      const actorName =
        current.user.profile?.displayName ||
        current.user.profile?.username ||
        'Alguém';
      const notification = await this.prisma.notification.create({
        data: {
          userId: cloud.authorId,
          type: 'cloud_hype',
          entityType: 'cloud',
          entityId: cloudId,
          title: 'Novo hype na sua Cloud',
          body: `${actorName} deu hype em “${cloud.title}”.`,
          metadata: { actorUserId: current.user.id },
        },
      });
      await this.pushNotifications.send(cloud.authorId, {
        title: notification.title,
        body: notification.body,
        url: `/cloud/${cloudId}`,
        tag: notification.id,
      });
    }

    if (!existing) {
      await this.notifyRapidHypeGrowth(cloud);
    }

    const hypesCount = await this.prisma.cloudHype.count({
      where: { cloudId },
    });
    return { ok: true, hypesCount };
  }

  async recordShare(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);
    await this.requireCloudAccess(cloudId, current.user.id);
    await this.prisma.cloudShare.upsert({
      where: { cloudId_userId: { cloudId, userId: current.user.id } },
      create: { cloudId, userId: current.user.id },
      update: {},
    });
    return { ok: true };
  }

  private async notifyRapidHypeGrowth(cloud: {
    id: string;
    authorId: string;
    title: string;
    primaryTopic: string | null;
    visibility: CloudVisibility;
  }) {
    if (cloud.visibility !== CloudVisibility.public || !cloud.primaryTopic)
      return;
    const recentHypes = await this.prisma.cloudHype.findMany({
      where: {
        cloudId: cloud.id,
        createdAt: { gte: new Date(Date.now() - RAPID_HYPES_WINDOW_MS) },
      },
      select: { userId: true },
    });
    if (recentHypes.length < RAPID_HYPES_THRESHOLD) return;

    const interestedProfiles = await this.prisma.profile.findMany({
      where: {
        userId: { not: cloud.authorId },
        interests: { has: cloud.primaryTopic },
        interestsOnboardingRequired: false,
        user: { status: 'active', deletedAt: null },
      },
      select: { userId: true },
    });
    await Promise.all(
      interestedProfiles.map(async ({ userId }) => {
        const followsAuthor = await this.prisma.follow.findUnique({
          where: {
            followerId_followingId: {
              followerId: userId,
              followingId: cloud.authorId,
            },
          },
          select: { followerId: true },
        });
        if (followsAuthor) return;
        try {
          const notification = await this.prisma.$transaction(async (tx) => {
            await tx.cloudTrendingDelivery.create({
              data: { userId, cloudId: cloud.id },
            });
            return tx.notification.create({
              data: {
                userId,
                type: 'cloud_trending',
                entityType: 'cloud',
                entityId: cloud.id,
                title: 'Esta Cloud está em alta',
                body: `“${cloud.title}” recebeu ${recentHypes.length} hypes nos últimos 15 minutos.`,
                metadata: {
                  topic: cloud.primaryTopic,
                  forYou: true,
                  recentHypes: recentHypes.length,
                },
              },
            });
          });
          await this.pushNotifications.send(userId, {
            title: notification.title,
            body: notification.body,
            url: `/cloud/${cloud.id}`,
            tag: notification.id,
          });
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            return;
          }
          throw error;
        }
      }),
    );
  }

  async unhype(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true; hypesCount: number }> {
    const current = await this.requireRegisteredSession(token);

    await this.prisma.cloudHype.deleteMany({
      where: { cloudId, userId: current.user.id },
    });

    const hypesCount = await this.prisma.cloudHype.count({
      where: { cloudId },
    });
    return { ok: true, hypesCount };
  }

  async getHypes(
    token: string | null,
    cloudId: string,
  ): Promise<{
    ok: true;
    users: Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
    }>;
  }> {
    const current = await this.authService.resolveSession(token);
    await this.requireCloudAccess(cloudId, current?.user.id);

    const hypes = await this.prisma.cloudHype.findMany({
      where: { cloudId },
      include: {
        user: {
          include: {
            profile: true,
          },
        },
      },
    });

    const users: Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
    }> = hypes.map((hype) => ({
      id: hype.user.id,
      username: hype.user.profile?.username || hype.user.email.split('@')[0],
      displayName:
        hype.user.profile?.displayName ||
        hype.user.profile?.username ||
        hype.user.email.split('@')[0],
      avatarUrl: hype.user.profile?.avatarUrl ?? null,
    }));

    return { ok: true, users };
  }

  async delete(token: string | null, cloudId: string): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
      include: {
        media: true,
      },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Você não tem permissão para excluir esta cloud.',
      });
    }

    const now = new Date();
    const mediaToDelete =
      cloud.media && cloud.media.status !== CloudMediaStatus.DELETED
        ? cloud.media
        : null;

    if (mediaToDelete) {
      await this.prisma.$transaction(async (tx) => {
        await tx.cloud.update({
          where: { id: cloudId },
          data: {
            deletedAt: now,
            status: CloudStatus.ended,
            endedAt: now,
          },
        });
        await tx.cloudMedia.update({
          where: { id: mediaToDelete.id },
          data: {
            status: CloudMediaStatus.DELETED,
            deletedAt: now,
          },
        });
      });
      await this.cloudMediaStorage.deleteObject(mediaToDelete.storageKey);
    } else {
      await this.prisma.cloud.update({
        where: { id: cloudId },
        data: {
          deletedAt: now,
          status: CloudStatus.ended,
          endedAt: now,
        },
      });
    }

    return { ok: true };
  }

  async update(
    token: string | null,
    cloudId: string,
    input: UpdateCloudInput,
  ): Promise<{
    ok: true;
    cloud: {
      id: string;
      title: string;
      duration: string;
      editCount: number;
      description?: string | null;
    };
  }> {
    const current = await this.requireRegisteredSession(token);
    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      select: { id: true, authorId: true, editCount: true, duration: true },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Apenas o criador pode editar esta cloud.',
      });
    }

    if (
      input.description !== undefined &&
      (typeof input.description !== 'string' || input.description.length > 2000)
    ) {
      throw new BadRequestException({
        message: 'A descrição deve ter até 2000 caracteres.',
      });
    }

    const changesTitleOrDuration =
      input.title !== undefined || input.duration !== undefined;
    if (!changesTitleOrDuration && input.description !== undefined) {
      const updated = await this.prisma.cloud.update({
        where: { id: cloudId, authorId: current.user.id, deletedAt: null },
        data: { content: input.description.trim() || null },
        select: {
          id: true,
          title: true,
          duration: true,
          editCount: true,
          content: true,
        },
      });
      const { content, ...rest } = updated;
      return { ok: true, cloud: { ...rest, description: content } };
    }

    if (cloud.editCount >= 3) {
      throw new BadRequestException({
        message: 'Esta cloud já atingiu o limite de três edições.',
      });
    }

    const title = (input.title ?? '').trim();
    const isSparkDiscussion = cloud.duration === '48h';
    const normalizedDuration = isSparkDiscussion
      ? '48h'
      : normalizeDuration(input.duration ?? '');
    if (!title) {
      throw new BadRequestException({
        message: 'Título obrigatório.',
        fieldErrors: { title: 'Informe o título da cloud.' },
      });
    }
    if (!normalizedDuration) {
      throw new BadRequestException({
        message: 'Duração inválida.',
        fieldErrors: { duration: 'Selecione 10min, 30min, 2h, 5h ou 24h.' },
      });
    }

    let updated: {
      id: string;
      title: string;
      duration: string;
      editCount: number;
      content?: string | null;
    };
    try {
      updated = await this.prisma.cloud.update({
        // Keep the three-edit limit atomic across simultaneous requests.
        where: {
          id: cloudId,
          authorId: current.user.id,
          deletedAt: null,
          editCount: { lt: 3 },
        },
        data: {
          title,
          duration: normalizedDuration,
          ...(input.description !== undefined
            ? { content: input.description.trim() || null }
            : {}),
          editCount: { increment: 1 },
        },
        select: {
          id: true,
          title: true,
          duration: true,
          editCount: true,
          ...(input.description !== undefined ? { content: true } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new BadRequestException({
          message: 'Esta cloud já atingiu o limite de três edições.',
        });
      }
      throw error;
    }
    const { content, ...rest } = updated;
    return {
      ok: true,
      cloud: {
        ...rest,
        ...(input.description !== undefined
          ? { description: content ?? null }
          : {}),
      },
    };
  }

  async removeMember(
    token: string | null,
    cloudId: string,
    userId: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Você não tem permissão para remover membros desta cloud.',
      });
    }

    if (userId === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode remover a si mesmo da cloud.',
      });
    }

    const member = await this.prisma.cloudMember.findFirst({
      where: {
        cloudId,
        userId,
        leftAt: null,
      },
    });

    if (!member) {
      throw new NotFoundException({
        message: 'Membro não encontrado na cloud.',
      });
    }

    // Removal only ends the current participation. Unlike a ban, the person
    // can enter a public Cloud again (or a private one they were invited to).
    await this.prisma.cloudMember.update({
      where: { id: member.id },
      data: { leftAt: new Date() },
    });

    return { ok: true };
  }

  async banMember(
    token: string | null,
    cloudId: string,
    userId: string,
  ): Promise<{
    ok: true;
    systemMessage: CloudMessagePayload;
    deletedMessageIds: string[];
  }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      include: { author: { include: { profile: true } } },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Apenas o criador pode banir membros.',
      });
    }

    if (userId === current.user.id) {
      throw new BadRequestException({ message: 'Você não pode se banir.' });
    }

    // Upsert ban (idempotent)
    await this.prisma.cloudBan.upsert({
      where: { cloudId_userId: { cloudId, userId } },
      create: { cloudId, userId, bannedById: current.user.id },
      update: { bannedById: current.user.id, createdAt: new Date() },
    });

    // Also kick from active members
    await this.prisma.cloudMember.updateMany({
      where: { cloudId, userId, leftAt: null },
      data: { leftAt: new Date() },
    });

    // Soft-delete reported messages from this user in this cloud
    const reportedMessages = await this.prisma.cloudReport.findMany({
      where: { cloudId, reportedId: userId, messageId: { not: null } },
      select: { messageId: true },
    });
    const reportedMessageIds = [
      ...new Set(
        reportedMessages
          .map((r) => r.messageId)
          .filter((id): id is string => id !== null),
      ),
    ];

    if (reportedMessageIds.length > 0) {
      await this.prisma.cloudMessage.updateMany({
        where: { id: { in: reportedMessageIds }, cloudId },
        data: { deletedAt: new Date() },
      });
    }

    const bannedUser = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    const displayName =
      bannedUser?.profile?.displayName ||
      bannedUser?.profile?.username ||
      'Usuário';

    const systemMessage = await this.createSystemMessage(
      cloudId,
      `@${bannedUser?.profile?.username ?? displayName} foi banido da Cloud`,
      current.user.id,
    );

    return { ok: true, systemMessage, deletedMessageIds: reportedMessageIds };
  }

  async reportUser(
    token: string | null,
    cloudId: string,
    reportedId: string,
    messageId: string | null,
    messageContentOverride: string | null,
    reasons: string[],
  ): Promise<{
    ok: true;
    authorId: string;
    reportPayload: {
      cloudId: string;
      reportedId: string;
      reportedName: string;
      reportedUsername: string;
      reportedAvatarUrl: string | null;
      messageId: string | null;
      messageContent: string | null;
      reasons: string[];
    };
  }> {
    const current = await this.requireRegisteredSession(token);

    // Allow reporting cloud from feed without membership, but require membership for reporting specific messages
    if (messageId) {
      await this.requireCloudMembership(cloudId, current.user.id);
    }

    if (reportedId === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode denunciar a si mesmo.',
      });
    }

    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      include: { author: { include: { profile: true } } },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (!messageId && cloud.authorId === current.user.id) {
      throw new BadRequestException({
        message: 'Você não pode denunciar sua própria Cloud.',
      });
    }

    if (messageId) {
      const message = await this.prisma.cloudMessage.findFirst({
        where: { id: messageId, cloudId, deletedAt: null },
        select: { id: true, userId: true },
      });

      if (!message) {
        throw new NotFoundException({
          message: 'Mensagem não encontrada nesta cloud.',
        });
      }
    }

    const reportedMembership = await this.prisma.cloudMember.findFirst({
      where: { cloudId, userId: reportedId, leftAt: null },
      select: { userId: true },
    });

    // Allow reporting cloud author or cloud members even if reporter is not a member
    // This enables reporting from the feed before joining the cloud
    if (!reportedMembership && reportedId !== cloud.authorId) {
      throw new BadRequestException({
        message: 'O usuário informado não faz parte desta cloud.',
      });
    }

    await this.prisma.cloudReport.create({
      data: {
        cloudId,
        reportedId,
        reporterId: current.user.id,
        messageId: messageId ?? null,
        reasons,
      },
    });

    if (!messageId && this.resend) {
      const creatorName =
        cloud.author.profile?.displayName ??
        cloud.author.profile?.username ??
        'Usuário';
      const creatorUsername = cloud.author.profile?.username ?? '';
      const reporterName =
        current.user.profile?.displayName ??
        current.user.profile?.username ??
        'Usuário';
      const reporterUsername = current.user.profile?.username ?? '';
      const text = `DENÚNCIA DE CLOUD\n\nCloud: ${cloud.title}\nID da Cloud: ${cloud.id}\nCriador: ${creatorName} (@${creatorUsername})\nID do criador: ${cloud.authorId}\nDenunciante: ${reporterName} (@${reporterUsername})\nMotivos: ${reasons.join(', ')}`;
      const { error } = await this.resend.emails.send({
        from:
          process.env.RESEND_FROM_EMAIL?.trim() ||
          'Clouds <no-reply@cloudscommunity.com.br>',
        to: ['cloudscomunidade@gmail.com'],
        subject: 'DENÚNCIA DE CLOUD',
        text,
        html: `<h1>DENÚNCIA DE CLOUD</h1><p><strong>Cloud:</strong> ${this.escapeReportHtml(cloud.title)}<br/><strong>ID da Cloud:</strong> ${cloud.id}</p><p><strong>Criador:</strong> ${this.escapeReportHtml(creatorName)} (@${this.escapeReportHtml(creatorUsername)})<br/><strong>ID do criador:</strong> ${cloud.authorId}</p><p><strong>Denunciante:</strong> ${this.escapeReportHtml(reporterName)} (@${this.escapeReportHtml(reporterUsername)})</p><p><strong>Motivos:</strong> ${reasons.map((reason) => this.escapeReportHtml(reason)).join(', ')}</p>`,
      });
      if (error)
        throw new BadRequestException({
          message:
            'Não foi possível encaminhar a denúncia à plataforma. Tente novamente.',
        });
    }

    const reportedUser = await this.prisma.user.findUnique({
      where: { id: reportedId },
      include: { profile: true },
    });

    let messageContent: string | null = messageContentOverride ?? null;
    if (!messageContent && messageId) {
      const msg = await this.prisma.cloudMessage.findUnique({
        where: { id: messageId },
      });
      messageContent = msg?.content ?? null;
    }

    const reportedName =
      reportedUser?.profile?.displayName ||
      reportedUser?.profile?.username ||
      'Usuário';
    const reportedUsername = reportedUser?.profile?.username || '';
    const reportedAvatarUrl = reportedUser?.profile?.avatarUrl ?? null;

    const reportPayload = {
      cloudId,
      reportedId,
      reportedName,
      reportedUsername,
      reportedAvatarUrl,
      messageId,
      messageContent,
      reasons,
    };

    // Persist notification for the cloud author
    if (cloud.authorId !== current.user.id) {
      const notificationBody = messageId
        ? `Mensagem de @${reportedUsername || reportedName} foi denunciada: ${reasons.join(', ')}. A plataforma irá analisar o caso e retornará uma resposta em breve.`
        : `Sua Cloud foi denunciada. A plataforma irá analisar o caso e retornará uma resposta em breve.`;

      await this.prisma.notification.create({
        data: {
          userId: cloud.authorId,
          type: 'system',
          entityType: 'cloud',
          entityId: cloudId,
          title: messageId ? 'Denúncia de mensagem' : 'Denúncia de Cloud',
          body: notificationBody,
        },
      });
    }

    return { ok: true, authorId: cloud.authorId, reportPayload };
  }

  async getReports(
    token: string | null,
    cloudId: string,
  ): Promise<{
    ok: true;
    reports: Array<{
      id: string;
      reportedId: string;
      reportedName: string;
      reportedUsername: string;
      reportedAvatarUrl: string | null;
      messageId: string | null;
      messageContent: string | null;
      reasons: string[];
      count: number;
      createdAt: string;
    }>;
  }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Apenas o criador pode ver denúncias.',
      });
    }

    const raw = await this.prisma.cloudReport.findMany({
      where: { cloudId },
      include: {
        reported: { include: { profile: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Group by reportedId
    const grouped = new Map<string, typeof raw>();
    for (const r of raw) {
      const arr = grouped.get(r.reportedId) ?? [];
      arr.push(r);
      grouped.set(r.reportedId, arr);
    }

    const messageIds: string[] = [
      ...new Set(
        raw.flatMap((report) => (report.messageId ? [report.messageId] : [])),
      ),
    ];
    const messages = await this.prisma.cloudMessage.findMany({
      where: { id: { in: messageIds } },
      select: { id: true, content: true },
    });
    const messageContentById = new Map(
      messages.map((message) => [message.id, message.content]),
    );

    const reports = Array.from(grouped.entries()).map(([reportedId, items]) => {
      const user = items[0].reported;
      const allReasons: string[] = [
        ...new Set(items.flatMap((i) => i.reasons)),
      ];
      const reportWithMessage =
        items.find((item) => item.messageId) ?? items[0];
      return {
        id: items[0].id,
        reportedId,
        reportedName:
          user.profile?.displayName || user.profile?.username || 'Usuário',
        reportedUsername: user.profile?.username || '',
        reportedAvatarUrl: user.profile?.avatarUrl ?? null,
        messageId: reportWithMessage.messageId,
        messageContent: reportWithMessage.messageId
          ? (messageContentById.get(reportWithMessage.messageId) ?? null)
          : null,
        reasons: allReasons,
        count: items.length,
        createdAt: items[0].createdAt.toISOString(),
      };
    });

    return { ok: true, reports };
  }

  async pinMessage(
    token: string | null,
    cloudId: string,
    messageId: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    this.requireActiveCloud(cloud);

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message: 'Você não tem permissão para fixar comentários nesta cloud.',
      });
    }

    const message = await this.prisma.cloudMessage.findFirst({
      where: {
        id: messageId,
        cloudId,
        deletedAt: null,
      },
    });

    if (!message) {
      throw new NotFoundException({
        message: 'Comentário não encontrado nesta cloud.',
      });
    }

    // A mudança de fixação não é uma edição do conteúdo. Preserve updatedAt,
    // usado pelo cliente para indicar quando uma mensagem foi editada.
    const previouslyPinned = await this.prisma.cloudMessage.findMany({
      where: { cloudId, isPinned: true, id: { not: messageId } },
      select: { id: true, updatedAt: true },
    });
    for (const pinned of previouslyPinned) {
      await this.prisma.cloudMessage.update({
        where: { id: pinned.id },
        data: { isPinned: false, updatedAt: pinned.updatedAt },
      });
    }

    // Fixar a nova mensagem
    await this.prisma.cloudMessage.update({
      where: { id: messageId },
      data: {
        isPinned: true,
        updatedAt: message.updatedAt,
      },
    });

    if (!message.isPinned && message.userId !== current.user.id) {
      const notification = await this.prisma.notification.create({
        data: {
          userId: message.userId,
          type: 'cloud_message_pinned',
          entityType: 'cloud_message',
          entityId: messageId,
          metadata: { cloudId, messageId, actorUserId: current.user.id },
          title: 'Sua mensagem foi fixada',
          body: `O anfitrião fixou sua mensagem em “${cloud.title}”.`,
        },
      });
      await this.pushNotifications.send(message.userId, {
        title: notification.title,
        body: notification.body,
        url: `/cloud/${cloudId}?message=${messageId}`,
        tag: notification.id,
      });
    }

    return { ok: true };
  }

  async unpinMessage(
    token: string | null,
    cloudId: string,
    messageId: string,
  ): Promise<{ ok: true }> {
    const current = await this.requireRegisteredSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    this.requireActiveCloud(cloud);

    if (cloud.authorId !== current.user.id) {
      throw new UnauthorizedException({
        message:
          'Você não tem permissão para desfixar comentários nesta cloud.',
      });
    }

    const message = await this.prisma.cloudMessage.findFirst({
      where: {
        id: messageId,
        cloudId,
        deletedAt: null,
      },
    });

    if (!message) {
      throw new NotFoundException({
        message: 'Comentário não encontrado nesta cloud.',
      });
    }

    await this.prisma.cloudMessage.update({
      where: { id: messageId },
      data: {
        isPinned: false,
        updatedAt: message.updatedAt,
      },
    });

    return { ok: true };
  }

  async createMessage(
    token: string | null,
    cloudId: string,
    body: CreateCloudMessageInput,
  ): Promise<{ ok: true; message: CloudMessagePayload }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    const messageType =
      body.type === 'audio' || body.type === 'image' || body.type === 'link'
        ? body.type
        : 'text';

    return {
      ok: true,
      message: await this.createCloudMessage(current.user.id, cloudId, {
        type: messageType,
        content: body.content,
        mentions: body.mentions,
        mediaUrl: body.mediaUrl,
        replyToMessageId: body.replyToMessageId,
        clientMessageId: body.clientMessageId,
      }),
    };
  }

  async sendAudioMessage(
    token: string | null,
    cloudId: string,
    body: {
      clientMessageId?: string;
      replyToMessageId?: string;
      isSticker?: boolean;
    },
    file?: {
      mimetype?: string;
      size: number;
      buffer: Buffer;
      originalname?: string | null;
    },
  ): Promise<{ ok: true; message: CloudMessagePayload }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    if (!file) {
      throw new BadRequestException({ message: 'Envie um arquivo de áudio.' });
    }

    if (!file.mimetype?.startsWith('audio/')) {
      throw new BadRequestException({
        message: 'O arquivo enviado precisa ser um áudio.',
      });
    }

    if (file.size > 25 * 1024 * 1024) {
      throw new BadRequestException({
        message: 'O áudio excede o limite permitido.',
      });
    }

    return {
      ok: true,
      message: await this.createCloudMessage(current.user.id, cloudId, {
        type: 'audio',
        mediaUrl: this.buildDataUrl(file.mimetype, file.buffer),
        clientMessageId: body.clientMessageId,
        replyToMessageId: body.replyToMessageId,
      }),
    };
  }

  async sendImageMessage(
    token: string | null,
    cloudId: string,
    body: {
      clientMessageId?: string;
      replyToMessageId?: string;
      isSticker?: boolean;
    },
    file?: {
      mimetype?: string;
      size: number;
      buffer: Buffer;
      originalname?: string | null;
    },
  ): Promise<{ ok: true; message: CloudMessagePayload }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    if (!file) {
      throw new BadRequestException({ message: 'Envie um arquivo de imagem.' });
    }

    if (!file.mimetype?.startsWith('image/')) {
      throw new BadRequestException({
        message: 'O arquivo enviado precisa ser uma imagem.',
      });
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException({
        message: 'A imagem excede o limite permitido.',
      });
    }

    return {
      ok: true,
      message: await this.createCloudMessage(current.user.id, cloudId, {
        type: 'image',
        mediaUrl: this.buildDataUrl(file.mimetype, file.buffer),
        isSticker: body.isSticker === true,
        clientMessageId: body.clientMessageId,
        replyToMessageId: body.replyToMessageId,
      }),
    };
  }

  async getSavedStickers(token: string | null) {
    const current = await this.requireRegisteredSession(token);
    const userId = current.user.id;
    const officialPrefix = '/api/stickers/system/oficial-';
    const orderBy = [
      { lastUsedAt: 'desc' },
      { createdAt: 'desc' },
      { id: 'asc' },
    ] satisfies Prisma.SavedStickerOrderByWithRelationInput[];
    const [personal, official] = await Promise.all([
      this.prisma.savedSticker.findMany({
        where: { userId, NOT: { mediaUrl: { startsWith: officialPrefix } } },
        orderBy,
        take: 250,
      }),
      this.prisma.savedSticker.findMany({
        where: { userId, mediaUrl: { startsWith: officialPrefix } },
        orderBy,
        take: 280,
      }),
    ]);
    return { ok: true, stickers: [...personal, ...official] };
  }

  async saveSticker(token: string | null, mediaUrl?: string) {
    const current = await this.requireRegisteredSession(token);
    if (!mediaUrl?.startsWith('data:image/')) {
      throw new BadRequestException({
        message: 'A figurinha precisa ser uma imagem válida.',
      });
    }
    if (mediaUrl.length > 14 * 1024 * 1024) {
      throw new BadRequestException({
        message: 'A figurinha excede o limite permitido.',
      });
    }
    // A saved sticker belongs only to the current user. The global catalogue
    // is reserved for the official Clouds starter pack.
    const contentHash = crypto.createHash('md5').update(mediaUrl).digest('hex');
    const existing = await this.prisma.savedSticker.findUnique({
      where: { userId_contentHash: { userId: current.user.id, contentHash } },
    });
    if (existing) return { ok: true, sticker: existing, alreadySaved: true };

    const sticker = await this.prisma.savedSticker.create({
      data: { userId: current.user.id, mediaUrl, contentHash },
    });
    return { ok: true, sticker, alreadySaved: false };
  }

  async markStickerUsed(token: string | null, mediaUrl?: string) {
    const current = await this.requireRegisteredSession(token);
    if (!mediaUrl || mediaUrl.length > 14 * 1024 * 1024) {
      throw new BadRequestException({ message: 'Figurinha inválida.' });
    }
    const official =
      /^\/api\/stickers\/system\/(?:[a-z]+|oficial-[a-j]-(?:[1-9]|1[0-9]|2[0-8]))\?v=2$/.test(
        mediaUrl,
      );
    const contentHash = crypto.createHash('md5').update(mediaUrl).digest('hex');
    const where = {
      userId_contentHash: { userId: current.user.id, contentHash },
    };
    const existing = await this.prisma.savedSticker.findUnique({ where });
    if (!existing && !official) {
      throw new NotFoundException({ message: 'Figurinha não salva.' });
    }
    const sticker = await this.prisma.savedSticker.upsert({
      where,
      create: {
        userId: current.user.id,
        mediaUrl,
        contentHash,
        lastUsedAt: new Date(),
      },
      update: { lastUsedAt: new Date() },
    });
    return { ok: true, sticker };
  }

  async removeSavedSticker(token: string | null, id?: string) {
    const current = await this.requireRegisteredSession(token);
    if (!id) throw new BadRequestException({ message: 'Figurinha inválida.' });
    await this.prisma.savedSticker.deleteMany({
      where: { id, userId: current.user.id },
    });
    return { ok: true };
  }

  async editMessage(
    token: string | null,
    cloudId: string,
    messageId: string,
    content: string,
  ): Promise<{
    ok: true;
    message: { id: string; content: string; editedAt: string };
  }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    const message = await this.prisma.cloudMessage.findFirst({
      where: { id: messageId, cloudId, deletedAt: null },
    });

    if (!message)
      throw new NotFoundException({ message: 'Mensagem não encontrada.' });
    if (message.userId !== current.user.id)
      throw new UnauthorizedException({
        message: 'Você só pode editar suas próprias mensagens.',
      });
    if (message.type !== 'text')
      throw new BadRequestException({
        message: 'Apenas mensagens de texto podem ser editadas.',
      });

    const trimmed = (content ?? '').trim();
    if (!trimmed)
      throw new BadRequestException({
        message: 'O conteúdo não pode ser vazio.',
      });

    const updated = await this.prisma.cloudMessage.update({
      where: { id: messageId },
      data: { content: trimmed, mentions: [], editedAt: new Date() },
    });

    return {
      ok: true,
      message: {
        id: updated.id,
        content: updated.content ?? '',
        editedAt: updated.editedAt!.toISOString(),
      },
    };
  }

  async deleteMessage(
    token: string | null,
    cloudId: string,
    messageId: string,
  ): Promise<{ ok: true; moderationNotice: string | null }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
    });
    if (!cloud)
      throw new NotFoundException({ message: 'Cloud não encontrada.' });

    const message = await this.prisma.cloudMessage.findFirst({
      where: { id: messageId, cloudId, deletedAt: null },
      include: { user: { include: { profile: true } } },
    });

    if (!message)
      throw new NotFoundException({ message: 'Mensagem não encontrada.' });

    // Only the message author or the cloud author can delete
    if (
      message.userId !== current.user.id &&
      cloud.authorId !== current.user.id
    )
      throw new UnauthorizedException({
        message: 'Sem permissão para apagar esta mensagem.',
      });

    if (message.type === 'system') {
      throw new BadRequestException({
        message: 'Esta mensagem não pode ser removida.',
      });
    }
    const moderationNotice =
      message.userId !== current.user.id
        ? `A mensagem de ${message.user.profile?.displayName || message.user.profile?.username || 'Usuário'} foi removida pelo/a host da Cloud.`
        : null;
    await this.prisma.cloudMessage.update({
      where: { id: messageId },
      data: moderationNotice
        ? {
            type: 'system',
            content: moderationNotice,
            mentions: [],
            mediaUrl: null,
            isSticker: false,
            replyToMessageId: null,
            isPinned: false,
          }
        : { deletedAt: new Date(), isPinned: false },
    });

    return { ok: true, moderationNotice };
  }

  async getMessages(
    token: string | null,
    cloudId: string,
    query: ListCloudMessagesQuery = {},
    visitorIp = 'unknown',
  ): Promise<{
    ok: true;
    messages: CloudMessagePayload[];
    pinnedMessage: CloudMessagePayload | null;
  }> {
    const current = await this.authService.resolveSession(token);
    await this.requireCloudAccess(cloudId, current?.user.id);
    if (!current) await this.recordAnonymousVisit(visitorIp, cloudId);

    const take = this.normalizeTake(query.take);
    const before = query.before ? new Date(query.before) : null;

    const messages = await this.prisma.cloudMessage.findMany({
      where: {
        cloudId,
        deletedAt: null,
        ...(before && !Number.isNaN(before.getTime())
          ? { createdAt: { lt: before } }
          : {}),
      },
      include: this.messageInclude(),
      orderBy: {
        createdAt: 'desc',
      },
      take,
    });

    const pinnedMessage = await this.prisma.cloudMessage.findFirst({
      where: { cloudId, deletedAt: null, isPinned: true },
      include: this.messageInclude(),
    });

    return {
      ok: true,
      messages: messages.reverse().map((message) => this.mapMessage(message)),
      pinnedMessage: pinnedMessage ? this.mapMessage(pinnedMessage) : null,
    };
  }

  async markMessagesViewed(
    token: string | null,
    cloudId: string,
    messageIds: string[],
  ) {
    const current = await this.requireRegisteredSession(token);
    await this.requireCloudAccess(cloudId, current.user.id);
    await this.requireCloudMembership(cloudId, current.user.id);
    const ids = [
      ...new Set(
        messageIds.filter((id) => typeof id === 'string' && id.trim()),
      ),
    ].slice(0, 100);
    if (!ids.length) return { ok: true };
    const messages = await this.prisma.cloudMessage.findMany({
      where: {
        id: { in: ids },
        cloudId,
        deletedAt: null,
        userId: { not: current.user.id },
      },
      select: { id: true },
    });
    if (messages.length) {
      await this.prisma.cloudMessageView.createMany({
        data: messages.map((message) => ({
          messageId: message.id,
          userId: current.user.id,
        })),
        skipDuplicates: true,
      });
    }
    return { ok: true };
  }

  async getMessageViews(
    token: string | null,
    cloudId: string,
    messageId: string,
  ) {
    const current = await this.requireRegisteredSession(token);
    await this.requireCloudAccess(cloudId, current.user.id);
    const message = await this.prisma.cloudMessage.findFirst({
      where: { id: messageId, cloudId, deletedAt: null },
      select: { userId: true },
    });
    if (!message)
      throw new NotFoundException({ message: 'Mensagem não encontrada.' });
    if (message.userId !== current.user.id)
      throw new UnauthorizedException({
        message: 'Apenas o autor pode ver as visualizações.',
      });
    const views = await this.prisma.cloudMessageView.findMany({
      where: { messageId },
      orderBy: { viewedAt: 'desc' },
      include: { user: { include: { profile: true } } },
    });
    return {
      ok: true,
      views: views.map((view) => ({
        userId: view.userId,
        viewedAt: view.viewedAt.toISOString(),
        displayName:
          view.user.profile?.displayName ||
          view.user.profile?.username ||
          'Usuário',
        username: view.user.profile?.username || '',
        avatarUrl: view.user.profile?.avatarUrl ?? null,
      })),
    };
  }

  async addReaction(
    token: string | null,
    cloudId: string,
    messageId: string,
    emoji: string,
  ): Promise<{
    ok: true;
    reaction: CloudMessageReactionPayload;
    removed: boolean;
  }> {
    const current = await this.requireRegisteredSession(token);
    const activeCloud = await this.requireCloudAccess(cloudId, current.user.id);
    this.requireActiveCloud(activeCloud);
    await this.requireCloudMembership(cloudId, current.user.id);

    const message = await this.prisma.cloudMessage.findFirst({
      where: {
        id: messageId,
        cloudId,
        deletedAt: null,
      },
    });

    if (!message) {
      throw new NotFoundException({ message: 'Mensagem não encontrada.' });
    }

    const existingReaction = await this.prisma.cloudMessageReaction.findUnique({
      where: {
        messageId_userId_emoji: {
          messageId,
          userId: current.user.id,
          emoji,
        },
      },
    });

    if (existingReaction) {
      await this.prisma.cloudMessageReaction.delete({
        where: {
          id: existingReaction.id,
        },
      });

      return {
        ok: true,
        removed: true,
        reaction: {
          id: existingReaction.id,
          emoji: existingReaction.emoji,
          userId: existingReaction.userId,
          user: {
            id: current.user.id,
            username: current.user.profile?.username || '',
            displayName: current.user.profile?.displayName || '',
            avatarUrl: current.user.profile?.avatarUrl ?? null,
          },
          createdAt: existingReaction.createdAt.toISOString(),
        },
      };
    }

    // Add new reaction
    const reaction = await this.prisma.cloudMessageReaction.create({
      data: {
        messageId,
        userId: current.user.id,
        emoji,
      },
      include: {
        user: {
          include: {
            profile: true,
          },
        },
      },
    });

    return {
      ok: true,
      removed: false,
      reaction: {
        id: reaction.id,
        emoji: reaction.emoji,
        userId: reaction.userId,
        user: {
          id: reaction.user.id,
          username: reaction.user.profile?.username || '',
          displayName: reaction.user.profile?.displayName || '',
          avatarUrl: reaction.user.profile?.avatarUrl ?? null,
        },
        createdAt: reaction.createdAt.toISOString(),
      },
    };
  }

  async getMessageReactions(
    token: string | null,
    cloudId: string,
    messageId: string,
  ): Promise<{ ok: true; reactions: CloudMessageReactionPayload[] }> {
    const current = await this.authService.resolveSession(token);
    await this.requireCloudAccess(cloudId, current?.user.id);

    const message = await this.prisma.cloudMessage.findFirst({
      where: {
        id: messageId,
        cloudId,
        deletedAt: null,
      },
    });

    if (!message) {
      throw new NotFoundException({ message: 'Mensagem não encontrada.' });
    }

    const reactions = await this.prisma.cloudMessageReaction.findMany({
      where: {
        messageId,
      },
      include: {
        user: {
          include: {
            profile: true,
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    return {
      ok: true,
      reactions: reactions.map((reaction) => ({
        id: reaction.id,
        emoji: reaction.emoji,
        userId: reaction.userId,
        user: {
          id: reaction.user.id,
          username: reaction.user.profile?.username || '',
          displayName: reaction.user.profile?.displayName || '',
          avatarUrl: reaction.user.profile?.avatarUrl ?? null,
        },
        createdAt: reaction.createdAt.toISOString(),
      })),
    };
  }

  async requireCloudAccess(cloudId: string, viewerId?: string) {
    const cloud = await this.prisma.cloud.findFirst({
      where: {
        id: cloudId,
        deletedAt: null,
      },
      include: {
        author: {
          include: { profile: true },
        },
      },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (viewerId) {
      await this.requireCloudVisibility(cloud, viewerId);
    } else if (cloud.visibility !== CloudVisibility.public) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (viewerId) await this.requireAdmissionForAccess(cloud, viewerId);

    return cloud;
  }

  private async requireAdmissionForAccess(
    cloud: { id: string; authorId: string; acceptingMembers: boolean },
    viewerId?: string,
  ) {
    if (cloud.acceptingMembers !== false || viewerId === cloud.authorId) return;
    const member = viewerId
      ? await this.prisma.cloudMember.findFirst({
          where: { cloudId: cloud.id, userId: viewerId, leftAt: null },
          select: { id: true },
        })
      : null;
    if (!member)
      throw new BadRequestException({
        message:
          'O/A host mudou as configurações da Cloud para não receber novos membros.',
      });
  }

  private async requireCloudMembership(cloudId: string, userId: string) {
    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
      select: { authorId: true },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId === userId) {
      return;
    }

    const member = await this.prisma.cloudMember.findFirst({
      where: { cloudId, userId, leftAt: null },
      select: { id: true },
    });

    if (!member) {
      throw new UnauthorizedException({
        message: 'Você precisa ser membro desta cloud para realizar esta ação.',
      });
    }
  }

  private async requireCloudVisibility(
    cloud: {
      id: string;
      authorId: string;
      visibility: CloudVisibility;
      author?: { profile: { isPrivate: boolean } | null };
      sourceSparkId?: string | null;
    },
    viewerId: string,
  ) {
    const viewer = await this.prisma.user.findUnique({
      where: { id: viewerId },
      select: { isGuest: true },
    });
    if (viewer?.isGuest) {
      if (cloud.visibility !== CloudVisibility.public) {
        throw new NotFoundException({ message: 'Cloud não encontrada.' });
      }
    }

    const ban = await this.prisma.cloudBan.findUnique({
      where: { cloudId_userId: { cloudId: cloud.id, userId: viewerId } },
      select: { cloudId: true },
    });

    if (ban) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (viewer?.isGuest) return;

    const block = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: viewerId, blockedId: cloud.authorId },
          { blockerId: cloud.authorId, blockedId: viewerId },
        ],
      },
      select: { blockerId: true },
    });

    if (block) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    if (cloud.authorId === viewerId) {
      return;
    }

    // Private Clouds are visible only to the host and explicitly invited
    // members. A past leave does not revoke an invitation; bans do.
    if (cloud.visibility === CloudVisibility.private) {
      const membership = await this.prisma.cloudMember.findFirst({
        where: { cloudId: cloud.id, userId: viewerId },
        select: { id: true },
      });
      if (!membership) {
        throw new NotFoundException({ message: 'Cloud não encontrada.' });
      }
      return;
    }

    if (!cloud.author?.profile?.isPrivate) {
      return;
    }

    if (cloud.sourceSparkId) {
      const member = await this.prisma.cloudMember.findFirst({
        where: { cloudId: cloud.id, userId: viewerId },
        select: { id: true },
      });
      if (member) return;
    }

    const followsAuthor = await this.prisma.follow.findUnique({
      where: {
        followerId_followingId: {
          followerId: viewerId,
          followingId: cloud.authorId,
        },
      },
      select: { followerId: true },
    });

    if (!followsAuthor) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }
  }

  private async recordGuestVisit(userId: string, cloudId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const existingVisit = await tx.cloudMember.findUnique({
        where: { cloudId_userId: { cloudId, userId } },
        select: { id: true },
      });
      if (existingVisit) return;

      const visits = await tx.cloudMember.count({ where: { userId } });
      if (visits >= 5) {
        throw new UnauthorizedException({
          message:
            'O modo visitante permite acompanhar até cinco Clouds. Crie sua conta para continuar.',
        });
      }
      await tx.cloudMember.create({
        data: { cloudId, userId, role: 'member' },
      });
    });
  }

  private async recordAnonymousVisit(ipAddress: string, cloudId: string) {
    const ipHash = crypto
      .createHash('sha256')
      .update(ipAddress.trim().toLowerCase() || 'unknown')
      .digest('hex');
    await this.prisma.$transaction(async (tx) => {
      // The PostgreSQL function returns `void`; executeRaw avoids asking Prisma
      // to deserialize that unsupported result type while retaining the lock.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ipHash}))`;
      const existing = await tx.guestCloudVisit.findUnique({
        where: { ipHash_cloudId: { ipHash, cloudId } },
        select: { id: true },
      });
      if (existing) return;
      const visits = await tx.guestCloudVisit.count({ where: { ipHash } });
      if (visits >= 5) {
        throw new UnauthorizedException({
          code: 'GUEST_CLOUD_LIMIT_REACHED',
          message:
            'O modo visitante permite acompanhar até cinco Clouds. Entre ou crie sua conta para continuar.',
        });
      }
      await tx.guestCloudVisit.create({ data: { ipHash, cloudId } });
    });
  }

  private normalizeTake(rawTake?: number): number {
    if (!rawTake || Number.isNaN(rawTake)) {
      return 50;
    }

    return Math.max(1, Math.min(rawTake, 100));
  }

  private cloudActivityNotificationIntervalMs(createdAt: Date): number {
    const ageMs = Math.max(0, Date.now() - createdAt.getTime());
    if (ageMs < 10 * 60 * 1000) return 3 * 60 * 1000;
    if (ageMs < 30 * 60 * 1000) return 6 * 60 * 1000;
    return 10 * 60 * 1000;
  }

  /** Persists the throttle so periodic summaries work across all devices. */
  private async notifyCloudUserAboutActivity(
    userId: string,
    title: string,
    body: string,
    cloud: {
      id: string;
      authorId: string;
      title: string;
      createdAt: Date;
    },
    commentPreview?: string,
  ): Promise<void> {
    const intervalMs = this.cloudActivityNotificationIntervalMs(
      cloud.createdAt,
    );
    const since = new Date(Date.now() - intervalMs);
    const recentActivity = await this.prisma.notification.findFirst({
      where: {
        userId,
        type: 'cloud_activity',
        entityType: 'cloud',
        entityId: cloud.id,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    if (recentActivity) return;

    let activityVariant: 'general' | 'comment' | undefined;
    if (commentPreview !== undefined) {
      const previous = await this.prisma.notification.findFirst({
        where: {
          userId,
          type: 'cloud_activity',
          entityType: 'cloud',
          entityId: cloud.id,
        },
        orderBy: { createdAt: 'desc' },
        select: { metadata: true },
      });
      const metadata = previous?.metadata as
        { activityVariant?: string } | null | undefined;
      activityVariant =
        commentPreview && metadata?.activityVariant !== 'comment' && previous
          ? 'comment'
          : 'general';
      title =
        activityVariant === 'comment'
          ? `Alguém comentou em ${cloud.title}: ${commentPreview}`.slice(0, 180)
          : `Novos comentários na cloud ${cloud.title}`.slice(0, 180);
      body =
        activityVariant === 'comment'
          ? commentPreview
          : `Há novos comentários em “${cloud.title}”.`;
    }

    const notification = await this.prisma.notification.create({
      data: {
        userId,
        type: 'cloud_activity',
        entityType: 'cloud',
        entityId: cloud.id,
        title,
        body,
        ...(activityVariant ? { metadata: { activityVariant } } : {}),
      },
    });
    await this.pushNotifications.send(userId, {
      title: notification.title,
      body: notification.body,
      url: `/cloud/${cloud.id}`,
      tag: `cloud-activity-${cloud.id}`,
      kind: 'cloud_message',
      cloudId: cloud.id,
    });
  }

  private notifyCloudCreatorAboutActivity(cloud: {
    id: string;
    authorId: string;
    title: string;
    createdAt: Date;
  }): Promise<void> {
    return this.notifyCloudUserAboutActivity(
      cloud.authorId,
      'Há movimentações em sua Cloud',
      `Há novas interações em “${cloud.title}”.`,
      cloud,
    );
  }

  private async createCloudMessage(
    userId: string,
    cloudId: string,
    input: CreateCloudMessageInput,
  ): Promise<CloudMessagePayload> {
    const cloud = await this.requireCloudAccess(cloudId, userId);
    this.requireActiveCloud(cloud);
    const replyToMessageId = input.replyToMessageId?.trim() || null;
    const type =
      input.type === 'audio' || input.type === 'image' || input.type === 'link'
        ? input.type
        : 'text';
    const mentions =
      type === 'text'
        ? await this.validateMentions(
            cloud,
            userId,
            input.content ?? '',
            input.mentions,
          )
        : [];

    const replyTarget = replyToMessageId
      ? await this.prisma.cloudMessage.findFirst({
          where: {
            id: replyToMessageId,
            cloudId,
            deletedAt: null,
          },
          select: { id: true, userId: true },
        })
      : null;

    if (replyToMessageId && !replyTarget) {
      throw new BadRequestException({
        message: 'A mensagem de resposta não foi encontrada.',
      });
    }

    const created = await this.prisma.cloudMessage.create({
      data: {
        cloudId,
        userId,
        type,
        content: input.content ?? null,
        mentions,
        mediaUrl: input.mediaUrl ?? null,
        isSticker: input.isSticker === true,
        replyToMessageId,
      },
      include: this.messageInclude(),
    });

    const mentionedIds = new Set(mentions.map((mention) => mention.userId));
    const directReplyRecipientId =
      replyTarget && replyTarget.userId !== userId ? replyTarget.userId : null;
    const immediateRecipientIds = new Set(mentionedIds);
    if (directReplyRecipientId)
      immediateRecipientIds.add(directReplyRecipientId);
    const senderName =
      created.user.profile?.displayName ||
      created.user.profile?.username ||
      'Alguém';
    const preview = (created.content || 'enviou uma mensagem')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    await Promise.all(
      Array.from(immediateRecipientIds, async (recipientId) => {
        if (recipientId === userId) return;
        const mentioned = mentionedIds.has(recipientId);
        const replied = recipientId === directReplyRecipientId;
        const notification = await this.prisma.notification.create({
          data: {
            userId: recipientId,
            type: mentioned ? 'cloud_mention' : 'cloud_comment',
            entityType: 'cloud_message',
            entityId: created.id,
            metadata: { cloudId, messageId: created.id },
            title:
              mentioned && replied
                ? `${senderName} respondeu e mencionou você na Cloud ${cloud.title}`
                : mentioned
                  ? `${senderName} mencionou você na Cloud ${cloud.title}`
                  : `${senderName} respondeu ao seu comentário na Cloud ${cloud.title}`,
            body: preview,
          },
        });
        await this.pushNotifications.send(recipientId, {
          title: notification.title,
          body: notification.body,
          url: `/cloud/${cloudId}?message=${created.id}`,
          tag: notification.id,
          kind: 'cloud_message',
          cloudId,
        });
      }),
    );

    // Only activity from somebody else may notify the creator. A direct
    // mention remains immediate and already conveys the relevant activity.
    if (cloud.authorId !== userId && !mentionedIds.has(cloud.authorId)) {
      await this.notifyCloudCreatorAboutActivity(cloud);
    }

    const participants = await this.prisma.cloudMember.findMany({
      where: { cloudId, leftAt: null, userId: { not: userId } },
      select: { userId: true },
    });
    await Promise.all(
      participants
        .map((participant) => participant.userId)
        .filter(
          (participantId) =>
            participantId !== cloud.authorId &&
            !immediateRecipientIds.has(participantId),
        )
        .map((participantId) =>
          this.notifyCloudUserAboutActivity(
            participantId,
            `Novos comentários na Cloud ${cloud.title}`,
            `Há novos comentários em “${cloud.title}”.`,
            cloud,
            type === 'text'
              ? (created.content || '')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 140)
              : '',
          ),
        ),
    );

    return this.mapMessage(created, input.clientMessageId?.trim() || null);
  }

  private async validateMentions(
    cloud: { id: string; authorId: string },
    authorId: string,
    content: string,
    input?: CloudMention[],
  ): Promise<CloudMention[]> {
    if (input === undefined) return [];
    if (!Array.isArray(input) || input.length > 20)
      throw new BadRequestException({ message: 'Menções inválidas.' });
    const mentions = input.map((item) => ({
      userId: item?.userId,
      username: item?.username,
      start: item?.start,
      end: item?.end,
    }));
    mentions.sort((a, b) => a.start - b.start);
    let lastEnd = 0;
    for (const mention of mentions) {
      if (
        typeof mention.userId !== 'string' ||
        typeof mention.username !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(mention.userId) ||
        !Number.isInteger(mention.start) ||
        !Number.isInteger(mention.end) ||
        mention.start < lastEnd ||
        mention.end <= mention.start ||
        mention.end > content.length ||
        content.slice(mention.start, mention.end) !== `@${mention.username}`
      ) {
        throw new BadRequestException({ message: 'Menções inválidas.' });
      }
      lastEnd = mention.end;
    }
    if (!mentions.length) return [];
    const ids = Array.from(new Set(mentions.map((mention) => mention.userId)));
    const [profiles, members, follows] = await Promise.all([
      this.prisma.profile.findMany({
        where: { userId: { in: ids } },
        select: { userId: true, username: true },
      }),
      this.prisma.cloudMember.findMany({
        where: { cloudId: cloud.id, userId: { in: ids }, leftAt: null },
        select: { userId: true },
      }),
      this.prisma.follow.findMany({
        where: { followerId: authorId, followingId: { in: ids } },
        select: { followingId: true },
      }),
    ]);
    const names = new Map(
      profiles.map((profile) => [profile.userId, profile.username]),
    );
    const allowed = new Set([
      cloud.authorId,
      ...members.map((member) => member.userId),
      ...follows.map((follow) => follow.followingId),
    ]);
    if (
      mentions.some(
        (mention) =>
          names.get(mention.userId) !== mention.username ||
          !allowed.has(mention.userId),
      )
    ) {
      throw new BadRequestException({
        message: 'Mencione membros da Cloud ou pessoas que você segue.',
      });
    }
    return mentions;
  }

  private messageInclude() {
    return {
      user: {
        include: {
          profile: true,
        },
      },
      replyToMessage: {
        include: {
          user: {
            include: {
              profile: true,
            },
          },
        },
      },
      reactions: {
        include: {
          user: {
            include: {
              profile: true,
            },
          },
        },
      },
    } as const;
  }

  private mapMessage(
    message: CloudMessageWithRelations,
    clientMessageId: string | null = null,
  ): CloudMessagePayload {
    const profile = message.user.profile;

    if (!profile) {
      throw new Error('Message sender profile is required.');
    }

    return {
      id: message.id,
      cloudId: message.cloudId,
      senderId: message.userId,
      type: message.type,
      content: message.content,
      mentions: Array.isArray(message.mentions)
        ? message.mentions.filter(
            (item): item is CloudMention =>
              typeof item === 'object' &&
              item !== null &&
              'userId' in item &&
              'start' in item &&
              'end' in item &&
              'username' in item,
          )
        : [],
      mediaUrl: message.mediaUrl,
      isSticker: message.isSticker,
      isPinned: message.isPinned,
      clientMessageId,
      replyToMessageId: message.replyToMessageId,
      createdAt: message.createdAt.toISOString(),
      updatedAt: message.updatedAt.toISOString(),
      editedAt: message.editedAt?.toISOString() ?? null,
      deletedAt: message.deletedAt?.toISOString() ?? null,
      sender: {
        id: message.user.id,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      },
      replyTo: message.replyToMessage
        ? {
            id: message.replyToMessage.id,
            sender:
              message.replyToMessage.user.profile?.displayName || 'Usuário',
            content: message.replyToMessage.content,
          }
        : null,
      reactions: message.reactions.map((reaction) => ({
        id: reaction.id,
        emoji: reaction.emoji,
        userId: reaction.userId,
        user: {
          id: reaction.user.id,
          username: reaction.user.profile?.username || '',
          displayName: reaction.user.profile?.displayName || '',
          avatarUrl: reaction.user.profile?.avatarUrl ?? null,
        },
        createdAt: reaction.createdAt.toISOString(),
      })),
    };
  }

  private buildDataUrl(mimeType: string, buffer: Buffer) {
    return `data:${mimeType};base64,${buffer.toString('base64')}`;
  }

  // ── Invite ────────────────────────────────────────────────────────────────

  async createInvite(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true; invite: CloudInvitePayload }> {
    const current = await this.requireRegisteredSession(token);
    const cloud = await this.requireCloudAccess(cloudId, current.user.id);

    if (cloud.visibility === CloudVisibility.private) {
      if (cloud.authorId !== current.user.id) {
        throw new UnauthorizedException({
          message: 'Somente o criador pode convidar para esta Cloud.',
        });
      }
    }

    let inviteToken: string;

    try {
      // Reuse an existing non-expired invite if one exists
      const existing = await this.prisma.cloudInvite.findFirst({
        where: {
          cloudId,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existing) {
        inviteToken = existing.token;
      } else {
        const created = await this.prisma.cloudInvite.create({
          data: {
            cloudId,
            token: crypto.randomBytes(24).toString('hex'),
          },
        });
        inviteToken = created.token;
      }
    } catch {
      // CloudInvite table may not exist yet (migration pending) — use a deterministic token
      inviteToken = `cid_${cloudId.replace(/-/g, '')}`;
    }

    return {
      ok: true,
      invite: {
        token: inviteToken,
        cloudId: cloud.id,
        cloud: {
          id: cloud.id,
          title: cloud.title,
          duration: cloud.duration,
          createdAt: cloud.createdAt.toISOString(),
          authorId: cloud.authorId,
          visibility:
            cloud.visibility === CloudVisibility.private ? 'private' : 'public',
        },
      },
    };
  }

  async resolveInvite(
    token: string | null,
    inviteToken: string,
  ): Promise<{ ok: true; invite: CloudInvitePayload }> {
    // resolveInvite does NOT require a session — anyone with the link can see the cloud details.
    // The join step enforces authentication.

    // Support deterministic fallback token: cid_<cloudIdWithoutDashes>
    if (inviteToken.startsWith('cid_')) {
      const rawId = inviteToken.slice(4);
      // Reconstruct UUID: 8-4-4-4-12
      const uuid = `${rawId.slice(0, 8)}-${rawId.slice(8, 12)}-${rawId.slice(12, 16)}-${rawId.slice(16, 20)}-${rawId.slice(20)}`;
      const cloud = await this.prisma.cloud.findFirst({
        where: { id: uuid, deletedAt: null },
      });
      if (!cloud) {
        throw new NotFoundException({
          message: 'Convite inválido ou expirado.',
        });
      }
      if (cloud.visibility === CloudVisibility.private) {
        const current = await this.requireSession(token);
        await this.requireCloudVisibility(cloud, current.user.id);
      }
      return {
        ok: true,
        invite: {
          token: inviteToken,
          cloudId: cloud.id,
          cloud: {
            id: cloud.id,
            title: cloud.title,
            duration: cloud.duration,
            createdAt: cloud.createdAt.toISOString(),
            authorId: cloud.authorId,
            visibility:
              cloud.visibility === CloudVisibility.private
                ? 'private'
                : 'public',
          },
        },
      };
    }

    try {
      const invite = await this.prisma.cloudInvite.findUnique({
        where: { token: inviteToken },
        include: { cloud: true },
      });

      if (!invite || invite.cloud.deletedAt !== null) {
        throw new NotFoundException({
          message: 'Convite inválido ou expirado.',
        });
      }

      if (invite.expiresAt && invite.expiresAt < new Date()) {
        throw new BadRequestException({ message: 'Este convite expirou.' });
      }
      if (invite.cloud.visibility === CloudVisibility.private) {
        const current = await this.requireSession(token);
        await this.requireCloudVisibility(invite.cloud, current.user.id);
      }

      return {
        ok: true,
        invite: {
          token: invite.token,
          cloudId: invite.cloudId,
          cloud: {
            id: invite.cloud.id,
            title: invite.cloud.title,
            duration: invite.cloud.duration,
            createdAt: invite.cloud.createdAt.toISOString(),
            authorId: invite.cloud.authorId,
            visibility:
              invite.cloud.visibility === CloudVisibility.private
                ? 'private'
                : 'public',
          },
        },
      };
    } catch (err) {
      if (
        err instanceof NotFoundException ||
        err instanceof BadRequestException
      ) {
        throw err;
      }
      // Table doesn't exist yet — re-throw as not found
      throw new NotFoundException({ message: 'Convite inválido ou expirado.' });
    }
  }

  // ── Join / Leave ──────────────────────────────────────────────────────────

  private async createSystemMessage(
    cloudId: string,
    content: string,
    senderId: string,
  ): Promise<CloudMessagePayload> {
    const created = await this.prisma.cloudMessage.create({
      data: {
        cloudId,
        userId: senderId,
        type: 'system',
        content,
      },
      include: this.messageInclude(),
    });
    return this.mapMessage(created, null);
  }

  async createJoinNotification(
    cloudId: string,
    userId: string,
  ): Promise<CloudMessagePayload> {
    const userWithProfile = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    const displayName =
      userWithProfile?.profile?.displayName ||
      userWithProfile?.profile?.username ||
      'Usuário';
    return this.createSystemMessage(
      cloudId,
      `${displayName} entrou na cloud`,
      userId,
    );
  }

  private escapeReportHtml(value: string): string {
    return value.replace(
      /[&<>'"]/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          "'": '&#39;',
          '"': '&quot;',
        })[character] ?? character,
    );
  }

  async createLeaveNotification(
    cloudId: string,
    userId: string,
  ): Promise<CloudMessagePayload> {
    const userWithProfile = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    const displayName =
      userWithProfile?.profile?.displayName ||
      userWithProfile?.profile?.username ||
      'Usuário';
    return this.createSystemMessage(
      cloudId,
      `${displayName} saiu da cloud`,
      userId,
    );
  }

  async setAcceptingMembers(
    token: string | null,
    cloudId: string,
    acceptingMembers: boolean,
  ) {
    const current = await this.requireRegisteredSession(token);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Cloud" WHERE id = ${cloudId}::uuid FOR UPDATE`;
      const cloud = await tx.cloud.findFirst({
        where: { id: cloudId, deletedAt: null },
        include: this.cloudInclude(),
      });
      if (!cloud)
        throw new NotFoundException({ message: 'Cloud não encontrada.' });
      if (cloud.authorId !== current.user.id)
        throw new UnauthorizedException({
          message: 'Apenas o criador pode alterar a entrada de participantes.',
        });
      this.requireActiveCloud(cloud);
      if (cloud.acceptingMembers === acceptingMembers)
        return { cloud: this.mapCloud(cloud), message: null };
      const updated = await tx.cloud.update({
        where: { id: cloudId },
        data: { acceptingMembers },
        include: this.cloudInclude(),
      });
      const name =
        current.user.profile?.displayName ||
        current.user.profile?.username ||
        'Usuário';
      const message = await tx.cloudMessage.create({
        data: {
          cloudId,
          userId: current.user.id,
          type: 'system',
          content: acceptingMembers
            ? `${name} abriu a cloud para novos participantes`
            : `${name} fechou a cloud para novos participantes`,
        },
        include: this.messageInclude(),
      });
      return {
        cloud: this.mapCloud(updated),
        message: this.mapMessage(message, null),
      };
    });
  }

  async joinCloud(
    token: string | null,
    cloudId: string,
  ): Promise<{
    ok: true;
    userId: string;
    entered: boolean;
    waiting: boolean;
    leftCloudIds: string[];
  }> {
    const current = await this.requireSession(token);

    const { cloud, waiting, membershipChanged } =
      await this.prisma.$transaction(async (tx) => {
        // Serialize admission with the host's settings change on the same row.
        await tx.$queryRaw`SELECT id FROM "Cloud" WHERE id = ${cloudId}::uuid FOR UPDATE`;
        const cloud = await tx.cloud.findFirst({
          where: { id: cloudId, deletedAt: null },
        });

        if (!cloud) {
          throw new NotFoundException({ message: 'Cloud não encontrada.' });
        }

        // A scheduled Cloud accepts its waiting list before it opens, but its
        // chat remains unavailable until the scheduled instant.
        const waiting = Boolean(
          cloud.scheduledAt && cloud.scheduledAt.getTime() > Date.now(),
        );
        if (
          current.user.isGuest &&
          (waiting || cloud.visibility !== CloudVisibility.public)
        ) {
          throw new NotFoundException({ message: 'Cloud não encontrada.' });
        }
        if (!waiting) this.requireActiveCloud(cloud);

        // Block banned users
        const ban = await tx.cloudBan.findUnique({
          where: { cloudId_userId: { cloudId, userId: current.user.id } },
        });
        if (ban) {
          throw new UnauthorizedException({
            message: 'Você foi banido desta cloud.',
          });
        }

        // Private Clouds require a membership granted at creation time. Public
        // Clouds continue to create membership on entry.
        const existing = await tx.cloudMember.findFirst({
          where: { cloudId, userId: current.user.id },
        });

        if (current.user.isGuest && !existing) {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${current.user.id}::uuid FOR UPDATE`;
          const visits = await tx.cloudMember.count({
            where: { userId: current.user.id },
          });
          if (visits >= 5) {
            throw new UnauthorizedException({
              message:
                'O modo visitante permite acompanhar até cinco Clouds. Crie sua conta para continuar.',
            });
          }
        }

        if (
          cloud.acceptingMembers === false &&
          cloud.authorId !== current.user.id &&
          (!existing || existing.leftAt !== null)
        ) {
          throw new BadRequestException({
            message:
              'O/A host mudou as configurações da Cloud para não receber novos membros.',
          });
        }

        if (
          cloud.visibility === CloudVisibility.private &&
          cloud.authorId !== current.user.id &&
          !existing
        ) {
          throw new NotFoundException({ message: 'Cloud não encontrada.' });
        }

        let membershipChanged = false;
        if (existing) {
          if (existing.leftAt !== null) {
            await tx.cloudMember.update({
              where: { id: existing.id },
              data: { leftAt: null, joinedAt: new Date() },
            });
            membershipChanged = true;
          }
        } else {
          await tx.cloudMember.create({
            data: {
              cloudId,
              userId: current.user.id,
              role: 'member',
            },
          });
          membershipChanged = true;
        }

        return { cloud, waiting, membershipChanged };
      });

    // A person may take part in only one live Cloud at a time. Joining a new
    // live Cloud ends every other active participation before the new entry is
    // announced. Scheduled Cloud waiting lists are not participation, so they
    // do not interrupt the current conversation.
    const previousMemberships = waiting
      ? []
      : await this.prisma.cloudMember.findMany({
          where: {
            userId: current.user.id,
            cloudId: { not: cloudId },
            leftAt: null,
            cloud: { status: CloudStatus.active, deletedAt: null },
          },
          select: { cloudId: true },
        });
    const leftCloudIds = previousMemberships.map(
      (membership) => membership.cloudId,
    );
    if (leftCloudIds.length > 0) {
      await this.prisma.cloudMember.updateMany({
        where: {
          userId: current.user.id,
          cloudId: { in: leftCloudIds },
          leftAt: null,
        },
        data: { leftAt: new Date() },
      });
    }

    // The author and invited people are pre-created as members. Their first
    // actual visit must still receive an entry message, while reloads must not.
    const hasEntryNotification = await this.prisma.cloudMessage.findFirst({
      where: {
        cloudId,
        userId: current.user.id,
        type: 'system',
        content: { endsWith: ' entrou na cloud' },
        deletedAt: null,
      },
      select: { id: true },
    });

    const entered = membershipChanged || !hasEntryNotification;
    if (entered && !waiting && cloud.authorId !== current.user.id) {
      await this.notifyCloudCreatorAboutActivity(cloud);
    }

    return {
      ok: true,
      userId: current.user.id,
      entered,
      waiting,
      leftCloudIds,
    };
  }

  async leaveCloud(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true; userId: string; left: boolean }> {
    const current = await this.requireSession(token);

    const cloud = await this.prisma.cloud.findFirst({
      where: { id: cloudId, deletedAt: null },
    });

    if (!cloud) {
      throw new NotFoundException({ message: 'Cloud não encontrada.' });
    }

    const member = await this.prisma.cloudMember.findFirst({
      where: { cloudId, userId: current.user.id, leftAt: null },
    });

    if (!member) {
      // A minimized Cloud can outlive a tab refresh or a previous successful
      // leave request. Treat a second exit as complete instead of blocking the
      // user with an error; no duplicate system message will be emitted.
      return { ok: true, userId: current.user.id, left: false };
    }

    await this.prisma.cloudMember.update({
      where: { id: member.id },
      data: { leftAt: new Date() },
    });

    return { ok: true, userId: current.user.id, left: true };
  }

  /** Records that the author left the conversation without relinquishing
   * ownership. Keeping the same membership transition makes a later entry
   * from the feed observable just like any other member re-entry. */
  async exitCloudConversation(
    token: string | null,
    cloudId: string,
  ): Promise<{ ok: true; userId: string; left: boolean }> {
    return this.leaveCloud(token, cloudId);
  }

  private cloudInclude() {
    return {
      author: {
        include: {
          profile: true,
        },
      },
      originCloud: { select: { id: true, title: true } },
      media: true,
      members: {
        orderBy: { joinedAt: 'asc' as const },
        include: {
          user: {
            include: {
              profile: true,
            },
          },
        },
      },
      _count: {
        select: {
          hypes: true,
          members: { where: { leftAt: null as Date | null } },
        },
      },
    };
  }

  private async requireSession(token: string | null) {
    const session = await this.authService.resolveSession(token);
    if (!session) {
      throw new UnauthorizedException({ message: 'Sessão não encontrada.' });
    }
    return session;
  }

  private async requireRegisteredSession(token: string | null) {
    const session = await this.requireSession(token);
    if (session.user.isGuest) {
      throw new UnauthorizedException({
        message: 'Crie sua conta para realizar esta ação.',
      });
    }
    return session;
  }

  // Check for expired clouds
  private async expireDueClouds() {
    const now = new Date();
    const durationCutoffs = [...ALLOWED_DURATIONS, '48h'].map((duration) => ({
      duration,
      cutoff: new Date(
        now.getTime() - (DURATION_TO_SECONDS[duration] ?? 5 * 60) * 1000,
      ),
    }));
    const activeClouds = await this.prisma.cloud.findMany({
      where: {
        status: CloudStatus.active,
        deletedAt: null,
        OR: durationCutoffs.map(({ duration, cutoff }) => ({
          duration,
          OR: [
            { startedAt: { lte: cutoff } },
            { startedAt: null, createdAt: { lte: cutoff } },
          ],
        })),
      },
      select: { id: true, duration: true, startedAt: true, createdAt: true },
    });

    await Promise.all(
      activeClouds.map(async (cloud) => {
        const durationSeconds = DURATION_TO_SECONDS[cloud.duration] ?? 5 * 60;
        const endTime = new Date(
          (cloud.startedAt ?? cloud.createdAt).getTime() +
            durationSeconds * 1000,
        );
        if (now >= endTime) {
          await this.prisma.cloud.update({
            where: { id: cloud.id },
            data: {
              status: CloudStatus.ended,
              endedAt: endTime,
            },
          });
        }
      }),
    );
  }

  private mapCloud(cloud: CloudWithRelations): CloudPayload {
    const profile = cloud.author.profile;

    if (!profile) {
      throw new Error('Author profile is required.');
    }

    return {
      id: cloud.id,
      acceptingMembers: cloud.acceptingMembers,
      title: cloud.title,
      description: cloud.content,
      duration: cloud.duration,
      editCount: cloud.editCount,
      visibility:
        cloud.visibility === CloudVisibility.private ? 'private' : 'public',
      createdAt: cloud.createdAt.toISOString(),
      startedAt: cloud.startedAt?.toISOString() ?? null,
      updatedAt: cloud.updatedAt.toISOString(),
      endedAt: cloud.endedAt?.toISOString() ?? null,
      scheduledAt: cloud.scheduledAt?.toISOString() ?? null,
      authorId: cloud.authorId,
      author: {
        id: cloud.author.id,
        name: profile.displayName,
        username: profile.username,
        avatarUrl: profile.avatarUrl,
        location: profile.location,
      },
      hypesCount: cloud._count.hypes,
      membersCount: cloud._count.members,
      participantsCount: cloud._count.members,
      originCloud: cloud.originCloud
        ? { id: cloud.originCloud.id, title: cloud.originCloud.title }
        : null,
      members: cloud.members
        .filter((member) => member.leftAt === null)
        .filter((member) => member.user.profile)
        .map((member) => ({
          id: member.id,
          userId: member.userId,
          role: member.role,
          user: {
            id: member.user.id,
            profile: {
              displayName: member.user.profile!.displayName,
              username: member.user.profile!.username,
              avatarUrl: member.user.profile!.avatarUrl,
            },
          },
        })),
      participantProfiles: cloud.members
        .filter((member) => member.leftAt === null)
        .filter((member) => member.user.profile)
        .map((member) => ({
          id: member.user.id,
          name: member.user.profile!.displayName,
          username: member.user.profile!.username,
          avatarUrl: member.user.profile!.avatarUrl,
        })),
      media: mapCloudMedia(cloud.media),
      href: `/cloud/${cloud.id}`,
      status: cloud.status,
    };
  }

  async getActiveMembers(cloudId: string) {
    const members = await this.prisma.cloudMember.findMany({
      where: { cloudId, leftAt: null },
      include: { user: { include: { profile: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    return members
      .filter((member) => member.user.profile)
      .map((member) => ({
        id: member.id,
        userId: member.userId,
        role: member.role,
        user: {
          id: member.user.id,
          profile: {
            displayName: member.user.profile!.displayName,
            username: member.user.profile!.username,
            avatarUrl: member.user.profile!.avatarUrl,
          },
        },
      }));
  }
}
