import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

export async function lockRoom(tx: Prisma.TransactionClient, roomId: string) {
  await tx.$queryRaw`SELECT id FROM "SparkRoom" WHERE id = ${roomId}::uuid FOR UPDATE`;
  const room = await tx.sparkRoom.findUnique({ where: { id: roomId } });
  if (!room) throw new NotFoundException('Sala não encontrada.');
  if (room.expiresAt && room.expiresAt.getTime() <= Date.now()) {
    throw new NotFoundException('Esta sequência encerrou.');
  }
  return room;
}

export async function requireMember(
  tx: Prisma.TransactionClient,
  roomId: string,
  userId: string,
) {
  const member = await tx.sparkRoomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
  });
  if (!member || member.banned)
    throw new ForbiddenException('Você precisa participar desta sala.');
  return member;
}

export async function reserveSparkSlot(
  tx: Prisma.TransactionClient,
  roomId: string,
  userId: string,
  existingSparkId?: string,
) {
  const room = await lockRoom(tx, roomId);
  const member = await requireMember(tx, roomId, userId);
  if (member.spectator)
    throw new ForbiddenException(
      'Somente colaboradores podem enviar Sparks para a sala.',
    );
  if (room.expiresAt && !room.publicSequence && room.hostId !== userId)
    throw new ForbiddenException(
      'Somente o criador pode adicionar Sparks a esta sequência.',
    );
  if (!room.expiresAt && room.opensAt.getTime() <= Date.now())
    throw new BadRequestException('O prazo para escolher Sparks terminou.');
  if (
    existingSparkId &&
    (await tx.sparkRoomEntry.findUnique({
      where: { roomId_sparkId: { roomId, sparkId: existingSparkId } },
      select: { position: true },
    }))
  )
    return;
  const count = await tx.sparkRoomEntry.count({
    where: { roomId, spark: { authorId: userId, deletedAt: null } },
  });
  if (count >= room.perMember)
    throw new BadRequestException(
      'Você atingiu o limite de Sparks desta sala.',
    );
}
