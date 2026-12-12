"use client";

import { useCallback, useEffect, useRef } from "react";

type Sample = { seconds: number; at: number };

export function watchedDelta(previous: Sample, next: Sample, playbackRate: number) {
  const elapsed = next.at - previous.at;
  const advanced = (next.seconds - previous.seconds) * 1000;
  if (elapsed <= 0 || advanced <= 0 || playbackRate <= 0) return 0;
  // Ignore seek jumps and bound the credited media time by elapsed playback.
  if (advanced > elapsed * playbackRate + 300) return 0;
  return Math.min(advanced, elapsed * playbackRate);
}

export function useSparkWatch(id: string, durationMs: number, enabled: boolean, active: boolean) {
  const last = useRef<Sample | null>(null);
  const total = useRef(0);
  const submitted = useRef(0);
  const flush = useCallback(() => {
    last.current = null;
    const watchedMs = Math.floor(Math.min(durationMs, total.current));
    if (!enabled || watchedMs < 500 || watchedMs <= submitted.current) return;
    submitted.current = watchedMs;
    void fetch("/api/sparks/" + encodeURIComponent(id) + "/watch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ watchedMs }),
    }).then(response => {
      if (!response.ok) throw new Error();
    }).catch(() => {
      if (submitted.current === watchedMs) submitted.current = 0;
    });
  }, [durationMs, enabled, id]);
  useEffect(() => {
    if (!enabled || !active) return;
    const onVisibility = () => {
      if (document.hidden) flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [active, enabled, flush]);
  function sample(video: HTMLVideoElement) {
    if (!enabled || !active || document.hidden || video.paused || video.seeking || video.readyState < 2) {
      last.current = null;
      return;
    }
    const next = { seconds: video.currentTime, at: performance.now() };
    if (last.current) {
      total.current = Math.min(durationMs, total.current + watchedDelta(last.current, next, video.playbackRate));
    }
    last.current = next;
    if (total.current - submitted.current >= 5000 || total.current >= durationMs) flush();
  }
  return { sample, flush };
}
