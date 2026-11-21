"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSessionUser } from "../components/session-user";
import { ReadFeed, type ReadCloud } from "../components/ReadFeed";
import { SearchModal } from "../components/SearchModal";
import {
  MobileAppNav,
  MobileFeedHeader,
  useMobileFeedTabSwipe,
} from "../components/MobileAppChrome";
import { CloudScopeTabs, type CloudScope } from "../components/CloudScopeTabs";
import { cacheFeed, getCachedFeed } from "../lib/feed-cache";
import { GuestCloudSignupModal } from "../components/GuestCloudSignupModal";
import {
  DesktopFeedComposer,
  DesktopFeedHeader,
} from "../components/HomeSidePanels";

type ReadFeedPage = { clouds: ReadCloud[]; nextOffset: number | null };

function getCachedReadPage(key: string): ReadFeedPage | null {
  const cached = getCachedFeed<unknown>(key);
  if (!cached || typeof cached !== "object" || Array.isArray(cached))
    return null;
  const page = cached as Partial<ReadFeedPage>;
  return Array.isArray(page.clouds) &&
    (typeof page.nextOffset === "number" || page.nextOffset === null)
    ? { clouds: page.clouds, nextOffset: page.nextOffset }
    : null;
}

export default function ReadPage() {
  return (
    <Suspense fallback={null}>
      <ReadPageContent />
    </Suspense>
  );
}

function ReadPageContent() {
  const searchParams = useSearchParams();
  const mobileFeedTabSwipe = useMobileFeedTabSwipe();
  const { user } = useSessionUser();
  const initialScope =
    searchParams.get("scope") === "following" ? "following" : "for-you";
  const cacheKey = user?.id ? `read:${user.id}:${initialScope}` : "";
  const [clouds, setClouds] = useState<ReadCloud[]>(
    () => getCachedReadPage(cacheKey)?.clouds ?? [],
  );
  const [nextOffset, setNextOffset] = useState<number | null>(
    () => getCachedReadPage(cacheKey)?.nextOffset ?? 0,
  );
  const [loading, setLoading] = useState(
    () => getCachedReadPage(cacheKey) === null,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [cloudScope, setCloudScope] = useState<CloudScope>(initialScope);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const changeScope = (scope: CloudScope) => {
    if (scope === "following" && (!user || user.isGuest)) {
      setAuthPromptOpen(true);
      return;
    }
    setCloudScope(scope);
  };

  const deleteCloud = async (cloudId: string) => {
    const response = await fetch(`/api/clouds/${encodeURIComponent(cloudId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    const payload = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;
    if (!response.ok)
      throw new Error(payload?.message ?? "Não foi possível excluir a cloud.");
    const next = clouds.filter((cloud) => cloud.id !== cloudId);
    const adjustedOffset =
      nextOffset === null || next.length === clouds.length
        ? nextOffset
        : Math.max(0, nextOffset - 1);
    setClouds(next);
    setNextOffset(adjustedOffset);
    cacheFeed(user?.id ? `read:${user.id}:${cloudScope}` : "", {
      clouds: next,
      nextOffset: adjustedOffset,
    });
  };

  const loadMore = useCallback(async () => {
    if (loadingMore || loadMoreError || nextOffset === null) return;
    const currentCacheKey = user?.id ? `read:${user.id}:${cloudScope}` : "";
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ offset: String(nextOffset) });
      if (cloudScope === "following") params.set("scope", "following");
      const response = await fetch(`/api/clouds/read?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response
        .json()
        .catch(() => null)) as ReadFeedPage | null;
      if (
        !response.ok ||
        !Array.isArray(payload?.clouds) ||
        (typeof payload.nextOffset !== "number" && payload.nextOffset !== null)
      )
        throw new Error("Não foi possível carregar mais clouds encerradas.");
      setClouds((current) => {
        const existing = new Set(current.map((cloud) => cloud.id));
        const next = [
          ...current,
          ...payload.clouds.filter((cloud) => !existing.has(cloud.id)),
        ];
        cacheFeed(currentCacheKey, {
          clouds: next,
          nextOffset: payload.nextOffset,
        });
        return next;
      });
      setNextOffset(payload.nextOffset);
    } catch {
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  }, [cloudScope, loadingMore, loadMoreError, nextOffset, user?.id]);

  useEffect(() => {
    let cancelled = false;

    const loadRead = async () => {
      const currentCacheKey = user?.id ? `read:${user.id}:${cloudScope}` : "";
      const cached = getCachedReadPage(currentCacheKey);
      if (cached && attempt === 0) {
        setClouds(cached.clouds);
        setNextOffset(cached.nextOffset);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      setLoadMoreError(false);

      try {
        const endpoint =
          cloudScope === "following"
            ? "/api/clouds/read?scope=following"
            : "/api/clouds/read";
        const response = await fetch(endpoint, { cache: "no-store" });
        const payload = (await response
          .json()
          .catch(() => null)) as ReadFeedPage | null;
        if (
          !response.ok ||
          !Array.isArray(payload?.clouds) ||
          (typeof payload.nextOffset !== "number" &&
            payload.nextOffset !== null)
        )
          throw new Error("Não foi possível carregar as clouds encerradas.");

        if (!cancelled) {
          cacheFeed(currentCacheKey, payload);
          setClouds(payload.clouds);
          setNextOffset(payload.nextOffset);
        }
      } catch {
        if (!cancelled) {
          setError("Não foi possível carregar as clouds encerradas.");
          setClouds([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadRead();

    return () => {
      cancelled = true;
    };
  }, [attempt, cloudScope, user?.id]);

  return (
    <div
      className="read-page-shell flex h-[100dvh] min-h-screen flex-col overflow-hidden text-white"
      {...mobileFeedTabSwipe}
    >
      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
      <div className="read-desktop-header">
        <DesktopFeedHeader
          active="read"
          scope={cloudScope}
          onScopeChange={changeScope}
          onSearch={() => setSearchOpen(true)}
        />
        <DesktopFeedComposer />
      </div>
      <MobileFeedHeader
        active="following"
        onSearch={() => setSearchOpen(true)}
      />

      <div className="md:hidden">
        <CloudScopeTabs value={cloudScope} onChange={changeScope} />
      </div>

      <main className="cloud-feed-main read-main relative flex items-center justify-center px-0 pt-0 md:items-start md:gap-4 md:px-4">
        {error ? (
          <div role="alert" className="p-6 text-center">
            <p>{error}</p>
            <button
              onClick={() => setAttempt((value) => value + 1)}
              className="mt-4 text-[#C084FC]"
            >
              Tentar novamente
            </button>
          </div>
        ) : loading ? (
          <div className="flex w-full max-w-[1100px] items-center justify-center rounded-[28px] border border-white/[0.06] bg-[#120a2e] p-6 text-center text-[13px] text-white/45">
            Carregando clouds encerradas...
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-1 items-center justify-center md:block">
            <ReadFeed
              key={cloudScope}
              clouds={clouds}
              initialCloudId={searchParams.get("cloud")}
              scope={cloudScope}
              currentUserId={user?.id}
              onDelete={deleteCloud}
              hasMore={nextOffset !== null && !loadMoreError}
              onReachEnd={loadMore}
              isLoadingMore={loadingMore}
              onEdited={(updated) => {
                const next = clouds.map((cloud) =>
                  cloud.id === updated.id
                    ? {
                        ...cloud,
                        title: updated.title,
                        duration: updated.duration,
                        description: updated.description,
                        editCount: updated.editCount,
                      }
                    : cloud,
                );
                setClouds(next);
                cacheFeed(user?.id ? `read:${user.id}:${cloudScope}` : "", {
                  clouds: next,
                  nextOffset,
                });
              }}
            />
            {loadMoreError && (
              <button
                type="button"
                onClick={() => setLoadMoreError(false)}
                className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#2B174F] px-4 py-2 text-sm text-white"
                role="alert"
              >
                Falha ao carregar mais Clouds. Tentar novamente
              </button>
            )}
          </div>
        )}
      </main>

      <MobileAppNav active="home" />
      {authPromptOpen && (
        <GuestCloudSignupModal
          returnTo="/read?scope=following"
          onClose={() => setAuthPromptOpen(false)}
        />
      )}
    </div>
  );
}
