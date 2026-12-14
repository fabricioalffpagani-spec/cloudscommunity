ALTER TABLE "Spark" ADD COLUMN "sharesCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "SparkReport" (
  "sparkId" UUID NOT NULL REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "reporterId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "reason" VARCHAR(40) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notificationSentAt" TIMESTAMP(3),
  PRIMARY KEY ("sparkId", "reporterId")
);

CREATE INDEX "SparkReport_reporterId_idx" ON "SparkReport"("reporterId");
