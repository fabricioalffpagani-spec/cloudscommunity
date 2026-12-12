CREATE TABLE "SparkWatchProgress" (
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sparkId" UUID NOT NULL REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "watchedMs" INTEGER NOT NULL CHECK ("watchedMs" > 0),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("userId", "sparkId")
);
CREATE INDEX "SparkWatchProgress_userId_updatedAt_idx" ON "SparkWatchProgress"("userId", "updatedAt");
