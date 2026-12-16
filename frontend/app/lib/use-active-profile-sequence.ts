"use client";

import { useEffect, useState } from "react";

type ProfileSequence = { hostId: string; expiresAt: string; banned?: boolean };

export function useActiveProfileSequence(hostId?: string, viewerScope?: string) {
  const [sequence, setSequence] = useState<{ hostId: string; viewerScope?: string; expiresAt: number } | null>(null);

  useEffect(() => {
    if (!hostId) return;
    let request: AbortController | undefined;
    let expirationTimer: number | undefined;

    const refresh = async () => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch("/api/spark-rooms/sequences/" + encodeURIComponent(hostId), {
          cache: "no-store",
          signal: controller.signal,
        });
        const items: unknown = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;

        window.clearTimeout(expirationTimer);
        const now = Date.now();
        const expiresAt = Array.isArray(items) ? (items as ProfileSequence[]).reduce((latest, item) => {
          const expiry = Date.parse(item.expiresAt);
          return item.hostId === hostId && !item.banned && expiry > now ? Math.max(latest, expiry) : latest;
        }, 0) : 0;

        const current = expiresAt ? { hostId, viewerScope, expiresAt } : null;
        setSequence(current);
        if (current) {
          const expire = () => {
            const remaining = expiresAt - Date.now();
            if (remaining <= 0) setSequence((value) => value === current ? null : value);
            else expirationTimer = window.setTimeout(expire, Math.min(remaining, 2_147_483_647));
          };
          expire();
        }
      } catch {
        if (!controller.signal.aborted) {
          window.clearTimeout(expirationTimer);
          setSequence(null);
        }
      }
    };

    void refresh();
    const refreshTimer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("clouds:profile-sequences-changed", refresh);
    return () => {
      request?.abort();
      window.clearTimeout(expirationTimer);
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("clouds:profile-sequences-changed", refresh);
    };
  }, [hostId, viewerScope]);

  return Boolean(sequence && sequence.hostId === hostId && sequence.viewerScope === viewerScope && sequence.expiresAt > Date.now());
}
