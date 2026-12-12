"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SendSparkButton, useSparkDestinations } from "./juntos/SendSparkButton";
import { GuestCloudSignupModal } from "../components/GuestCloudSignupModal";

const CreateSparkModal = dynamic(
  () => import("../components/CreateSparkModal").then((m) => m.CreateSparkModal),
  { ssr: false },
);
import { MobileAppNav } from "../components/MobileAppChrome";
import { UserAvatar, useSessionUser } from "../components/session-user";
import { SequenceTabs } from "./sequence-tabs";
import { SparkComments } from "./spark-comments";
import { useSparkWatch } from "./use-spark-watch";
import {
  formatSparkHandle,
  type ListSparksResponse,
  type SparkItem,
} from "../lib/sparks";

function SparkBoltIcon({ s = 22 }: { s?: number }) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </svg>
  );
}

function VolumeIcon({ muted, s = 20 }: { muted: boolean; s?: number }) {
  return muted ? (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="m22 9-6 6" />
      <path d="m16 9 6 6" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function ShareArrowIcon({ s = 20 }: { s?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 2 11 13" />
      <path d="m22 2-7 20-4-9-9-4 20-7Z" />
    </svg>
  );
}

function TrashIcon({ s = 19 }: { s?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 7l1-3h4l1 3" />
      <path d="M6 7l1 14h10l1-14" />
    </svg>
  );
}

function PlayOverlayIcon({ s = 32 }: { s?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 5.14v14l11-7-11-7Z" />
    </svg>
  );
}

function SparkFeedCard({
  spark,
  isActive,
  trackWatch,
  globalMuted,
  isOwn,
  destinations,
  onToggleMute,
  onToggleHype,
  onShare,
  onCreate,
  onComments,
  saved,
  onSave,
  onDelete,
  sharedNotice,
  hypePending,
  deletePending,
}: {
  spark: SparkItem;
  isActive: boolean;
  trackWatch: boolean;
  globalMuted: boolean;
  isOwn: boolean;
  destinations: ReturnType<typeof useSparkDestinations>;
  onToggleMute: () => void;
  onToggleHype: (spark: SparkItem) => void;
  onShare: (spark: SparkItem) => void;
  onCreate: () => void;
  onComments: () => void;
  saved: boolean;
  onSave: () => void;
  onDelete: (spark: SparkItem) => void;
  sharedNotice: boolean;
  hypePending: boolean;
  deletePending: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const watch = useSparkWatch(spark.id, spark.media.durationMs, trackWatch, isActive);
  const [userPaused, setUserPaused] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = globalMuted;
    video.defaultMuted = globalMuted;
  }, [globalMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!isActive) {
      video.pause();
      setUserPaused(false);
      setIsBuffering(false);
      return;
    }

    if (userPaused) return;

    video.muted = globalMuted;
    if (video.readyState < 3) {
      setIsBuffering(true);
    }

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((error: unknown) => {
        const errorName =
          error instanceof DOMException
            ? error.name
            : error && typeof error === "object" && "name" in error
              ? String((error as { name?: unknown }).name)
              : "";

        if (errorName === "AbortError") return;

        if (errorName === "NotAllowedError" && !video.muted) {
          video.muted = true;
          const retry = video.play();
          if (retry && typeof retry.catch === "function") {
            retry.catch(() => {
              setIsBuffering(false);
            });
          }
          return;
        }
        setIsBuffering(false);
      });
    }
  }, [isActive, userPaused, globalMuted]);

  const handleVideoClick = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      setUserPaused(false);
      if (video.readyState < 3) {
        setIsBuffering(true);
      }
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setIsBuffering(false);
        });
      }
    } else {
      setUserPaused(true);
      setIsBuffering(false);
      video.pause();
    }
  };

  const authorHandle = formatSparkHandle(spark.author.username);
  const authorProfileHref = `/users/${encodeURIComponent(spark.author.id)}`;
  const isVerticalSpark =
    spark.media.height > spark.media.width &&
    spark.media.width / spark.media.height <= 0.65;

  const actionRail = (
    <div className="flex flex-col items-center gap-2 md:gap-4">
      <Link href="/sparks/sequencias" className="flex flex-col items-center text-xs md:hidden"><span aria-hidden="true" className="text-2xl">↑</span>Sequência</Link>
      <button type="button" onClick={onCreate} className="flex flex-col items-center text-xs md:hidden">
        <Image src="/cloud-plus-compact.png" alt="" width={26} height={26} className="object-contain" />
        Crie
      </button>
      <button
        type="button"
        disabled={hypePending}
        onClick={() => onToggleHype(spark)}
        aria-label={spark.isHypedByMe ? "Remover Hype" : "Hypar Spark"}
        aria-pressed={spark.isHypedByMe}
        className="group flex flex-col items-center gap-1"
      >
        <span
          className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition ${
            spark.isHypedByMe
              ? "border-orange-400/60 bg-orange-500/25 text-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.35)]"
              : "border-white/15 bg-black/45 text-white hover:border-orange-400/50 hover:text-orange-300"
          }`}
        >
          <span aria-hidden="true" className="text-2xl">{spark.isHypedByMe ? "♥" : "♡"}</span>
        </span>
        <span className="text-[12px] font-semibold tabular-nums text-white drop-shadow">
          {spark.hypesCount}
        </span>
      </button>

      <button type="button" aria-label="Comentários do Spark" onClick={onComments} className="flex flex-col items-center gap-1 text-xs">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.5-4A8.5 8.5 0 1 1 21 11.5Z" /></svg>{spark.commentsCount ?? 0}
      </button>
      <button
        type="button"
        onClick={() => onShare(spark)}
        aria-label="Compartilhar Spark"
        className="flex flex-col items-center gap-1"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:border-[#C084FC]/60 hover:text-[#E9D5FF]">
          <ShareArrowIcon s={19} />
        </span>
        <span className="text-[11px] font-medium text-white/90 drop-shadow">
          {sharedNotice ? "Copiado" : "Enviar"}
        </span>
      </button>

      <button type="button" aria-pressed={saved} onClick={onSave} className="flex flex-col items-center text-xs">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6"><path d="M6 3h12v18l-6-4-6 4z" /></svg>{saved ? "Salvo" : "Salvar"}
      </button>
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={globalMuted ? "Ativar som" : "Silenciar vídeo"}
        aria-pressed={!globalMuted}
        className="flex flex-col items-center gap-1"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:border-[#C084FC]/60 hover:text-[#E9D5FF]">
          <VolumeIcon muted={globalMuted} s={19} />
        </span>
        <span className="text-[11px] font-medium text-white/90 drop-shadow">
          {globalMuted ? "Mudo" : "Som"}
        </span>
      </button>

      {isOwn && (
        <button
          type="button"
          disabled={deletePending}
          onClick={() => onDelete(spark)}
          aria-label="Excluir Spark"
          className="flex flex-col items-center gap-1 disabled:opacity-40"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-red-400/25 bg-black/45 text-red-300 backdrop-blur-md transition hover:bg-red-500/25 hover:text-red-200">
            <TrashIcon s={18} />
          </span>
          <span className="text-[11px] font-medium text-red-200/90 drop-shadow">
            Excluir
          </span>
        </button>
      )}
    </div>
  );

  const authorMetaBlock = (
    <>
      <div className="flex items-center gap-2.5">
        <Link
          href={authorProfileHref}
          className="flex min-w-0 items-center gap-2.5 transition hover:opacity-90"
        >
          <UserAvatar
            user={{
              id: spark.author.id,
              username: spark.author.username,
              displayName: spark.author.displayName,
              avatarUrl: spark.author.avatarUrl,
            }}
            size={38}
            className="shrink-0 rounded-full ring-2 ring-white/20"
          />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold text-white drop-shadow">
              {spark.author.displayName}
            </p>
            <p className="truncate text-[12px] text-white/75 drop-shadow">
              {authorHandle}
            </p>
          </div>
        </Link>
      </div>

      {spark.caption && (
        <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed text-white/90 md:text-[14px]">
          {spark.caption}
        </p>
      )}
      {isOwn && <SendSparkButton sparkId={spark.id} {...destinations} />}
    </>
  );

  return (
    <article
      data-spark-id={spark.id}
      className="relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center md:px-6 md:py-5"
    >
      <div className="relative flex h-full w-full items-center justify-center md:w-auto md:max-w-full md:gap-5">
        {/* Desktop left panel: author & caption beside the 9:16 Spark */}
        <aside
          data-testid="spark-desktop-meta"
          className="hidden self-end pb-6 md:flex md:w-[200px] md:flex-col md:justify-end lg:w-[250px] xl:w-[280px]"
        >
          {authorMetaBlock}
        </aside>

        {/* 9:16 Video Container — fills mobile viewport above bottom nav; letterboxes non-9:16 videos in #1C1D22 */}
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1C1D22] md:aspect-[9/16] md:h-[min(calc(100dvh-5.5rem),820px)] md:w-auto md:max-w-[calc(100vw-28rem)] md:rounded-[24px] md:border md:border-white/[0.12] md:shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          <video
            ref={videoRef}
            src={spark.media.url}
            loop
            playsInline
            muted={globalMuted}
            preload="metadata"
            aria-label={spark.caption || `Spark de ${spark.author.displayName}`}
            onClick={handleVideoClick}
            onPlaying={() => setIsBuffering(false)}
            onCanPlay={() => setIsBuffering(false)}
            onTimeUpdate={(event) => {
              const video = event.currentTarget;
              watch.sample(video);
              if (!video.paused && video.readyState >= 3) {
                setIsBuffering(false);
              }
            }}
            onWaiting={() => { watch.flush(); setIsBuffering(true); }}
            onSeeking={watch.flush}
            onEnded={watch.flush}
            onStalled={(event) => {
              const video = event.currentTarget;
              if (isActive && !userPaused && !video.ended) {
                setIsBuffering(true);
              }
            }}
            onPause={() => { watch.flush(); setIsBuffering(false); }}
            onError={() => setIsBuffering(false)}
            className={`block h-full w-full cursor-pointer object-center ${
              isVerticalSpark
                ? "object-cover md:object-contain"
                : "object-contain"
            }`}
          />

          {/* Loading circle when buffering/stalled */}
          {isBuffering && (
            <div
              role="status"
              aria-live="polite"
              aria-label="Carregando vídeo"
              data-testid="spark-video-loading"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/25"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 shadow-lg backdrop-blur-[2px]">
                <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/25 border-t-white" />
              </span>
            </div>
          )}

          {/* Paused indicator when user explicitly pauses */}
          {userPaused && !isBuffering && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/20">
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white shadow-xl backdrop-blur-sm">
                <PlayOverlayIcon s={30} />
              </span>
            </div>
          )}

          {/* Mobile-only bottom gradient + author & caption overlay */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-5 pt-20 pr-20 md:hidden">
            <div className="pointer-events-auto">{authorMetaBlock}</div>
          </div>

          {/* Mobile action rail overlaid on bottom-right */}
          <div className="absolute bottom-5 right-3 z-30 md:hidden">
            {actionRail}
          </div>
        </div>

        {/* Desktop action rail positioned cleanly beside the right side of the 9:16 card */}
        <div className="hidden self-end pb-6 md:block">{actionRail}</div>
      </div>
    </article>
  );
}

function SparksFeedContent() {
  const { user } = useSessionUser();
  const destinations = useSparkDestinations(user?.isGuest ? undefined : user?.id);
  const searchParams = useSearchParams();
  const requestedSparkId = searchParams.get("spark")?.trim() || null;
  const showSaved = searchParams.get("saved") === "1";
  const mineParam = searchParams.get("mine") === "1" ? "&mine=1" : "";

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [commentSpark, setCommentSpark] = useState<string | null>(null);
  const savedKey = "clouds:saved-sparks:" + (user?.id ?? "guest");
  const savedSource = showSaved ? savedKey : null;
  const [savedIds, setSavedIds] = useState<string[]>([]);
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(savedKey) ?? "[]");
      setSavedIds(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
    }
    catch { setSavedIds([]); }
  }, [savedKey]);
  function toggleSaved(id: string) {
    const next = savedIds.includes(id) ? savedIds.filter(item => item !== id) : [...savedIds, id];
    try { localStorage.setItem(savedKey, JSON.stringify(next)); } catch { /* Keep the state for this visit. */ }
    setSavedIds(next);
    if (showSaved) setSparks(current => current.filter(spark => spark.id !== id));
  }
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSparkId, setActiveSparkId] = useState<string | null>(null);
  const [globalMuted, setGlobalMuted] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [sharedSparkId, setSharedSparkId] = useState<string | null>(null);
  const [hypePendingIds, setHypePendingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [deletePendingIds, setDeletePendingIds] = useState<Set<string>>(
    () => new Set(),
  );

  const loadInitialFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (savedSource) {
        const stored: unknown = JSON.parse(localStorage.getItem(savedSource) ?? "[]");
        const ids = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
        const items = await Promise.all(ids.map(async id => {
          const response = await fetch("/api/sparks/" + encodeURIComponent(id), { cache: "no-store" });
          if (response.status === 404) return null;
          if (!response.ok) throw new Error("Não foi possível carregar os Sparks salvos.");
          const payload = await response.json() as { spark: SparkItem };
          return payload.spark;
        }));
        const available = items.filter((spark): spark is SparkItem => Boolean(spark));
        setSparks(available.reverse());
        setNextCursor(null);
        setHasMore(false);
        setActiveSparkId(available[0]?.id ?? null);
        return;
      }
      const response = await fetch("/api/sparks?limit=10" + mineParam, {
        cache: "no-store",
        credentials: "include",
      });
      const payload = (await response
        .json()
        .catch(() => null)) as ListSparksResponse | null;

      if (!response.ok || !payload?.ok) {
        throw new Error(
          payload?.message ?? "Não foi possível carregar os Sparks.",
        );
      }

      let items = payload.sparks ?? [];

      if (requestedSparkId && !items.some((s) => s.id === requestedSparkId)) {
        const singleRes = await fetch(
          `/api/sparks/${encodeURIComponent(requestedSparkId)}`,
          { cache: "no-store", credentials: "include" },
        ).catch(() => null);
        if (singleRes?.ok) {
          const singlePayload = (await singleRes.json().catch(() => null)) as {
            ok?: boolean;
            spark?: SparkItem;
          } | null;
          if (singlePayload?.spark) {
            items = [singlePayload.spark, ...items];
          }
        }
      } else if (requestedSparkId) {
        const match = items.find((s) => s.id === requestedSparkId);
        if (match) {
          items = [match, ...items.filter((s) => s.id !== requestedSparkId)];
        }
      }

      setSparks(items);
      setNextCursor(payload.nextCursor ?? null);
      setHasMore(Boolean(payload.hasMore));
      setActiveSparkId(items[0]?.id ?? null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os Sparks.",
      );
    } finally {
      setLoading(false);
    }
  }, [mineParam, requestedSparkId, savedSource]);

  useEffect(() => {
    void loadInitialFeed();
  }, [loadInitialFeed]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const response = await fetch(
        `/api/sparks?cursor=${encodeURIComponent(nextCursor)}&limit=10${mineParam}`,
        {
          cache: "no-store",
          credentials: "include",
        },
      );
      const payload = (await response
        .json()
        .catch(() => null)) as ListSparksResponse | null;
      if (!response.ok || !payload?.ok) return;

      const incoming = payload.sparks ?? [];
      setSparks((current) => {
        const seen = new Set(current.map((item) => item.id));
        const unique = incoming.filter((item) => !seen.has(item.id));
        return [...current, ...unique];
      });
      setNextCursor(payload.nextCursor ?? null);
      setHasMore(Boolean(payload.hasMore));
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, mineParam, nextCursor]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || sparks.length === 0) return;

    if (typeof IntersectionObserver === "undefined") {
      setActiveSparkId((current) => current ?? sparks[0]?.id ?? null);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let bestId: string | null = null;
        let bestRatio = 0;

        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const id = (entry.target as HTMLElement).dataset.sparkId ?? null;
            if (id) {
              bestRatio = entry.intersectionRatio;
              bestId = id;
            }
          }
        }

        if (bestId && bestRatio >= 0.5) {
          setActiveSparkId(bestId);
        }
      },
      {
        root: scroller,
        threshold: [0.5, 0.75],
      },
    );

    const cards = scroller.querySelectorAll<HTMLElement>("[data-spark-id]");
    cards.forEach((card) => observer.observe(card));

    return () => observer.disconnect();
  }, [sparks]);

  useEffect(() => {
    if (!activeSparkId || !hasMore || loadingMore) return;
    const index = sparks.findIndex((item) => item.id === activeSparkId);
    if (index >= 0 && index >= sparks.length - 3) {
      void loadMore();
    }
  }, [activeSparkId, sparks, hasMore, loadingMore, loadMore]);

  const handleOpenCreate = () => {
    if (!user || user.isGuest) {
      setAuthPromptOpen(true);
      return;
    }
    setCreateOpen(true);
  };

  const handleSparkPublished = (created: SparkItem) => {
    setCreateOpen(false);
    setSparks((current) => [
      created,
      ...current.filter((item) => item.id !== created.id),
    ]);
    setActiveSparkId(created.id);
    scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleToggleHype = async (target: SparkItem) => {
    if (!user || user.isGuest) {
      setAuthPromptOpen(true);
      return;
    }
    if (hypePendingIds.has(target.id)) return;

    const previousHyped = target.isHypedByMe;
    const previousCount = target.hypesCount;
    const optimisticHyped = !previousHyped;
    const optimisticCount = Math.max(
      0,
      previousCount + (optimisticHyped ? 1 : -1),
    );

    setHypePendingIds((prev) => new Set(prev).add(target.id));
    setSparks((current) =>
      current.map((item) =>
        item.id === target.id
          ? {
              ...item,
              isHypedByMe: optimisticHyped,
              hypesCount: optimisticCount,
            }
          : item,
      ),
    );

    try {
      const response = await fetch(
        `/api/sparks/${encodeURIComponent(target.id)}/hype`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        hyped?: boolean;
        hypesCount?: number;
      } | null;

      if (!response.ok || !payload?.ok) {
        throw new Error("Falha ao atualizar hype");
      }

      setSparks((current) =>
        current.map((item) =>
          item.id === target.id
            ? {
                ...item,
                isHypedByMe: Boolean(payload.hyped),
                hypesCount:
                  typeof payload.hypesCount === "number"
                    ? payload.hypesCount
                    : optimisticCount,
              }
            : item,
        ),
      );
    } catch {
      setSparks((current) =>
        current.map((item) =>
          item.id === target.id
            ? {
                ...item,
                isHypedByMe: previousHyped,
                hypesCount: previousCount,
              }
            : item,
        ),
      );
    } finally {
      setHypePendingIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
  };

  const handleShare = async (target: SparkItem) => {
    const shareUrl = `${window.location.origin}/sparks?spark=${encodeURIComponent(target.id)}`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: `Spark de ${target.author.displayName}`,
          text: target.caption ?? "Veja este Spark no Clouds Community",
          url: shareUrl,
        });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setSharedSparkId(target.id);
        window.setTimeout(() => {
          setSharedSparkId((current) => (current === target.id ? null : current));
        }, 2000);
      }
    } catch {
      // User dismissed share sheet or clipboard unavailable
    }
  };

  const handleDelete = async (target: SparkItem) => {
    if (deletePendingIds.has(target.id)) return;
    if (
      !window.confirm(
        "Excluir este Spark? O vídeo será removido permanentemente.",
      )
    ) {
      return;
    }

    setDeletePendingIds((prev) => new Set(prev).add(target.id));
    try {
      const response = await fetch(
        `/api/sparks/${encodeURIComponent(target.id)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        window.alert(payload?.message ?? "Não foi possível excluir o Spark.");
        return;
      }

      setSparks((current) => {
        const remaining = current.filter((item) => item.id !== target.id);
        if (activeSparkId === target.id) {
          setActiveSparkId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    } finally {
      setDeletePendingIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
  };

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden text-white"
      style={{
        background: "#000",
      }}
    >
      <header className="pointer-events-none absolute inset-x-0 top-0 z-40 bg-gradient-to-b from-black/65 px-2 py-3.5">
        <SequenceTabs active="sparks" />
      </header>

      {/* Main vertical feed */}
      {loading ? (
        <main className="flex flex-1 items-center justify-center px-4 pb-20 md:pb-0">
          <div
            role="status"
            className="flex flex-col items-center gap-3 text-white/60"
          >
            <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/15 border-t-[#A855F7]" />
            <span className="text-[14px]">Carregando Sparks...</span>
          </div>
        </main>
      ) : error ? (
        <main className="flex flex-1 items-center justify-center px-4 pb-20 md:pb-0">
          <div className="w-full max-w-[420px] rounded-[24px] border border-white/10 bg-[#100828]/85 p-8 text-center">
            <p className="text-[15px] text-red-200">{error}</p>
            <button
              type="button"
              onClick={() => void loadInitialFeed()}
              className="mt-5 rounded-full bg-[#9333EA] px-6 py-2.5 text-[14px] font-semibold text-white transition hover:bg-[#A855F7]"
            >
              Tentar novamente
            </button>
          </div>
        </main>
      ) : sparks.length === 0 ? (
        <main className="flex flex-1 items-center justify-center px-4 pb-24 md:pb-0">
          <section className="flex w-full max-w-[460px] flex-col items-center rounded-[24px] border border-white/[0.08] bg-[#100828]/80 px-6 py-14 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#A855F7]/30 bg-[#A855F7]/15 text-[#C084FC]">
              <SparkBoltIcon s={32} />
            </div>
            <h2 className="text-[20px] font-bold text-white">
              {showSaved ? "Nenhum Spark salvo neste dispositivo" : "Nenhum Spark publicado ainda"}
            </h2>
            {!showSaved && <><p className="mt-2 max-w-[360px] text-[14px] leading-relaxed text-white/55">
              Compartilhe um vídeo MP4 de até 1 minuto para acender a
              comunidade.
            </p>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#9333EA] px-6 py-2.5 text-[14px] font-bold text-white transition hover:bg-[#A855F7]"
            >
              <SparkBoltIcon s={16} />
              Publicar primeiro Spark
            </button></>}
          </section>
        </main>
      ) : (
        <main
          ref={scrollerRef}
          className="sparks-feed-scroller h-[calc(100dvh-64px-env(safe-area-inset-bottom))] w-full snap-y snap-mandatory overflow-y-auto md:h-[100dvh]"
        >
          {sparks.map((spark) => (
            <SparkFeedCard
              destinations={destinations}
              key={spark.id}
              spark={spark}
              isActive={activeSparkId === spark.id && !commentSpark && !createOpen}
              trackWatch={Boolean(user && !user.isGuest)}
              globalMuted={globalMuted}
              isOwn={Boolean(
                user && !user.isGuest && user.id === spark.author.id,
              )}
              onToggleMute={() => setGlobalMuted((muted) => !muted)}
              onToggleHype={(item) => void handleToggleHype(item)}
              onShare={(item) => void handleShare(item)}
              onCreate={handleOpenCreate}
              onComments={() => setCommentSpark(spark.id)}
              saved={savedIds.includes(spark.id)}
              onSave={() => toggleSaved(spark.id)}
              onDelete={(item) => void handleDelete(item)}
              sharedNotice={sharedSparkId === spark.id}
              hypePending={hypePendingIds.has(spark.id)}
              deletePending={deletePendingIds.has(spark.id)}
            />
          ))}

          {loadingMore && (
            <div className="flex items-center justify-center py-6 text-white/60">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-[#A855F7]" />
            </div>
          )}
        </main>
      )}

      {commentSpark && <SparkComments key={commentSpark} id={commentSpark} canComment={Boolean(user && !user.isGuest)}
        close={() => setCommentSpark(null)} onComment={() => setSparks(current => current.map(item => item.id === commentSpark
          ? { ...item, commentsCount: (item.commentsCount ?? 0) + 1 } : item))} />}
      {createOpen && (
        <CreateSparkModal
          onClose={() => setCreateOpen(false)}
          onPublished={handleSparkPublished}
        />
      )}

      {authPromptOpen && (
        <GuestCloudSignupModal
          returnTo="/sparks"
          onClose={() => setAuthPromptOpen(false)}
        />
      )}

      <MobileAppNav active="sparks" minimal />
    </div>
  );
}

export default function SparksPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] items-center justify-center bg-black text-white/60">
          Carregando Sparks...
        </div>
      }
    >
      <SparksFeedContent />
    </Suspense>
  );
}
