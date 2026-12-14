export type SavedSequenceSpark = {
  sequenceId: string;
  sparkId: string;
  title: string;
  expiresAt: string;
};

export function savedSparkKey(userId?: string) {
  return "clouds:saved-sparks:" + (userId ?? "guest");
}

export function sequenceSaveKey(userId?: string) {
  return "clouds:saved-sequence-sparks:" + (userId ?? "guest");
}

export function readSavedIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function readSequenceSaves(key: string): SavedSequenceSpark[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is SavedSequenceSpark =>
      typeof item?.sparkId === "string" &&
      typeof item.sequenceId === "string" &&
      typeof item.title === "string" &&
      Date.parse(item.expiresAt) > Date.now(),
    );
  } catch {
    return [];
  }
}
