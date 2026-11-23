"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CloudMedia } from "../lib/cloud-media";

export type CloudMediaPreviewVariant =
  | "feed"
  | "mobile-feed"
  | "read"
  | "chat"
  | "dialog"
  | "compact";

type ActiveVideoEntry = {
  video: HTMLVideoElement;
  pauseProgrammatically: () => void;
};

let activeCloudVideo: ActiveVideoEntry | null = null;

function CloudVideoPlayer({
  src,
  alt,
  isFeed,
  containerClassName,
  mediaClassName,
}: {
  src: string;
  alt: string;
  isFeed: boolean;
  containerClassName: string;
  mediaClassName: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const inViewRef = useRef(false);
  const wantsPlayRef = useRef(false);
  const userPausedRef = useRef(false);
  const userUnmutedRef = useRef(false);
  const programmaticPauseRef = useRef(false);

  const [isMuted, setIsMuted] = useState(true);
  const [preloadMode, setPreloadMode] = useState<"none" | "metadata">(() =>
    typeof IntersectionObserver === "undefined" ? "metadata" : "none",
  );
  const [isBuffering, setIsBuffering] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.defaultMuted = true;
    if (!userUnmutedRef.current) {
      video.muted = true;
    }
  }, [src]);

  useEffect(() => {
    const container = containerRef.current;
    const video = videoRef.current;
    if (!container || !video) return;

    const pauseProgrammatically = () => {
      wantsPlayRef.current = false;
      setIsBuffering(false);
      if (!video.paused) {
        programmaticPauseRef.current = true;
        video.pause();
      }
      if (activeCloudVideo?.video === video) {
        activeCloudVideo = null;
      }
    };

    const attemptAutoplay = () => {
      if (
        !inViewRef.current ||
        userPausedRef.current ||
        (typeof document !== "undefined" &&
          document.visibilityState === "hidden")
      ) {
        return;
      }

      if (activeCloudVideo && activeCloudVideo.video !== video) {
        activeCloudVideo.pauseProgrammatically();
      }
      activeCloudVideo = { video, pauseProgrammatically };

      if (!userUnmutedRef.current) {
        video.defaultMuted = true;
        video.muted = true;
        setIsMuted(true);
      }

      wantsPlayRef.current = true;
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

          if (errorName === "AbortError") {
            return;
          }

          if (errorName === "NotAllowedError" && !video.muted) {
            video.defaultMuted = true;
            video.muted = true;
            userUnmutedRef.current = false;
            setIsMuted(true);
            const retryPromise = video.play();
            if (retryPromise && typeof retryPromise.catch === "function") {
              retryPromise.catch(() => {
                wantsPlayRef.current = false;
                setIsBuffering(false);
              });
            }
            return;
          }

          wantsPlayRef.current = false;
          setIsBuffering(false);
        });
      }
    };

    let preloadObserver: IntersectionObserver | null = null;
    let playbackObserver: IntersectionObserver | null = null;

    if (typeof IntersectionObserver !== "undefined") {
      preloadObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setPreloadMode("metadata");
            preloadObserver?.disconnect();
          }
        },
        { rootMargin: "250px 0px", threshold: 0 },
      );
      preloadObserver.observe(container);

      playbackObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;

          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            inViewRef.current = true;
            setPreloadMode("metadata");
            attemptAutoplay();
          } else if (
            !entry.isIntersecting ||
            entry.intersectionRatio < 0.25
          ) {
            inViewRef.current = false;
            userPausedRef.current = false;
            pauseProgrammatically();
          }
        },
        { threshold: [0, 0.25, 0.5] },
      );
      playbackObserver.observe(container);
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        pauseProgrammatically();
      } else if (inViewRef.current && !userPausedRef.current) {
        attemptAutoplay();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      preloadObserver?.disconnect();
      playbackObserver?.disconnect();
      if (typeof document !== "undefined") {
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
      }
      if (activeCloudVideo?.video === video) {
        activeCloudVideo = null;
      }
    };
  }, [src]);

  const stopEvent = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  return (
    <div
      ref={containerRef}
      {...(isFeed ? { "data-cloud-media": "" } : {})}
      className={containerClassName}
      onClick={stopEvent}
      onDoubleClick={stopEvent}
      onPointerDown={stopEvent}
      onPointerUp={stopEvent}
    >
      <video
        ref={videoRef}
        src={src}
        controls
        muted={isMuted}
        playsInline
        preload={preloadMode}
        aria-label={alt}
        onClick={stopEvent}
        onDoubleClick={stopEvent}
        onPointerDown={stopEvent}
        onPointerUp={stopEvent}
        onPlay={(event) => {
          const video = event.currentTarget;
          userPausedRef.current = false;
          wantsPlayRef.current = true;
          if (activeCloudVideo && activeCloudVideo.video !== video) {
            activeCloudVideo.pauseProgrammatically();
          }
          activeCloudVideo = {
            video,
            pauseProgrammatically: () => {
              wantsPlayRef.current = false;
              setIsBuffering(false);
              if (!video.paused) {
                programmaticPauseRef.current = true;
                video.pause();
              }
              if (activeCloudVideo?.video === video) {
                activeCloudVideo = null;
              }
            },
          };
          if (video.readyState < 3) {
            setIsBuffering(true);
          }
        }}
        onPlaying={() => {
          setIsBuffering(false);
        }}
        onCanPlay={() => {
          setIsBuffering(false);
        }}
        onCanPlayThrough={() => {
          setIsBuffering(false);
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          if (!video.paused && video.readyState >= 3) {
            setIsBuffering(false);
          }
        }}
        onWaiting={() => {
          setIsBuffering(true);
        }}
        onStalled={(event) => {
          const video = event.currentTarget;
          if (wantsPlayRef.current || (!video.paused && !video.ended)) {
            setIsBuffering(true);
          }
        }}
        onSeeking={(event) => {
          if (event.currentTarget.readyState < 3) {
            setIsBuffering(true);
          }
        }}
        onSeeked={(event) => {
          if (event.currentTarget.readyState >= 3) {
            setIsBuffering(false);
          }
        }}
        onPause={(event) => {
          const video = event.currentTarget;
          setIsBuffering(false);
          if (activeCloudVideo?.video === video) {
            activeCloudVideo = null;
          }
          if (programmaticPauseRef.current) {
            programmaticPauseRef.current = false;
            return;
          }
          wantsPlayRef.current = false;
          if (!video.ended) {
            userPausedRef.current = true;
          }
        }}
        onEnded={(event) => {
          wantsPlayRef.current = false;
          setIsBuffering(false);
          if (activeCloudVideo?.video === event.currentTarget) {
            activeCloudVideo = null;
          }
        }}
        onError={() => {
          wantsPlayRef.current = false;
          setIsBuffering(false);
        }}
        onVolumeChange={(event) => {
          const video = event.currentTarget;
          const mutedNow = video.muted || video.volume === 0;
          userUnmutedRef.current = !mutedNow;
          setIsMuted(video.muted);
        }}
        className={mediaClassName}
      />

      {isBuffering && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Carregando vídeo"
          data-testid="cloud-video-loading"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/25"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 shadow-lg backdrop-blur-[2px]">
            <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/25 border-t-white" />
          </span>
        </div>
      )}
    </div>
  );
}

export function CloudMediaPreview({
  media,
  alt,
  variant = "feed",
  className = "",
  expandable = true,
}: {
  media?: CloudMedia | null;
  alt?: string;
  variant?: CloudMediaPreviewVariant;
  className?: string;
  expandable?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [expanded]);

  if (
    !media ||
    (media.kind !== "IMAGE" && media.kind !== "VIDEO") ||
    !media.url?.trim()
  ) {
    return null;
  }

  const isVideo = media.kind === "VIDEO";
  const resolvedAlt =
    alt?.trim() || (isVideo ? "Vídeo da Cloud" : "Imagem da Cloud");
  const isFeed = variant === "feed" || variant === "read";

  const containerClasses: Record<CloudMediaPreviewVariant, string> = {
    feed: "relative mx-5 mb-4 flex aspect-video items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.09] bg-[#1C1D22]",
    read: "relative mx-4 mb-3.5 flex aspect-video items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.09] bg-[#1C1D22] md:mx-5 md:mb-4",
    "mobile-feed":
      "relative mx-4 mb-3.5 flex aspect-[16/10] items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.09] bg-[#1C1D22]",
    chat: "relative flex h-[240px] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-[#1C1D22] sm:h-[300px]",
    dialog:
      "relative mt-3 flex h-[220px] w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.1] bg-[#1C1D22]",
    compact:
      "relative mb-3 flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#1C1D22]",
  };

  const mediaClasses: Record<CloudMediaPreviewVariant, string> = {
    feed: "block h-full w-full object-contain object-center",
    read: "block h-full w-full object-contain object-center",
    "mobile-feed": "block h-full w-full object-contain object-center",
    chat: "block h-full w-full object-contain object-center",
    dialog: "block h-full w-full object-contain object-center",
    compact: "block h-full w-full object-contain object-center",
  };

  const stopEvent = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  if (isVideo) {
    return (
      <CloudVideoPlayer
        key={media.url}
        src={media.url}
        alt={resolvedAlt}
        isFeed={isFeed}
        containerClassName={`${containerClasses[variant]} ${className}`.trim()}
        mediaClassName={mediaClasses[variant]}
      />
    );
  }

  return (
    <>
      <div
        {...(isFeed ? { "data-cloud-media": "" } : {})}
        className={`${containerClasses[variant]} ${className}`.trim()}
        onClick={stopEvent}
        onDoubleClick={stopEvent}
        onPointerDown={stopEvent}
        onPointerUp={stopEvent}
      >
        {expandable ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setExpanded(true);
            }}
            aria-label={`Ampliar imagem: ${resolvedAlt}`}
            className="flex h-full w-full cursor-zoom-in items-center justify-center p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C084FC]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={media.url}
              alt={resolvedAlt}
              width={media.width ?? undefined}
              height={media.height ?? undefined}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className={mediaClasses[variant]}
            />
          </button>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={media.url}
            alt={resolvedAlt}
            width={media.width ?? undefined}
            height={media.height ?? undefined}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={mediaClasses[variant]}
          />
        )}
      </div>

      {expanded &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Imagem da Cloud: ${resolvedAlt}`}
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            onClick={(event) => {
              event.stopPropagation();
              setExpanded(false);
            }}
          >
            <button
              type="button"
              aria-label="Fechar imagem"
              onClick={(event) => {
                event.stopPropagation();
                setExpanded(false);
              }}
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-2xl text-white transition hover:bg-white/15"
            >
              ×
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={media.url}
              alt={resolvedAlt}
              decoding="async"
              referrerPolicy="no-referrer"
              onClick={(event) => event.stopPropagation()}
              className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
            />
          </div>,
          document.body,
        )}
    </>
  );
}
