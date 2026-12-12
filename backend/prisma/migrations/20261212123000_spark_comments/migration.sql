CREATE TABLE "SparkComment" (
  "id" UUID NOT NULL PRIMARY KEY,
  "sparkId" UUID NOT NULL REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "authorId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "body" VARCHAR(1000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SparkComment_sparkId_createdAt_idx" ON "SparkComment"("sparkId", "createdAt");
CREATE INDEX "SparkComment_authorId_idx" ON "SparkComment"("authorId");
