ALTER TABLE "SparkRoom" ADD COLUMN "expiresAt" TIMESTAMP(3),
ADD COLUMN "publicSequence" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "SparkRoom_expiresAt_idx" ON "SparkRoom"("expiresAt");
