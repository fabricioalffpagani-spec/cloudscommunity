import type { Prisma } from '@prisma/client';

export function visibleSparkProfile(
  viewerId: string | null,
): Prisma.UserWhereInput {
  const publicProfile: Prisma.UserWhereInput = {
    profile: { is: { isPrivate: false } },
  };
  return {
    status: 'active',
    deletedAt: null,
    isGuest: false,
    ...(viewerId
      ? {
          blockedUsers: { none: { blockedId: viewerId } },
          blockedByUsers: { none: { blockerId: viewerId } },
          OR: [
            publicProfile,
            { id: viewerId },
            { followers: { some: { followerId: viewerId } } },
          ],
        }
      : publicProfile),
  };
}

export function visibleSequenceSpark(
  viewerId: string | null,
): Prisma.SparkWhereInput {
  return {
    OR: [{ roomOnly: true }, { author: visibleSparkProfile(viewerId) }],
  };
}
