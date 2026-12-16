export function savedCloudKey(userId: string) {
  return "clouds:saved-clouds:" + userId;
}

export function readSavedIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
