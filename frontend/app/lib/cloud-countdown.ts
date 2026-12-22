const DURATIONS: Record<string, number> = { "10min": 600, "30min": 1800, "2h": 7200, "5h": 18000, "24h": 86400, "48h": 172800 };

export type CloudTiming = { duration: string; createdAt: Date; startedAt?: string | null; scheduledAt?: string | null };

export function cloudDurationSeconds(duration: string) {
  return DURATIONS[duration] ?? 300;
}

function cloudStart(cloud: CloudTiming) {
  return new Date(cloud.startedAt || cloud.scheduledAt || cloud.createdAt).getTime();
}

export function cloudEndsAt(cloud: CloudTiming) {
  return cloudStart(cloud) + cloudDurationSeconds(cloud.duration) * 1000;
}

export function cloudRemainingSeconds(cloud: CloudTiming, now = Date.now()): number {
  const duration = cloudDurationSeconds(cloud.duration);
  const start = cloudStart(cloud);
  return Math.max(duration - Math.max(0, Math.floor((now - start) / 1000)), 0);
}
