ALTER TABLE "SparkComment" ADD COLUMN "replyToId" UUID;
ALTER TABLE "SparkComment" ADD CONSTRAINT "SparkComment_replyToId_fkey"
  FOREIGN KEY ("replyToId") REFERENCES "SparkComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SparkComment_replyToId_idx" ON "SparkComment"("replyToId");

CREATE TABLE "SparkCommentLike" (
  "commentId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  CONSTRAINT "SparkCommentLike_pkey" PRIMARY KEY ("commentId", "userId"),
  CONSTRAINT "SparkCommentLike_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "SparkComment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SparkCommentLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SparkCommentLike_userId_idx" ON "SparkCommentLike"("userId");

CREATE TABLE "SparkCommentReport" (
  "commentId" UUID NOT NULL,
  "reporterId" UUID NOT NULL,
  "reason" VARCHAR(40) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notificationSentAt" TIMESTAMP(3),
  CONSTRAINT "SparkCommentReport_pkey" PRIMARY KEY ("commentId", "reporterId"),
  CONSTRAINT "SparkCommentReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "SparkComment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SparkCommentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SparkCommentReport_reporterId_idx" ON "SparkCommentReport"("reporterId");
