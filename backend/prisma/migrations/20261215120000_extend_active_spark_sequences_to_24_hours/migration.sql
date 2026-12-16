-- Extend existing live sequences without reopening expired sequences or modifying rooms.
UPDATE "SparkRoom"
SET "expiresAt" = "opensAt" + INTERVAL '24 hours'
WHERE "expiresAt" > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
  AND "expiresAt" < "opensAt" + INTERVAL '24 hours';
