"use client";

const listeners = new Set<() => void>();
let interval: number | undefined;

export const cloudFeedTime = () => Math.floor(Date.now() / 1000) * 1000;
export const serverCloudFeedTime = () => 0;

export function subscribeToCloudFeedClock(listener: () => void) {
  listeners.add(listener);
  if (interval === undefined) {
    interval = window.setInterval(() => {
      listeners.forEach((notify) => notify());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.clearInterval(interval);
      interval = undefined;
    }
  };
}
