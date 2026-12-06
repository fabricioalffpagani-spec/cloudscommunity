CREATE TABLE "SparkRoomReaction" (
    "id" UUID NOT NULL PRIMARY KEY,
    "roomId" UUID NOT NULL REFERENCES "SparkRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "emoji" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "SparkRoomReaction_roomId_createdAt_idx" ON "SparkRoomReaction"("roomId", "createdAt");
CREATE INDEX "SparkRoomReaction_createdAt_idx" ON "SparkRoomReaction"("createdAt");
