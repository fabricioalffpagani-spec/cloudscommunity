"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMediaDuration } from "../lib/cloud-media";
import {
  MAX_SPARK_CAPTION_LENGTH,
  formatClipTime,
  inspectSparkVideo,
  publishSpark,
  type SparkItem,
} from "../lib/sparks";

const SparkVideoTrimmer = dynamic(() => import("./SparkVideoTrimmer"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-[14px] text-white/65">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-white/15 border-t-[#A855F7]" />
      <span>Carregando editor de recorte...</span>
    </div>
  ),
});

function SparkBoltIcon({ s = 20 }: { s?: number }) {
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

function CloseIcon({ s = 22 }: { s?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

type VideoDimensionsMeta = {
  width: number;
  height: number;
  durationMs: number;
};

export function CreateSparkForm({
  roomId,
  submitLabel = roomId ? "Enviar para a sala" : "Publicar Spark",
  onPublished,
  onSubmittingChange,
}: {
  onPublished: (spark: SparkItem) => void;
  roomId?: string;
  submitLabel?: string;
  onSubmittingChange?: (submitting: boolean) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const sourceUrlRef = useRef<string | null>(null);

  // Source file & metadata retained when a >60s video is trimmed so user can "Editar trecho"
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceMetadata, setSourceMetadata] =
    useState<VideoDimensionsMeta | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [trimRange, setTrimRange] = useState<{
    startSeconds: number;
    endSeconds: number;
  } | null>(null);
  const [isTrimmingStep, setIsTrimmingStep] = useState(false);

  // Ready-to-upload file & metadata (either original <=60s or trimmed clip)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<VideoDimensionsMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [caption, setCaption] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<
    "idle" | "uploading" | "publishing"
  >("idle");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const revokeSource = useCallback(() => {
    if (sourceUrlRef.current) {
      URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      revokePreview();
      revokeSource();
    },
    [revokePreview, revokeSource],
  );

  const clearSelectedVideo = useCallback(() => {
    revokePreview();
    revokeSource();
    setSourceFile(null);
    setSourceMetadata(null);
    setSourceUrl(null);
    setTrimRange(null);
    setIsTrimmingStep(false);
    setSelectedFile(null);
    setMetadata(null);
    setPreviewUrl(null);
    setUploadPercent(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [revokePreview, revokeSource]);

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setInspecting(true);
    try {
      const inspection = await inspectSparkVideo(file);
      if (inspection.error || !inspection.metadata) {
        setError(
          inspection.error ??
            "Não foi possível validar o vídeo selecionado. Tente outro arquivo MP4.",
        );
        return;
      }

      if (inspection.needsTrim) {
        revokeSource();
        const nextSourceUrl = URL.createObjectURL(file);
        sourceUrlRef.current = nextSourceUrl;
        setSourceFile(file);
        setSourceMetadata(inspection.metadata);
        setSourceUrl(nextSourceUrl);
        setTrimRange(null);
        setIsTrimmingStep(true);
        return;
      }

      revokePreview();
      revokeSource();
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setSourceFile(null);
      setSourceMetadata(null);
      setSourceUrl(null);
      setTrimRange(null);
      setIsTrimmingStep(false);
      setSelectedFile(file);
      setMetadata(inspection.metadata);
      setPreviewUrl(nextUrl);
    } finally {
      setInspecting(false);
    }
  };

  const handleTrimConfirm = ({
    trimmedFile,
    metadata: trimmedMeta,
    startSeconds,
    endSeconds,
  }: {
    trimmedFile: File;
    metadata: VideoDimensionsMeta;
    startSeconds: number;
    endSeconds: number;
  }) => {
    revokePreview();
    const nextPreviewUrl = URL.createObjectURL(trimmedFile);
    previewUrlRef.current = nextPreviewUrl;
    setSelectedFile(trimmedFile);
    setMetadata(trimmedMeta);
    setPreviewUrl(nextPreviewUrl);
    setTrimRange({ startSeconds, endSeconds });
    setIsTrimmingStep(false);
    setError(null);
  };

  const handlePublish = async () => {
    if (!selectedFile || !metadata || submitting || inspecting) return;

    setError(null);
    setSubmitting(true);
    onSubmittingChange?.(true);
    setSubmitPhase("uploading");
    setUploadPercent(0);

    try {
      const created = await publishSpark({
        roomId,
        file: selectedFile,
        metadata,
        caption,
        onStageChange: (stage) => {
          setSubmitPhase(stage);
          if (stage === "publishing") {
            setUploadPercent(100);
          }
        },
        onUploadProgress: (percent) => {
          setUploadPercent(percent);
        },
      });
      onPublished(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível publicar o Spark. Tente novamente.",
      );
    } finally {
      setSubmitting(false);
      onSubmittingChange?.(false);
      setSubmitPhase("idle");
    }
  };

  if (isTrimmingStep && sourceFile && sourceMetadata && sourceUrl) {
    return (
      <SparkVideoTrimmer
        file={sourceFile}
        sourceUrl={sourceUrl}
        sourceMetadata={sourceMetadata}
        initialStartSeconds={trimRange?.startSeconds ?? 0}
        initialEndSeconds={trimRange?.endSeconds}
        onCancel={() => {
          if (selectedFile && previewUrl) {
            setIsTrimmingStep(false);
          } else {
            clearSelectedVideo();
          }
        }}
        onConfirm={handleTrimConfirm}
        onTrimmingChange={onSubmittingChange}
      />
    );
  }

  const uploadingLabel =
    uploadPercent !== null
      ? `Enviando Spark... ${uploadPercent}%`
      : "Enviando Spark...";

  return (
    <div className="space-y-5 sm:space-y-6">
      <div>
        <label className="mb-2 block text-[12px] font-semibold uppercase tracking-wider text-white/60 sm:mb-3 sm:text-[14px]">
          Vídeo do Spark (MP4 · até 60s · até 100 MB)
        </label>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4"
          onChange={(event) => void handleFileChange(event)}
          disabled={submitting || inspecting}
          data-testid="spark-video-input"
          className="hidden"
        />

        {previewUrl && selectedFile && metadata ? (
          <div className="overflow-hidden rounded-2xl border border-white/[0.14] bg-[#20263a]/70 p-4">
            <div className="mx-auto flex aspect-[9/16] max-h-[380px] items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-[#1C1D22]">
              <video
                src={previewUrl}
                controls
                playsInline
                preload="metadata"
                className="block h-full w-full object-contain object-center"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="truncate text-[12px] text-white/65 sm:text-[13px]">
                {selectedFile.name} ·{" "}
                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                {formatMediaDuration(metadata.durationMs)
                  ? ` · ${formatMediaDuration(metadata.durationMs)}`
                  : ""}{" "}
                · {metadata.width}×{metadata.height}
                {trimRange
                  ? ` · Trecho ${formatClipTime(trimRange.startSeconds)}–${formatClipTime(trimRange.endSeconds)}`
                  : ""}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {sourceFile && sourceMetadata && sourceUrl && (
                  <button
                    type="button"
                    disabled={submitting || inspecting}
                    onClick={() => setIsTrimmingStep(true)}
                    className="rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-3.5 py-1.5 text-[12px] font-semibold text-[#E9D5FF] transition hover:bg-[#A855F7]/25 disabled:opacity-40"
                  >
                    Editar trecho
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting || inspecting}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-semibold text-white/85 transition hover:bg-white/[0.12] disabled:opacity-40"
                >
                  Trocar vídeo
                </button>
                <button
                  type="button"
                  disabled={submitting || inspecting}
                  onClick={clearSelectedVideo}
                  className="rounded-full border border-red-400/30 bg-red-500/15 px-3.5 py-1.5 text-[12px] font-semibold text-red-200 transition hover:bg-red-500/25 disabled:opacity-40"
                >
                  Remover
                </button>
              </div>
            </div>

            {submitting &&
              submitPhase === "uploading" &&
              uploadPercent !== null && (
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#A855F7] transition-[width] duration-150"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[12px] font-medium text-[#D8B4FE]">
                    {uploadingLabel}
                  </p>
                </div>
              )}
          </div>
        ) : (
          <button
            type="button"
            disabled={submitting || inspecting}
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#A855F7]/40 bg-[#20263a]/50 px-6 py-10 text-center transition hover:border-[#C084FC] hover:bg-[#20263a]/80 disabled:opacity-50"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[#A855F7]/35 bg-[#A855F7]/15 text-[#C084FC]">
              <SparkBoltIcon s={24} />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-white">
                {inspecting
                  ? "Verificando vídeo..."
                  : "Selecionar vídeo MP4"}
              </p>
              <p className="mt-1 text-[12px] text-white/50">
                Formato MP4 · ajustado automaticamente ao quadro 9:16 sem cortes
                · vídeos acima de 1 min podem ser recortados na hora
              </p>
            </div>
          </button>
        )}
      </div>

      <div>
        <label
          htmlFor="new-spark-caption"
          className="mb-2 block text-[12px] font-semibold uppercase tracking-wider text-white/60 sm:mb-3 sm:text-[14px]"
        >
          Legenda (opcional)
        </label>
        <textarea
          id="new-spark-caption"
          name="spark-caption"
          value={caption}
          onChange={(event) =>
            setCaption(event.target.value.slice(0, MAX_SPARK_CAPTION_LENGTH))
          }
          disabled={submitting}
          placeholder="Escreva uma legenda curta para o seu Spark..."
          rows={3}
          maxLength={MAX_SPARK_CAPTION_LENGTH}
          className="w-full resize-none rounded-2xl border border-white/[0.16] bg-[#20263a]/80 px-4 py-3 text-[15px] text-white placeholder:text-white/35 outline-none transition focus:border-[#A855F7] focus:ring-1 focus:ring-[#A855F7]/45 disabled:opacity-60"
        />
        <div className="mt-1.5 flex justify-end text-[11px] text-white/45 sm:text-[13px]">
          {caption.length}/{MAX_SPARK_CAPTION_LENGTH}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-2.5 text-[13px] text-red-200"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handlePublish()}
        disabled={!selectedFile || !metadata || inspecting || submitting}
        className="w-full rounded-full bg-[#9333EA] py-3 text-[15px] font-semibold text-white transition hover:bg-[#7C3AED] disabled:cursor-not-allowed disabled:opacity-40 sm:py-4 sm:text-[18px]"
      >
        {submitting
          ? submitPhase === "uploading"
            ? uploadingLabel
            : "Publicando Spark..."
          : submitLabel}
      </button>
    </div>
  );
}

export function CreateSparkModal({
  roomId,
  sequenceId,
  onClose,
  onPublished,
}: {
  onClose: () => void;
  roomId?: string;
  sequenceId?: string;
  onPublished: (spark: SparkItem) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const destination = sequenceId ? "a sequência" : roomId ? "a sala" : null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={destination ? `Enviar vídeo para ${destination}` : "Publicar Spark"}
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto px-4 py-4 sm:items-center"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" />
      <div
        className="relative my-auto max-h-[calc(100dvh-2rem)] w-full max-w-[620px] overflow-y-auto rounded-[28px] border border-white/[0.16] bg-[radial-gradient(circle_at_top_left,rgba(70,80,115,0.32),transparent_42%),linear-gradient(145deg,rgba(29,35,52,0.98),rgba(17,20,34,0.98))] p-5 shadow-[0_28px_80px_rgba(0,0,0,.55)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#A855F7]/30 bg-[#A855F7]/15 text-[#C084FC]">
              <SparkBoltIcon s={20} />
            </span>
            <h2 className="text-[22px] font-bold tracking-tight text-white sm:text-[26px]">
              {destination ? `Enviar Spark para ${destination}` : "Publicar Spark"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            disabled={submitting}
            onClick={onClose}
            className="rounded-full p-2 text-white/45 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <CloseIcon s={22} />
          </button>
        </div>

        <CreateSparkForm
          roomId={sequenceId ?? roomId}
          submitLabel={destination ? `Enviar para ${destination}` : undefined}
          onPublished={onPublished}
          onSubmittingChange={setSubmitting}
        />
      </div>
    </div>
  );
}
