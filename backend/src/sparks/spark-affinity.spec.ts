import { PrismaService } from '../infrastructure/prisma/prisma.service';
import {
  loadSparkAffinity,
  rankSparks,
  sparkRelevance,
} from './spark-affinity';

it('combina hypes, comentários e tempo assistido, com redução do peso de ações antigas', async () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const spark = {
    id: 'source',
    authorId: 'ana',
    caption: 'Cinema japonês por aqui',
    media: { durationMs: 10000 },
  };
  const recent = new Date(now);
  const db = {
    sparkHype: {
      findMany: jest.fn().mockResolvedValue([{ spark, createdAt: recent }]),
    },
    sparkComment: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { spark, createdAt: new Date(now - 14 * 86400000) },
        ]),
    },
    sparkWatchProgress: {
      findMany: jest.fn().mockResolvedValue([
        { spark, updatedAt: recent, watchedMs: 7500 },
        {
          spark: { ...spark, authorId: 'beto' },
          updatedAt: recent,
          watchedMs: 100,
        },
      ]),
    },
  } as unknown as PrismaService;
  const affinity = await loadSparkAffinity(db, 'viewer', now);
  expect(affinity.authors.get('ana')).toBeCloseTo(8.5);
  expect(affinity.authors.has('beto')).toBe(false);
  expect(
    sparkRelevance(
      { id: 'a', authorId: 'new', caption: 'Cinema japonês' },
      affinity,
    ),
  ).toBeGreaterThan(0);
  expect(
    sparkRelevance(
      { id: 'b', authorId: 'new', caption: 'Cinema daqui' },
      affinity,
    ),
  ).toBe(0);
  const discovery = { id: 'new', authorId: 'new', caption: null };
  const familiar = Array.from({ length: 6 }, (_, i) => ({
    ...spark,
    id: String(i),
  }));
  const ranked = rankSparks([discovery, ...familiar], affinity);
  expect(ranked[0]).toBe(familiar[0]);
  expect(ranked[4]).toBe(discovery);
  expect(new Set(ranked.map((item) => item.id)).size).toBe(7);
});
