import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { visibleSparkProfile } from '../sparks/spark-profile-visibility';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PACK_STICKERS = 12;
const MAX_STICKER_LENGTH = 700_000;
const cover = {
  orderBy: { position: 'asc' },
  take: 1,
  select: { sticker: { select: { mediaUrl: true } } },
} as const;
const packDetails = {
  owner: { select: { profile: { select: { username: true } } } },
  entries: {
    orderBy: { position: 'asc' },
    select: {
      sticker: { select: { id: true, mediaUrl: true, contentHash: true } },
    },
  },
} as const;

function canShareSticker(mediaUrl: string) {
  return (
    mediaUrl.length <= MAX_STICKER_LENGTH &&
    /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(
      mediaUrl,
    )
  );
}

@Injectable()
export class SticksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  private async viewer(token: string | null) {
    const session = token ? await this.auth.resolveSession(token) : null;
    return session && !session.user.isGuest ? session.user.id : null;
  }

  private async member(token: string | null) {
    const viewerId = await this.viewer(token);
    if (!viewerId)
      throw new UnauthorizedException('Entre para gerenciar figurinhas.');
    return viewerId;
  }

  private publicPacks(viewerId: string | null): Prisma.StickerPackWhereInput {
    return {
      isPublic: true,
      owner: visibleSparkProfile(viewerId),
      entries: { some: {} },
    };
  }

  async list(
    token: string | null,
    mine: boolean,
    query?: string,
    offset = 0,
    ownerId?: string,
  ) {
    if (
      ownerId !== undefined &&
      (typeof ownerId !== 'string' || !UUID.test(ownerId))
    ) {
      throw new BadRequestException('Perfil inválido.');
    }
    const ownPacks = mine && ownerId === undefined;
    const viewerId = ownPacks
      ? await this.member(token)
      : await this.viewer(token);
    const title = query?.trim().slice(0, 60);
    const packs = await this.prisma.stickerPack.findMany({
      where: {
        ...(ownPacks ? { ownerId: viewerId! } : this.publicPacks(viewerId)),
        ...(ownerId !== undefined ? { ownerId } : {}),
        ...(title ? { title: { contains: title, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: 13,
      select: {
        id: true,
        title: true,
        description: true,
        ownerId: true,
        isPublic: true,
        owner: packDetails.owner,
        entries: cover,
        _count: { select: { entries: true } },
      },
    });
    return {
      packs: packs
        .slice(0, 12)
        .map(({ entries, owner, _count, ownerId, ...pack }) => ({
          ...pack,
          isOwner: ownerId === viewerId,
          creator: owner.profile?.username,
          count: _count.entries,
          coverUrl: entries[0]?.sticker.mediaUrl,
        })),
      nextOffset: packs.length > 12 ? offset + 12 : null,
    };
  }

  private async findPack(
    id: string,
    viewerId: string | null,
    ownerId?: string,
  ) {
    if (
      !UUID.test(id) ||
      (ownerId !== undefined &&
        (typeof ownerId !== 'string' || !UUID.test(ownerId)))
    ) {
      throw new NotFoundException('Pacote não encontrado.');
    }
    const publicPacks = this.publicPacks(viewerId);
    const pack = await this.prisma.stickerPack.findFirst({
      where: {
        id,
        ...(ownerId !== undefined
          ? { ownerId, ...publicPacks }
          : viewerId
            ? { OR: [{ ownerId: viewerId }, publicPacks] }
            : publicPacks),
      },
      include: packDetails,
    });
    if (!pack) throw new NotFoundException('Pacote não encontrado.');
    return pack;
  }

  async detail(token: string | null, id: string, profileOwnerId?: string) {
    const viewerId = await this.viewer(token);
    const {
      entries,
      id: packId,
      title,
      description,
      isPublic,
      ownerId,
      owner,
    } = await this.findPack(id, viewerId, profileOwnerId);
    return {
      pack: {
        id: packId,
        title,
        description,
        isPublic,
        isOwner: ownerId === viewerId,
        creator: owner.profile?.username,
        stickers: entries.map(({ sticker }) => ({
          id: sticker.id,
          mediaUrl: sticker.mediaUrl,
        })),
      },
    };
  }

  async write(
    token: string | null,
    input: Record<string, unknown>,
    id?: string,
  ) {
    const ownerId = await this.member(token);
    if (
      id &&
      (!UUID.test(id) ||
        !(await this.prisma.stickerPack.findFirst({
          where: { id, ownerId },
          select: { id: true },
        })))
    ) {
      throw new NotFoundException('Pacote não encontrado.');
    }
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const description =
      typeof input.description === 'string' ? input.description.trim() : '';
    if (!title || title.length > 60 || description.length > 240)
      throw new BadRequestException('Confira o nome e a descrição do pacote.');
    if (!Array.isArray(input.stickerIds))
      throw new BadRequestException('Selecione as figurinhas do pacote.');
    const stickerIds: unknown[] = [...new Set<unknown>(input.stickerIds)];
    if (
      !stickerIds.length ||
      stickerIds.length > MAX_PACK_STICKERS ||
      !stickerIds.every(
        (value): value is string =>
          typeof value === 'string' && UUID.test(value),
      )
    ) {
      throw new BadRequestException(
        'Selecione de 1 a 12 figurinhas da sua coleção.',
      );
    }
    const stickers = await this.prisma.savedSticker.findMany({
      where: { userId: ownerId, id: { in: stickerIds } },
      select: { id: true, mediaUrl: true },
    });
    if (
      stickers.length !== stickerIds.length ||
      stickers.some(({ mediaUrl }) => !canShareSticker(mediaUrl))
    ) {
      throw new BadRequestException(
        'Use figurinhas PNG, JPEG, GIF ou WebP de até 512 KB da sua coleção.',
      );
    }
    const create = stickerIds.map((stickerId, position) => ({
      stickerId,
      position,
    }));
    const fields = { title, description, isPublic: input.isPublic === true };
    const pack = id
      ? await this.prisma.stickerPack.update({
          where: { id, ownerId },
          data: { ...fields, entries: { deleteMany: {}, create } },
          select: { id: true },
        })
      : await this.prisma.stickerPack.create({
          data: { ...fields, ownerId, entries: { create } },
          select: { id: true },
        });
    return { id: pack.id };
  }

  async save(token: string | null, id: string) {
    const userId = await this.member(token);
    const { entries } = await this.findPack(id, userId);
    const { count } = await this.prisma.savedSticker.createMany({
      data: entries.map(({ sticker }) => ({
        userId,
        mediaUrl: sticker.mediaUrl,
        contentHash: sticker.contentHash,
      })),
      skipDuplicates: true,
    });
    return { count };
  }

  async remove(token: string | null, id: string) {
    const ownerId = await this.member(token);
    const deleted =
      UUID.test(id) &&
      (await this.prisma.stickerPack.deleteMany({ where: { id, ownerId } }));
    if (!deleted || !deleted.count)
      throw new NotFoundException('Pacote não encontrado.');
    return { ok: true };
  }
}
