CREATE TABLE "StickerPack" (
  "id" UUID NOT NULL PRIMARY KEY,
  "ownerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" VARCHAR(60) NOT NULL,
  "description" VARCHAR(240) NOT NULL DEFAULT '',
  "isPublic" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "StickerPack_isPublic_updatedAt_idx" ON "StickerPack"("isPublic", "updatedAt");
CREATE INDEX "StickerPack_ownerId_updatedAt_idx" ON "StickerPack"("ownerId", "updatedAt");

CREATE TABLE "StickerPackEntry" (
  "packId" UUID NOT NULL REFERENCES "StickerPack"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "stickerId" UUID NOT NULL REFERENCES "SavedSticker"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "position" INTEGER NOT NULL,
  PRIMARY KEY ("packId", "stickerId")
);
CREATE INDEX "StickerPackEntry_stickerId_idx" ON "StickerPackEntry"("stickerId");
