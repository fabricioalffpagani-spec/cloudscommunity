"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

type FeedPositionOptions = {
  cloudIds: string[];
  feedRef: RefObject<HTMLDivElement | null>;
  initialCloudId?: string | null;
  scope?: string;
  order?: string;
  onActiveIndex?: (index: number) => void;
  navigationTargetRef?: RefObject<string | null>;
  useWindowScroll?: boolean | "desktop";
};

type StoredFeedPosition = {
  cloudId: string;
  scrollOffset: number;
};

function positionStorageKey(scope?: string, order?: string) {
  return `clouds:feed-position:${window.location.pathname}:${scope ?? "default"}:${order ?? "default"}`;
}

function readStoredPosition(scope?: string, order?: string) {
  try {
    const raw = window.sessionStorage.getItem(positionStorageKey(scope, order));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredFeedPosition>;
    return typeof value.cloudId === "string" &&
      typeof value.scrollOffset === "number"
      ? (value as StoredFeedPosition)
      : null;
  } catch {
    return null;
  }
}

function storePosition(
  cloudId: string,
  scrollOffset: number,
  scope?: string,
  order?: string,
) {
  try {
    window.sessionStorage.setItem(
      positionStorageKey(scope, order),
      JSON.stringify({ cloudId, scrollOffset } satisfies StoredFeedPosition),
    );
  } catch {
    // The feed remains usable when session storage is unavailable.
  }
}

function pageTopInFeed(feed: HTMLElement, page: HTMLElement): number {
  return (
    feed.scrollTop +
    page.getBoundingClientRect().top -
    feed.getBoundingClientRect().top
  );
}

export function nearestCloudIndex(
  feed: HTMLElement,
  pages: HTMLElement[],
): number {
  const feedTop = feed.getBoundingClientRect().top;
  let best = 0;
  let smallestDistance = Number.POSITIVE_INFINITY;
  pages.forEach((page, index) => {
    const distance = Math.abs(page.getBoundingClientRect().top - feedTop);
    if (distance < smallestDistance) {
      smallestDistance = distance;
      best = index;
    }
  });
  return best;
}

export function useFeedPosition({
  cloudIds,
  feedRef,
  initialCloudId,
  scope,
  order,
  onActiveIndex,
  navigationTargetRef,
  useWindowScroll = false,
}: FeedPositionOptions) {
  const initialId = useRef(initialCloudId);
  const restored = useRef(false);
  const lastActiveId = useRef<string | null>(null);
  const lastSignature = useRef("");
  const signature = cloudIds.join("\u0000");
  const scrollOnWindow = () =>
    useWindowScroll === "desktop"
      ? (window.matchMedia?.("(min-width: 768px)").matches ?? false)
      : useWindowScroll;

  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (
      !feed ||
      navigationTargetRef?.current ||
      !cloudIds.length ||
      (restored.current && lastSignature.current === signature)
    )
      return;
    const pages = Array.from(
      feed.querySelectorAll<HTMLElement>("[data-cloud-page]"),
    );
    if (pages.length !== cloudIds.length) return;
    const stored = readStoredPosition(scope, order);
    const requestedId = initialId.current ?? stored?.cloudId ?? null;
    const previousIndex = cloudIds.indexOf(lastActiveId.current ?? "");
    const index = restored.current
      ? previousIndex >= 0
        ? previousIndex
        : nearestCloudIndex(feed, pages)
      : Math.max(0, cloudIds.indexOf(requestedId ?? ""));
    const previousBehavior = feed.style.scrollBehavior;
    if (scrollOnWindow()) {
      if (initialId.current || restored.current) {
        window.scrollTo({
          top: window.scrollY + pages[index].getBoundingClientRect().top - 12,
          behavior: "auto",
        });
      } else if (stored) {
        window.scrollTo({ top: stored.scrollOffset, behavior: "auto" });
      }
    } else {
      feed.style.scrollBehavior = "auto";
      feed.scrollTop =
        !initialId.current && stored
          ? stored.scrollOffset
          : pageTopInFeed(feed, pages[index]);
      feed.style.scrollBehavior = previousBehavior;
    }
    restored.current = true;
    lastSignature.current = signature;
    lastActiveId.current = cloudIds[index];
    onActiveIndex?.(index);
  }, [
    cloudIds,
    feedRef,
    navigationTargetRef,
    onActiveIndex,
    order,
    scope,
    signature,
    useWindowScroll,
  ]);

  const syncPosition = useCallback(() => {
    const feed = feedRef.current;
    if (!feed || !restored.current || navigationTargetRef?.current) return;
    const pages = Array.from(
      feed.querySelectorAll<HTMLElement>("[data-cloud-page]"),
    );
    if (!pages.length) return;
    const index = scrollOnWindow()
      ? pages.reduce(
          (best, page, position) =>
            Math.abs(page.getBoundingClientRect().top - 12) <
            Math.abs(pages[best].getBoundingClientRect().top - 12)
              ? position
              : best,
          0,
        )
      : nearestCloudIndex(feed, pages);
    const id = cloudIds[index];
    if (!id) return;
    storePosition(
      id,
      scrollOnWindow() ? window.scrollY : feed.scrollTop,
      scope,
      order,
    );
    if (id !== lastActiveId.current) {
      lastActiveId.current = id;
      onActiveIndex?.(index);
    }
  }, [
    cloudIds,
    feedRef,
    navigationTargetRef,
    onActiveIndex,
    order,
    scope,
    useWindowScroll,
  ]);

  return syncPosition;
}
