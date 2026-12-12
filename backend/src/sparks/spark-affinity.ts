import type { PrismaService } from '../infrastructure/prisma/prisma.service';

const DAY = 86400000;
const ignored = new Set(
  'agora ainda aqui assim como comigo deles delas dessa desse desta deste depois isso isto mais mesmo muito minha minhas nosso outra outro onde para pela pelo pode porque quando quem sempre sera sobre também tambem todas todos tudo voce vocês voces video spark sparks parte canal segue curte curtir'.split(
    ' ',
  ),
);
type SparkSignal = { id: string; authorId: string; caption: string | null };
export type SparkAffinity = {
  authors: Map<string, number>;
  terms: Map<string, number>;
};

function terms(caption: string | null) {
  const words =
    (caption ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[a-z0-9]{4,}/g) ?? [];
  return [
    ...new Set(
      words.filter((word) => !ignored.has(word) && !/^\d+$/.test(word)),
    ),
  ].slice(0, 30);
}

export async function loadSparkAffinity(
  db: PrismaService,
  userId: string | null,
  now = Date.now(),
): Promise<SparkAffinity> {
  const affinity: SparkAffinity = { authors: new Map(), terms: new Map() };
  if (!userId) return affinity;
  const since = new Date(now - 60 * DAY);
  const spark = {
    select: {
      id: true,
      authorId: true,
      caption: true,
      media: { select: { durationMs: true } },
    },
  } as const;
  const eligible = { deletedAt: null, authorId: { not: userId } };
  const [likes, comments, watches] = await Promise.all([
    db.sparkHype.findMany({
      where: { userId, createdAt: { gte: since }, spark: eligible },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { createdAt: true, spark },
    }),
    db.sparkComment.findMany({
      where: { authorId: userId, createdAt: { gte: since }, spark: eligible },
      distinct: ['sparkId'],
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { createdAt: true, spark },
    }),
    db.sparkWatchProgress.findMany({
      where: { userId, updatedAt: { gte: since }, spark: eligible },
      orderBy: { updatedAt: 'desc' },
      take: 150,
      select: { updatedAt: true, watchedMs: true, spark },
    }),
  ]);
  function add(item: SparkSignal, date: Date, weight: number) {
    const value =
      weight * Math.pow(0.5, Math.max(0, now - date.getTime()) / (14 * DAY));
    const increase = (map: Map<string, number>, key: string) =>
      map.set(key, Math.min(16, (map.get(key) ?? 0) + value));
    increase(affinity.authors, item.authorId);
    for (const word of terms(item.caption)) increase(affinity.terms, word);
  }
  for (const item of likes) add(item.spark, item.createdAt, 4);
  for (const item of comments) add(item.spark, item.createdAt, 3);
  for (const item of watches) {
    const duration = item.spark.media?.durationMs;
    if (!duration || item.watchedMs < Math.min(3000, duration * 0.65)) continue;
    add(item.spark, item.updatedAt, 4 * Math.min(1, item.watchedMs / duration));
  }
  return affinity;
}

export function sparkRelevance(spark: SparkSignal, affinity: SparkAffinity) {
  const matches = terms(spark.caption)
    .map((term) => affinity.terms.get(term) ?? 0)
    .filter((weight) => weight > 0)
    .sort((a, b) => b - a);
  const subject =
    matches.length >= 2
      ? matches.slice(0, 3).reduce((total, weight) => total + weight, 0) /
        Math.min(3, matches.length)
      : 0;
  return (affinity.authors.get(spark.authorId) ?? 0) * 0.65 + subject;
}

export function rankSparks<T extends SparkSignal>(
  recent: T[],
  affinity: SparkAffinity,
) {
  const scored = recent
    .map((spark, index) => ({
      spark,
      index,
      relevance: sparkRelevance(spark, affinity),
    }))
    .sort((a, b) => b.relevance - a.relevance || a.index - b.index);
  const exploration = scored.filter((item) => item.relevance === 0);
  const chosen = new Set<string>();
  const result: T[] = [];
  let rankedIndex = 0;
  let explorationIndex = 0;
  while (result.length < scored.length) {
    let item =
      result.length % 5 === 4 ? exploration[explorationIndex++] : undefined;
    if (!item || chosen.has(item.spark.id)) {
      while (chosen.has(scored[rankedIndex].spark.id)) rankedIndex++;
      item = scored[rankedIndex++];
    }
    chosen.add(item.spark.id);
    result.push(item.spark);
  }
  return result;
}
