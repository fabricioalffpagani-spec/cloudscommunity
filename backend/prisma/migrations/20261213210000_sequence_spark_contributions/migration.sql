ALTER TABLE "SparkRoomEntry"
  ADD COLUMN "contributorId" UUID,
  ADD COLUMN "availableUntil" TIMESTAMP(3);

UPDATE "SparkRoomEntry" AS entry
SET "contributorId" = spark."authorId"
FROM "Spark" AS spark
WHERE entry."sparkId" = spark.id;

ALTER TABLE "SparkRoomEntry" ALTER COLUMN "contributorId" SET NOT NULL;
ALTER TABLE "SparkRoomEntry"
  ADD CONSTRAINT "SparkRoomEntry_contributorId_fkey"
  FOREIGN KEY ("contributorId") REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "SparkRoomEntry_contributorId_idx" ON "SparkRoomEntry"("contributorId");
