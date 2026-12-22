"use client";

import { useSyncExternalStore } from "react";

const desktopQuery = "(min-width: 768px)";

function subscribe(listener: () => void) {
  const media = window.matchMedia?.(desktopQuery);
  media?.addEventListener?.("change", listener);
  return () => media?.removeEventListener?.("change", listener);
}

const snapshot = () => window.matchMedia?.(desktopQuery).matches ?? false;
const serverSnapshot = () => undefined;

export function useDesktopViewport() {
  return useSyncExternalStore<boolean | undefined>(subscribe, snapshot, serverSnapshot);
}
