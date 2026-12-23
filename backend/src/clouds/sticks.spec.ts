import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../infrastructure/prisma/prisma.service';
import { SticksService } from './sticks.service';

const packId = '11111111-1111-4111-8111-111111111111';
const stickerId = '22222222-2222-4222-8222-222222222222';
const ownerId = '33333333-3333-4333-8333-333333333333';
const mediaUrl = 'data:image/gif;base64,R0lGODlh';

function setup() {
  const prisma = {
    stickerPack: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: packId }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    savedSticker: {
      findMany: jest.fn().mockResolvedValue([{ id: stickerId, mediaUrl }]),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const auth = {
    resolveSession: jest
      .fn()
      .mockResolvedValue({ user: { id: 'viewer', isGuest: false } }),
  };
  const service = new SticksService(
    prisma as unknown as PrismaService,
    auth as unknown as AuthService,
  );
  return { service, prisma, auth };
}

it('cria pacotes privados por padrão e só aceita figurinhas pertencentes à conta', async () => {
  const { service, prisma } = setup();
  await expect(
    service.write('token', { title: 'Gatos', stickerIds: [stickerId] }),
  ).resolves.toEqual({ id: packId });
  expect(prisma.savedSticker.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { userId: 'viewer', id: { in: [stickerId] } },
    }),
  );
  const [created] = prisma.stickerPack.create.mock.calls[0] as [
    Prisma.StickerPackCreateArgs,
  ];
  expect(created.data).toMatchObject({
    ownerId: 'viewer',
    isPublic: false,
    entries: { create: [{ stickerId, position: 0 }] },
  });
  prisma.savedSticker.findMany.mockResolvedValueOnce([]);
  await expect(
    service.write('token', { title: 'Gatos', stickerIds: [stickerId] }),
  ).rejects.toThrow(BadRequestException);
  expect(prisma.stickerPack.create).toHaveBeenCalledTimes(1);
});

it('protege pacotes privados, perfis bloqueados e alterações de outros criadores', async () => {
  const { service, prisma } = setup();
  await expect(service.detail('token', packId)).rejects.toThrow(
    NotFoundException,
  );
  const [search] = prisma.stickerPack.findFirst.mock.calls[0] as [
    Prisma.StickerPackFindFirstArgs,
  ];
  expect(search.where).toMatchObject({
    id: packId,
    OR: [
      { ownerId: 'viewer' },
      {
        isPublic: true,
        owner: {
          blockedUsers: { none: { blockedId: 'viewer' } },
          blockedByUsers: { none: { blockerId: 'viewer' } },
        },
      },
    ],
  });
  await expect(service.remove('token', packId)).rejects.toThrow(
    NotFoundException,
  );
  expect(prisma.stickerPack.deleteMany).toHaveBeenCalledWith({
    where: { id: packId, ownerId: 'viewer' },
  });
  await expect(service.list(null, true)).rejects.toThrow(UnauthorizedException);
});

it('adiciona o pacote visível à biblioteca dos chats de forma idempotente', async () => {
  const { service, prisma } = setup();
  prisma.stickerPack.findFirst.mockResolvedValueOnce({
    entries: [{ sticker: { mediaUrl, contentHash: 'hash' } }],
  });
  await expect(service.save('token', packId)).resolves.toEqual({ count: 1 });
  expect(prisma.savedSticker.createMany).toHaveBeenCalledWith({
    data: [{ userId: 'viewer', mediaUrl, contentHash: 'hash' }],
    skipDuplicates: true,
  });
});

it('filtra os pacotes do perfil por autor, publicação e privacidade', async () => {
  const { service, prisma } = setup();
  await service.list('token', true, undefined, 12, ownerId);
  const visibility = {
    ownerId,
    isPublic: true,
    entries: { some: {} },
    owner: {
      blockedUsers: { none: { blockedId: 'viewer' } },
      blockedByUsers: { none: { blockerId: 'viewer' } },
      OR: [
        { profile: { is: { isPrivate: false } } },
        { id: 'viewer' },
        { followers: { some: { followerId: 'viewer' } } },
      ],
    },
  };
  const [list] = prisma.stickerPack.findMany.mock.calls[0] as [
    Prisma.StickerPackFindManyArgs,
  ];
  expect(list).toMatchObject({ where: visibility, skip: 12 });
  await expect(service.detail('token', packId, ownerId)).rejects.toThrow(
    NotFoundException,
  );
  const [detail] = prisma.stickerPack.findFirst.mock.calls[0] as [
    Prisma.StickerPackFindFirstArgs,
  ];
  expect(detail.where).toMatchObject({ id: packId, ...visibility });
  await expect(service.list(null, false, undefined, 0, '')).rejects.toThrow(
    BadRequestException,
  );
  expect(prisma.stickerPack.findMany).toHaveBeenCalledTimes(1);
});

it('verifica a visibilidade do pacote e devolve só a imagem solicitada', async () => {
  const { service, prisma } = setup();
  await expect(service.preview('token', packId, stickerId)).rejects.toThrow(
    NotFoundException,
  );
  const [search] = prisma.stickerPack.findFirst.mock.calls[0] as [
    Prisma.StickerPackFindFirstArgs,
  ];
  expect(search).toMatchObject({
    where: {
      id: packId,
      OR: [
        { ownerId: 'viewer' },
        {
          isPublic: true,
          owner: {
            blockedUsers: { none: { blockedId: 'viewer' } },
            blockedByUsers: { none: { blockerId: 'viewer' } },
          },
        },
      ],
    },
    select: {
      entries: {
        where: { stickerId },
        take: 1,
        select: { sticker: { select: { mediaUrl: true } } },
      },
    },
  });
  prisma.stickerPack.findFirst.mockResolvedValueOnce({
    entries: [{ sticker: { mediaUrl } }],
  });
  await expect(service.preview('token', packId, stickerId)).resolves.toEqual({
    type: 'image/gif',
    bytes: Buffer.from('GIF89a'),
  });
});
