-- CreateEnum
CREATE TYPE "CloudMediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "CloudMediaStatus" AS ENUM ('PENDING', 'READY', 'DELETED');

-- CreateTable
CREATE TABLE "CloudMedia" (
    "id" UUID NOT NULL,
    "cloudId" UUID,
    "ownerId" UUID NOT NULL,
    "kind" "CloudMediaKind" NOT NULL,
    "status" "CloudMediaStatus" NOT NULL DEFAULT 'PENDING',
    "storageKey" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "CloudMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CloudMedia_cloudId_key" ON "CloudMedia"("cloudId");

-- CreateIndex
CREATE UNIQUE INDEX "CloudMedia_storageKey_key" ON "CloudMedia"("storageKey");

-- CreateIndex
CREATE INDEX "CloudMedia_ownerId_createdAt_idx" ON "CloudMedia"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "CloudMedia_status_createdAt_idx" ON "CloudMedia"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "CloudMedia" ADD CONSTRAINT "CloudMedia_cloudId_fkey" FOREIGN KEY ("cloudId") REFERENCES "Cloud"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CloudMedia" ADD CONSTRAINT "CloudMedia_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
