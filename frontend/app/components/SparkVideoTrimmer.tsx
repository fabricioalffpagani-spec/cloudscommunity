"use client";

import { useEffect, useRef, useState } from "react";
import { readVideoMetadata } from "../lib/cloud-media";
import {
  MAX_SPARK_CLIP_SECONDS,
  MAX_SPARK_DURATION_MS,
  MAX_SPARK_VIDEO_BYTES,
  MIN_SPARK_CLIP_SECONDS,
  formatClipTime,
} from "../lib/sparks";
import { clampTrimWindow, trimSparkVideo } from "../lib/spark-video-trimmer";

function PlayIcon({ s = 20 }: { s?: number }) {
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

function PauseIcon({ s = 20 }: { s?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function ScissorsIcon({ s = 18 }: { s?: number }) {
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
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M20 4 8.12 15.88" />
      <path d="M14.47 14.48 20 20" />
      <path d="M8.12 8.12 12 12" />
    </svg>
  );
}

export function SparkVideoTrimmer({
  file,
  sourceUrl,
  sourceMetadata,
  initialStartSeconds = 0,
  initialEndSeconds,
  onCancel,
  onConfirm,
  onTrimmingChange,
}: {
  file: File;
  sourceUrl: string;
  sourceMetadata: { width: number; height: number; durationMs: number };
  initialStartSeconds?: number;
  initialEndSeconds?: number;
  onCancel: () => void;
  onConfirm: (result: {
    trimmedFile: File;
    metadata: { width: number; height: number; durationMs: number };
    startSeconds: number;
    endSeconds: number;
  }) => void;
  onTrimmingChange?: (trimming: boolean) => void;
}) {
  const totalDurationSeconds = Math.max(
    MIN_SPARK_CLIP_SECONDS,
    sourceMetadata.durationMs / 1000,
  );
  const initialWindow = clampTrimWindow(
    initialStartSeconds,
    initialEndSeconds ??
      Math.min(totalDurationSeconds, initialStartSeconds + MAX_SPARK_CLIP_SECONDS),
    totalDurationSeconds,
    "start",
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [startSeconds, setStartSeconds] = useState(initialWindow.startSeconds);
  const [endSeconds, setEndSeconds] = useState(initialWindow.endSeconds);
  const [currentTime, setCurrentTime] = useState(initialWindow.startSeconds);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const [trimPercent, setTrimPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedDuration = Math.max(
    MIN_SPARK_CLIP_SECONDS,
    Math.min(MAX_SPARK_CLIP_SECONDS, endSeconds - startSeconds),
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.readyState >= 1) {
      video.currentTime = initialWindow.startSeconds;
    }
  }, [sourceUrl, initialWindow.startSeconds]);

  const seekVideoTo = (targetSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = targetSeconds;
      setCurrentTime(targetSeconds);
    } catch {
      // Ignore seek errors before metadata is loaded
    }
  };

  const handleStartChange = (nextRawStart: number) => {
    const next = clampTrimWindow(
      nextRawStart,
      endSeconds,
      totalDurationSeconds,
      "start",
    );
    setStartSeconds(next.startSeconds);
    setEndSeconds(next.endSeconds);
    setError(null);
    seekVideoTo(next.startSeconds);
  };

  const handleEndChange = (nextRawEnd: number) => {
    const next = clampTrimWindow(
      startSeconds,
      nextRawEnd,
      totalDurationSeconds,
      "end",
    );
    setStartSeconds(next.startSeconds);
    setEndSeconds(next.endSeconds);
    setError(null);
    if (currentTime > next.endSeconds || currentTime < next.startSeconds) {
      seekVideoTo(next.startSeconds);
    }
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || trimming) return;

    if (video.paused) {
      if (
        video.currentTime < startSeconds ||
        video.currentTime >= endSeconds - 0.1
      ) {
        video.currentTime = startSeconds;
      }
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
    } else {
      video.pause();
    }
  };

  const handleConfirm = async () => {
    if (trimming) return;

    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
    }

    setError(null);
    setTrimming(true);
    setTrimPercent(0);
    onTrimmingChange?.(true);

    try {
      const trimmedFile = await trimSparkVideo(
        file,
        startSeconds,
        endSeconds,
        (percent) => setTrimPercent(percent),
      );

      if (trimmedFile.size > MAX_SPARK_VIDEO_BYTES) {
        throw new Error(
          "O trecho recortado excede 100 MB. Selecione um intervalo mais curto.",
        );
      }

      const trimmedMeta = await readVideoMetadata(trimmedFile);
      const resolvedDurationMs =
        trimmedMeta.durationMs ?? Math.round((endSeconds - startSeconds) * 1000);

      if (resolvedDurationMs > MAX_SPARK_DURATION_MS) {
        throw new Error(
          "O trecho final ficou acima de 60 segundos. Escolha um intervalo ligeiramente menor.",
        );
      }

      onConfirm({
        trimmedFile,
        metadata: {
          width: trimmedMeta.width ?? sourceMetadata.width,
          height: trimmedMeta.height ?? sourceMetadata.height,
          durationMs: resolvedDurationMs,
        },
        startSeconds,
        endSeconds,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível recortar o vídeo. Tente novamente.",
      );
    } finally {
      setTrimming(false);
      onTrimmingChange?.(false);
    }
  };

  const startPercent = Math.min(
    100,
    Math.max(0, (startSeconds / totalDurationSeconds) * 100),
  );
  const endPercent = Math.min(
    100,
    Math.max(startPercent, (endSeconds / totalDurationSeconds) * 100),
  );
  const playheadPercent = Math.min(
    100,
    Math.max(0, (currentTime / totalDurationSeconds) * 100),
  );

  return (
    <div className="space-y-4 sm:space-y-5" data-testid="spark-video-trimmer">
      <div className="rounded-2xl border border-[#A855F7]/30 bg-[#A855F7]/10 px-4 py-3 text-[13px] text-[#E9D5FF]">
        <p className="flex items-center gap-2 font-semibold text-white">
          <ScissorsIcon s={16} />
          Recorte seu vídeo para até 60 segundos
        </p>
        <p className="mt-1 text-[12px] text-white/70">
          Seu vídeo tem {formatClipTime(totalDurationSeconds)}. Escolha abaixo o
          trecho de até 1 minuto que deseja publicar no Spark.
        </p>
      </div>

      {/* 9:16 preview player looping strictly inside [startSeconds, endSeconds] */}
      <div className="relative mx-auto flex aspect-[9/16] max-h-[340px] items-center justify-center overflow-hidden rounded-2xl border border-white/[0.12] bg-[#1C1D22]">
        <video
          ref={videoRef}
          src={sourceUrl}
          playsInline
          preload="metadata"
          onClick={togglePlay}
          onLoadedMetadata={(event) => {
            event.currentTarget.currentTime = startSeconds;
            setCurrentTime(startSeconds);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            if (video.currentTime >= endSeconds - 0.05) {
              video.currentTime = startSeconds;
              setCurrentTime(startSeconds);
              return;
            }
            if (video.currentTime < startSeconds - 0.25) {
              video.currentTime = startSeconds;
              setCurrentTime(startSeconds);
              return;
            }
            setCurrentTime(video.currentTime);
          }}
          className="block h-full w-full cursor-pointer object-contain object-center"
        />

        {!isPlaying && !trimming && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Reproduzir trecho selecionado"
            className="absolute inset-0 flex items-center justify-center bg-black/25 text-white transition hover:bg-black/35"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-black/60 shadow-xl backdrop-blur-sm">
              <PlayIcon s={24} />
            </span>
          </button>
        )}

        <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
          {formatClipTime(currentTime)} / {formatClipTime(endSeconds)}
        </span>
      </div>

      {/* Range timeline & start/end controls */}
      <div className="space-y-4 rounded-2xl border border-white/[0.12] bg-[#20263a]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={trimming}
              onClick={togglePlay}
              aria-label={isPlaying ? "Pausar prévia" : "Reproduzir prévia"}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-white/[0.15] disabled:opacity-40"
            >
              {isPlaying ? <PauseIcon s={14} /> : <PlayIcon s={14} />}
              {isPlaying ? "Pausar" : "Ouvir trecho"}
            </button>
            <span className="text-[13px] font-semibold tabular-nums text-white/90">
              {formatClipTime(startSeconds)} – {formatClipTime(endSeconds)}
            </span>
          </div>

          <span
            data-testid="trim-duration-label"
            className="rounded-full border border-[#A855F7]/35 bg-[#A855F7]/15 px-3 py-1 text-[12px] font-semibold tabular-nums text-[#E9D5FF]"
          >
            Duração: {Math.round(selectedDuration)}s / máx.{" "}
            {MAX_SPARK_CLIP_SECONDS}s
          </span>
        </div>

        {/* Visual timeline highlight */}
        <div
          className="relative h-3 w-full overflow-hidden rounded-full bg-white/10"
          aria-hidden="true"
        >
          <div
            className="absolute inset-y-0 rounded-full bg-[#A855F7]"
            style={{
              left: `${startPercent}%`,
              width: `${Math.max(1, endPercent - startPercent)}%`,
            }}
          />
          <div
            className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-white shadow"
            style={{ left: `${playheadPercent}%` }}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px] text-white/70">
              <label htmlFor="spark-trim-start" className="font-semibold">
                Início
              </label>
              <span className="tabular-nums">
                {formatClipTime(startSeconds)}
              </span>
            </div>
            <input
              id="spark-trim-start"
              type="range"
              min={0}
              max={Math.max(0, totalDurationSeconds - MIN_SPARK_CLIP_SECONDS)}
              step={0.5}
              value={startSeconds}
              disabled={trimming}
              onChange={(event) => handleStartChange(Number(event.target.value))}
              className="w-full accent-[#A855F7]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[12px] text-white/70">
              <label htmlFor="spark-trim-end" className="font-semibold">
                Fim
              </label>
              <span className="tabular-nums">{formatClipTime(endSeconds)}</span>
            </div>
            <input
              id="spark-trim-end"
              type="range"
              min={MIN_SPARK_CLIP_SECONDS}
              max={totalDurationSeconds}
              step={0.5}
              value={endSeconds}
              disabled={trimming}
              onChange={(event) => handleEndChange(Number(event.target.value))}
              className="w-full accent-[#A855F7]"
            />
          </div>
        </div>

        {trimming && (
          <div className="pt-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#A855F7] transition-[width] duration-150"
                style={{ width: `${trimPercent ?? 10}%` }}
              />
            </div>
            <p className="mt-1.5 text-[12px] font-medium text-[#D8B4FE]">
              Recortando vídeo...
              {trimPercent !== null ? ` ${trimPercent}%` : ""}
            </p>
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-2.5 text-[13px] text-red-200"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={trimming}
          onClick={onCancel}
          className="rounded-full border border-white/15 bg-white/[0.06] px-5 py-3 text-[14px] font-semibold text-white/85 transition hover:bg-white/[0.12] disabled:opacity-40"
        >
          Cancelar / Trocar vídeo
        </button>
        <button
          type="button"
          disabled={trimming}
          onClick={() => void handleConfirm()}
          className="rounded-full bg-[#9333EA] px-6 py-3 text-[14px] font-semibold text-white transition hover:bg-[#7C3AED] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {trimming ? "Recortando vídeo..." : "Confirmar trecho"}
        </button>
      </div>
    </div>
  );
}

export default SparkVideoTrimmer;
