ALTER TABLE "Cloud" ALTER COLUMN "title" TYPE TEXT;

ALTER TABLE "Conversation"
  ADD COLUMN "participantOneArchivedAt" TIMESTAMP(3),
  ADD COLUMN "participantTwoArchivedAt" TIMESTAMP(3),
  ADD COLUMN "participantOneClearedAt" TIMESTAMP(3),
  ADD COLUMN "participantTwoClearedAt" TIMESTAMP(3);
