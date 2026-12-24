"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SendSparkButton, useSparkDestinations, type Destination } from "./juntos/SendSparkButton";
import { GuestCloudSignupModal } from "../components/GuestCloudSignupModal";
import { BookmarkIcon, TrashIcon } from "../components/ui-icons";
import { useDismissMenu } from "../lib/use-dismiss-menu";

const CreateSparkModal = dynamic(
  () => import("../components/CreateSparkModal").then((m) => m.CreateSparkModal),
  { ssr: false },
);
import { MobileAppNav, useMobileFeedTabSwipe } from "../components/MobileAppChrome";
import { UserAvatar, useSessionUser } from "../components/session-user";
import { SequenceTabs } from "./sequence-tabs";
import { SparkComments } from "./spark-comments";
import { useSparkEngagement } from "./use-spark-engagement";
import { SparkReport } from "./spark-report";
import { ForwardSpark } from "./juntos/ForwardSpark";
import { readSavedIds } from "../lib/saved-content";
import { savedSparkKey } from "./sequencias/sequence-saves";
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

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={27}
      height={27}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20.5C9.4 18.7 3 14.1 3 9.3a4.8 4.8 0 0 1 9-2.3 4.8 4.8 0 0 1 9 2.3c0 4.8-6.4 9.4-9 11.2Z" />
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
  editableSequence,
  onToggleMute,
  onToggleHype,
  onShare,
  onRequireAccount,
  onCopyLink,
  onReport,
  onComments,
  commentsOpen,
  saved,
  onSave,
  onDelete,
  shareNotice,
  hypePending,
  deletePending,
}: {
  spark: SparkItem;
  isActive: boolean;
  trackWatch: boolean;
  globalMuted: boolean;
  isOwn: boolean;
  destinations: ReturnType<typeof useSparkDestinations>;
  editableSequence?: Destination;
  onToggleMute: () => void;
  onToggleHype: (spark: SparkItem, liked: boolean) => void;
  onShare: (spark: SparkItem) => void;
  onRequireAccount: () => void;
  onCopyLink: (spark: SparkItem) => void;
  onReport: (spark: SparkItem) => void;
  onComments: () => void;
  commentsOpen: boolean;
  saved: boolean;
  onSave: () => void;
  onDelete: (spark: SparkItem) => void;
  shareNotice?: string;
  hypePending: boolean;
  deletePending: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tapTimer = useRef<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissMenu(menuOpen, () => setMenuOpen(false));
  const watch = useSparkWatch(spark.id, spark.media.durationMs, trackWatch, isActive);
  const [userPaused, setUserPaused] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  useEffect(() => () => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    tapTimer.current = null;
  }, [isActive]);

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

  const togglePlayback = () => {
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

  const likeVideo = () => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    tapTimer.current = null;
    if (!spark.isHypedByMe) onToggleHype(spark, true);
  };

  const handleVideoClick = () => {
    if (tapTimer.current !== null) {
      likeVideo();
      return;
    }
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = null;
      togglePlayback();
    }, 300);
  };

  const authorHandle = formatSparkHandle(spark.author.username);
  const authorProfileHref = `/users/${encodeURIComponent(spark.author.id)}`;
  const isVerticalSpark =
    spark.media.height > spark.media.width &&
    spark.media.width / spark.media.height <= 0.65;

  const railAction = "grid min-h-9 min-w-10 justify-items-center gap-1 rounded-md px-1 drop-shadow-[0_1px_4px_#000] hover:text-purple-200 focus-visible:outline-2 focus-visible:outline-purple-300";
  const menuAction = "flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm hover:bg-white/10 disabled:opacity-50";
  const engagement = useSparkEngagement(spark.id, isActive, trackWatch, onRequireAccount);
  const actionRail = (
    <div className="flex flex-col items-center gap-1.5 md:gap-4">
      <button
        type="button"
        disabled={hypePending}
        onClick={() => onToggleHype(spark, !spark.isHypedByMe)}
        aria-label={spark.isHypedByMe ? "Remover curtida" : "Curtir Spark"}
        aria-pressed={spark.isHypedByMe}
        className={`${railAction} ${spark.isHypedByMe ? "text-red-500 hover:text-red-400" : ""}`}
      >
        <HeartIcon filled={spark.isHypedByMe} />
        <span className="text-xs font-semibold tabular-nums text-white">{spark.hypesCount}</span>
      </button>
      <button type="button" aria-label="Comentários do Spark" aria-expanded={commentsOpen} onClick={onComments} className={`${railAction} text-xs tabular-nums`}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.5-4A8.5 8.5 0 1 1 21 11.5Z" /></svg>
        {spark.commentsCount ?? 0}
      </button>
      <button type="button" aria-label={engagement.reposted ? "Remover republicação" : "Republicar Spark"}
        aria-pressed={engagement.reposted} disabled={engagement.pending} onClick={() => void engagement.update("repost")}
        className={railAction + (engagement.reposted ? " text-violet-300" : "")}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m17 2 4 4-4 4M21 6H7a4 4 0 0 0-4 4v1m4 11-4-4 4-4m-4 4h14a4 4 0 0 0 4-4v-1"/></svg>
      </button>
      {editableSequence && <SendSparkButton sparkId={spark.id} rooms={[editableSequence]} refresh={destinations.refresh} railClass={railAction} />}
      <button type="button" onClick={() => onShare(spark)} aria-label="Compartilhar Spark" className={railAction}>
        <ShareArrowIcon s={24} />
      </button>
      <button type="button" aria-label={saved ? "Remover dos salvos" : "Salvar Spark"} aria-pressed={saved} onClick={onSave} className={`${railAction} text-xs`}>
        <BookmarkIcon s={23} filled={saved} />
        <span className="hidden md:inline">{saved ? "Salvo" : "Salvar"}</span>
      </button>

      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-label="Mais opções do Spark"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className={`${railAction} place-items-center`}
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
        {menuOpen && (
          <div className="absolute right-full bottom-0 z-10 mr-2 w-48 rounded-xl border border-white/15 bg-[#181818] p-1 text-white shadow-xl">
            <button type="button" className={menuAction} onClick={() => { setMenuOpen(false); onCopyLink(spark); }}>Copiar link</button>
            <button type="button" className={menuAction} onClick={() => { setMenuOpen(false); onToggleMute(); }}>
              <VolumeIcon muted={globalMuted} s={17} />
              {globalMuted ? "Ativar som" : "Silenciar vídeo"}
            </button>
            {isOwn ? (
              <button type="button" disabled={deletePending} onClick={() => { setMenuOpen(false); onDelete(spark); }} className={`${menuAction} text-red-300`}>
                <TrashIcon s={17} />
                Excluir Spark
              </button>
            ) : (
              <button type="button" onClick={() => { setMenuOpen(false); onReport(spark); }} className={`${menuAction} text-red-300`}>
                Denunciar Spark
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const discussionHref = engagement.cloudId && engagement.interested && !engagement.closed
    ? "/cloud/" + encodeURIComponent(engagement.cloudId) + "?join=1"
    : null;
  const discussionStatus = engagement.notice || (engagement.waiting ? "A Cloud abre quando outra pessoa também demonstrar interesse." : "");
  const discussionLabel = engagement.pendingAction === "discuss" ? "Registrando interesse…"
    : engagement.closed ? "Conversa encerrada"
    : engagement.waiting ? "Interesse registrado"
    : engagement.cloudId ? "Participar da conversa"
    : "Eu conversaria sobre isso";

  const discussionAction = (mobile: boolean) => {
    const actionClass = mobile
      ? "flex min-h-10 w-full items-center justify-center gap-2 rounded-full border-2 border-violet-400 bg-[#242424]/95 px-3 py-1.5 text-center text-sm font-semibold hover:bg-[#353535] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-80"
      : "inline-flex min-h-10 items-center rounded-full border border-white/20 bg-[#353535] px-4 py-2 text-left text-sm font-semibold text-white hover:bg-[#484848] disabled:opacity-75";
    const icon = mobile && (
      // eslint-disable-next-line @next/next/no-img-element
      <img src="/cloud-plus-compact.png" alt="" className="size-7 shrink-0 object-contain" />
    );
    return (
      <div className={mobile ? "w-full" : "mt-3"}>
        {discussionHref ? (
          <Link className={actionClass} href={discussionHref}>{icon}Abrir Cloudchat</Link>
        ) : (
          <button type="button" className={actionClass} aria-pressed={engagement.interested}
            aria-busy={engagement.pendingAction === "discuss"}
            disabled={engagement.pending || engagement.closed || engagement.waiting}
            onClick={() => void engagement.update("discuss")}>
            {icon}{discussionLabel}
          </button>
        )}
        {discussionStatus && <p role="status" className="mt-1 text-xs text-white/90">{discussionStatus}</p>}
      </div>
    );
  };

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
      className={`relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center md:px-6 md:py-5 ${discussionStatus ? "[--spark-mobile-discussion-extra:2rem]" : ""}`}
    >
      <div className="relative flex h-full w-full items-center justify-center md:w-auto md:max-w-full md:gap-5">
        {/* Desktop left panel: author & caption beside the 9:16 Spark */}
        <aside
          data-testid="spark-desktop-meta"
          className={`hidden shrink-0 self-end pb-6 md:w-[clamp(10rem,22cqw,17.5rem)] md:flex-col md:justify-end ${commentsOpen ? "" : "@min-[45rem]:flex"}`}
        >
          {authorMetaBlock}
          {discussionAction(false)}
        </aside>

        {/* 9:16 Video Container — fills mobile viewport above bottom nav; letterboxes non-9:16 videos in #1C1D22 */}
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black md:aspect-[9/16] md:h-[min(calc(100dvh-5.5rem),820px)] md:w-auto md:min-w-0 md:max-w-full md:rounded-[24px] md:bg-[#1C1D22] md:border md:border-white/[0.12] md:shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          <video
            ref={videoRef}
            src={spark.media.url}
            loop
            playsInline
            muted={globalMuted}
            preload="metadata"
            aria-label={spark.caption || `Spark de ${spark.author.displayName}`}
            onClick={handleVideoClick}
            onDoubleClick={likeVideo}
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
            className={`block h-full w-full cursor-pointer touch-manipulation object-center ${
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
          <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-[calc(4.25rem+var(--spark-mobile-discussion-extra,0rem))] pt-20 pr-16 md:pb-5 md:pr-20 ${commentsOpen ? "" : "@min-[45rem]:hidden"}`}>
            <div className="pointer-events-auto">{authorMetaBlock}<div className="hidden md:block">{discussionAction(false)}</div></div>
          </div>

          <div className="absolute inset-x-4 bottom-2 z-30 md:hidden">{discussionAction(true)}</div>

          {shareNotice && (
            <p role="status" className="pointer-events-none absolute bottom-24 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/80 px-4 py-2 text-xs text-white">
              {shareNotice}
            </p>
          )}
        </div>

        <div className="absolute bottom-[calc(4.25rem+var(--spark-mobile-discussion-extra,0rem))] right-2 z-30 md:static md:shrink-0 md:self-end md:pb-6">{actionRail}</div>
      </div>
    </article>
  );
}

function SparksFeedContent() {
  const mobileFeedTabSwipe = useMobileFeedTabSwipe();
  const { user } = useSessionUser();
  const destinations = useSparkDestinations(user?.isGuest ? undefined : user?.id);
  const searchParams = useSearchParams();
  const sequenceId = searchParams.get("sequence");
  const editableSequence = destinations.rooms.find(room =>
    room.id === sequenceId && room.hostId === user?.id && Date.parse(room.expiresAt ?? "") > Date.now());
  const legacyDestinations = { ...destinations, rooms: destinations.rooms.filter(room => !room.expiresAt) };
  const requestedSparkId = searchParams.get("spark")?.trim() || null;
  const showSaved = searchParams.get("saved") === "1";
  const mineParam = searchParams.get("mine") === "1" ? "&mine=1" : "";

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [commentSpark, setCommentSpark] = useState<string | null>(null);
  const [reportSpark, setReportSpark] = useState<string | null>(null);
  const savedKey = savedSparkKey(user?.id);
  const savedSource = showSaved ? savedKey : null;
  const [savedIds, setSavedIds] = useState<string[]>([]);
  useEffect(() => {
    setSavedIds(readSavedIds(savedKey));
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
  const [shareSpark, setShareSpark] = useState<SparkItem | null>(null);
  const [shareNotice, setShareNotice] = useState<{ id: string; message: string } | null>(null);
  const hypeRequests = useRef(new Set<string>());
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
        const ids = readSavedIds(savedSource);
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

  const handleToggleHype = async (target: SparkItem, liked: boolean) => {
    if (!user || user.isGuest) {
      setAuthPromptOpen(true);
      return;
    }
    if (hypeRequests.current.has(target.id) || target.isHypedByMe === liked) return;

    const previousHyped = target.isHypedByMe;
    const previousCount = target.hypesCount;
    const optimisticCount = Math.max(
      0,
      previousCount + (liked ? 1 : -1),
    );

    hypeRequests.current.add(target.id);
    setHypePendingIds((prev) => new Set(prev).add(target.id));
    setSparks((current) =>
      current.map((item) =>
        item.id === target.id
          ? {
              ...item,
              isHypedByMe: liked,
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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ liked }),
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
      hypeRequests.current.delete(target.id);
      setHypePendingIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    }
  };

  const sparkUrl = (id: string) => `${window.location.origin}/sparks?spark=${encodeURIComponent(id)}`;

  const showShareNotice = (id: string, message: string) => {
    const notice = { id, message };
    setShareNotice(notice);
    window.setTimeout(() => {
      setShareNotice((current) => (current === notice ? null : current));
    }, 2000);
  };

  const copySparkLink = async (target: SparkItem) => {
    try {
      await navigator.clipboard.writeText(sparkUrl(target.id));
      showShareNotice(target.id, "Link copiado");
    } catch {
      showShareNotice(target.id, "Não foi possível copiar o link.");
    }
  };

  const openReport = (target: SparkItem) => {
    if (!user || user.isGuest) {
      setAuthPromptOpen(true);
      return;
    }
    setReportSpark(target.id);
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
      className={`relative flex h-[100dvh] w-full flex-col overflow-hidden text-white [touch-action:pan-y_pinch-zoom] ${commentSpark ? "md:flex-row md:pr-4" : ""}`}
      {...mobileFeedTabSwipe}
      style={{
        background: "#000",
      }}
    >
      <header className="pointer-events-none relative z-40 shrink-0 bg-black pb-1 pt-[max(.375rem,env(safe-area-inset-top))] md:absolute md:inset-x-0 md:top-0 md:bg-transparent md:bg-gradient-to-b md:from-black/65 md:px-2 md:py-3.5">
        <SequenceTabs active="sparks" />
        {editableSequence && <div className="flex justify-end px-4 pt-1">
          <Link href={`/sparks/sequencias?${new URLSearchParams({ id: editableSequence.id })}`} className="pointer-events-auto rounded-full bg-black/80 px-3 py-1.5 text-sm font-semibold text-fuchsia-200">
            Concluir sequência
          </Link>
        </div>}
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
          className={`sparks-feed-scroller @container min-h-0 flex-1 w-full snap-y snap-mandatory mb-[calc(3.75rem+env(safe-area-inset-bottom))] md:mb-0 md:h-[100dvh] ${commentSpark ? "overflow-y-hidden md:min-w-0 md:flex-1" : "overflow-y-auto"}`}
        >
          {sparks.map((spark) => (
            <SparkFeedCard
              destinations={legacyDestinations}
              editableSequence={editableSequence}
              key={spark.id}
              spark={spark}
              isActive={activeSparkId === spark.id && !commentSpark && !reportSpark && !createOpen && !shareSpark}
              trackWatch={Boolean(user && !user.isGuest)}
              globalMuted={globalMuted}
              isOwn={Boolean(
                user && !user.isGuest && user.id === spark.author.id,
              )}
              onToggleMute={() => setGlobalMuted((muted) => !muted)}
              onToggleHype={(item, liked) => void handleToggleHype(item, liked)}
              onShare={setShareSpark}
              onRequireAccount={() => setAuthPromptOpen(true)}
              onCopyLink={(item) => void copySparkLink(item)}
              onReport={openReport}
              onComments={() => setCommentSpark(current => current === spark.id ? null : spark.id)}
              commentsOpen={commentSpark === spark.id}
              saved={savedIds.includes(spark.id)}
              onSave={() => toggleSaved(spark.id)}
              onDelete={(item) => void handleDelete(item)}
              shareNotice={shareNotice?.id === spark.id ? shareNotice.message : undefined}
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

      {commentSpark && <SparkComments key={commentSpark} id={commentSpark} viewerId={user?.id} canComment={Boolean(user && !user.isGuest)}
        close={() => setCommentSpark(null)} onComment={() => setSparks(current => current.map(item => item.id === commentSpark
          ? { ...item, commentsCount: (item.commentsCount ?? 0) + 1 } : item))} />}
      {shareSpark && <ForwardSpark path={"/sparks?" + new URLSearchParams({ spark: shareSpark.id })} title={shareSpark.caption || "Spark de " + shareSpark.author.displayName} onClose={() => setShareSpark(null)} />}
      {reportSpark && <SparkReport sparkId={reportSpark} onClose={() => setReportSpark(null)} />}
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
