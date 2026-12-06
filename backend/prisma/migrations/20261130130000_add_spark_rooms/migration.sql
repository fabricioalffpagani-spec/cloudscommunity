-- AlterEnum
ALTER TYPE "NotificationEntityType" ADD VALUE 'spark_room';

-- AlterTable
ALTER TABLE "Spark" ADD COLUMN     "roomOnly" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SparkRoom" (
    "id" UUID NOT NULL,
    "hostId" UUID NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "capacity" INTEGER,
    "perMember" INTEGER NOT NULL,

    CONSTRAINT "SparkRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SparkRoomMember" (
    "roomId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "banned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SparkRoomMember_pkey" PRIMARY KEY ("roomId","userId")
);

-- CreateTable
CREATE TABLE "SparkRoomEntry" (
    "position" SERIAL NOT NULL,
    "roomId" UUID NOT NULL,
    "sparkId" UUID NOT NULL,

    CONSTRAINT "SparkRoomEntry_pkey" PRIMARY KEY ("position")
);

-- CreateTable
CREATE TABLE "SparkRoomMessage" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SparkRoomMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SparkRoom_notifiedAt_opensAt_idx" ON "SparkRoom"("notifiedAt", "opensAt");

-- CreateIndex
CREATE UNIQUE INDEX "SparkRoomEntry_roomId_sparkId_key" ON "SparkRoomEntry"("roomId", "sparkId");

-- CreateIndex
CREATE INDEX "SparkRoomMessage_roomId_createdAt_idx" ON "SparkRoomMessage"("roomId", "createdAt");

-- AddForeignKey
ALTER TABLE "SparkRoom" ADD CONSTRAINT "SparkRoom_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomMember" ADD CONSTRAINT "SparkRoomMember_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "SparkRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomMember" ADD CONSTRAINT "SparkRoomMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomEntry" ADD CONSTRAINT "SparkRoomEntry_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "SparkRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomEntry" ADD CONSTRAINT "SparkRoomEntry_sparkId_fkey" FOREIGN KEY ("sparkId") REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomMessage" ADD CONSTRAINT "SparkRoomMessage_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "SparkRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkRoomMessage" ADD CONSTRAINT "SparkRoomMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
