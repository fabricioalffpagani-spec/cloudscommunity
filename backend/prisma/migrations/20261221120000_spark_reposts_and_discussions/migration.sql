ALTER TABLE "Cloud" ADD COLUMN "sourceSparkId" UUID;
CREATE UNIQUE INDEX "Cloud_sourceSparkId_key" ON "Cloud"("sourceSparkId");
ALTER TABLE "Cloud" ADD CONSTRAINT "Cloud_sourceSparkId_fkey" FOREIGN KEY ("sourceSparkId") REFERENCES "Spark"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SparkRepost" (
  "sparkId" UUID NOT NULL REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("sparkId", "userId")
);

CREATE TABLE "SparkDiscussionVote" (
  "sparkId" UUID NOT NULL REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("sparkId", "userId")
);

CREATE INDEX "SparkRepost_userId_createdAt_idx" ON "SparkRepost"("userId", "createdAt");
CREATE INDEX "SparkDiscussionVote_userId_idx" ON "SparkDiscussionVote"("userId");
