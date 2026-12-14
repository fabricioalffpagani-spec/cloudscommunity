import { putFileToSignedUrl, readVideoMetadata } from "./cloud-media";

export type SparkAuthor = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type SparkMedia = {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationMs: number;
};

export type SparkItem = {
  id: string;
  caption: string | null;
  createdAt: string;
  author: SparkAuthor;
  media: SparkMedia;
  hypesCount: number;
  commentsCount?: number;
  sharesCount?: number;
  isHypedByMe: boolean;
};

export type ListSparksResponse = {
  ok?: boolean;
  sparks?: SparkItem[];
  nextCursor?: string | null;
  hasMore?: boolean;
  message?: string;
};

export type SparkVideoMetadata = {
  width?: number;
  height?: number;
  durationMs?: number;
};

export const ALLOWED_SPARK_MIME_TYPE = "video/mp4";
export const MAX_SPARK_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_SPARK_TRIM_SOURCE_BYTES = 500 * 1024 * 1024; // 500 MB cap for client-side trim source
export const MAX_SPARK_DURATION_MS = 60_500; // 60s + 0.5s tolerance
export const MAX_SPARK_CLIP_SECONDS = 60;
export const MIN_SPARK_CLIP_SECONDS = 1;
export const MIN_SPARK_ASPECT_RATIO = 0.52;
export const MAX_SPARK_ASPECT_RATIO = 0.61;
export const MAX_SPARK_CAPTION_LENGTH = 500;

export function formatSparkHandle(username?: string | null): string {
  const clean = (username ?? "").trim().replace(/^@+/, "");
  return clean ? `@${clean}` : "@user";
}

export function formatClipTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function validateSparkVideoFormat(file: File): string | null {
  const normalizedType = file.type.trim().toLowerCase();
  if (normalizedType !== ALLOWED_SPARK_MIME_TYPE) {
    return "Formato não suportado. Sparks aceitam apenas vídeos MP4 (video/mp4).";
  }

  if (file.size <= 0) {
    return "O arquivo selecionado está vazio.";
  }

  return null;
}

export function validateSparkVideoFile(file: File): string | null {
  const formatError = validateSparkVideoFormat(file);
  if (formatError) return formatError;

  if (file.size > MAX_SPARK_VIDEO_BYTES) {
    return "O vídeo excede o limite máximo de 100 MB.";
  }

  return null;
}

export function validateSparkVideoDimensions(
  metadata: SparkVideoMetadata,
): string | null {
  const { width, height, durationMs } = metadata;

  if (
    typeof width !== "number" ||
    !Number.isInteger(width) ||
    width <= 0 ||
    typeof height !== "number" ||
    !Number.isInteger(height) ||
    height <= 0
  ) {
    return "Não foi possível ler as dimensões do vídeo. Escolha um arquivo MP4 válido.";
  }

  if (
    typeof durationMs !== "number" ||
    !Number.isInteger(durationMs) ||
    durationMs <= 0
  ) {
    return "Não foi possível ler a duração do vídeo. Escolha um arquivo MP4 válido.";
  }

  return null;
}

export function validateSparkVideoMetadata(
  metadata: SparkVideoMetadata,
): string | null {
  const dimensionError = validateSparkVideoDimensions(metadata);
  if (dimensionError) return dimensionError;

  if ((metadata.durationMs ?? 0) > MAX_SPARK_DURATION_MS) {
    return "O Spark deve ter no máximo 1 minuto (60 segundos).";
  }

  return null;
}

export async function inspectSparkVideo(file: File): Promise<{
  metadata?: { width: number; height: number; durationMs: number };
  needsTrim?: boolean;
  error?: string;
}> {
  const formatError = validateSparkVideoFormat(file);
  if (formatError) {
    return { error: formatError };
  }

  const rawMetadata = await readVideoMetadata(file);
  const dimensionError = validateSparkVideoDimensions(rawMetadata);
  if (dimensionError) {
    return { error: dimensionError };
  }

  const metadata = {
    width: rawMetadata.width!,
    height: rawMetadata.height!,
    durationMs: rawMetadata.durationMs!,
  };

  if (metadata.durationMs > MAX_SPARK_DURATION_MS) {
    if (file.size > MAX_SPARK_TRIM_SOURCE_BYTES) {
      return {
        error:
          "O vídeo original excede 500 MB e não pode ser recortado no navegador. Use um arquivo menor.",
      };
    }
    return { metadata, needsTrim: true };
  }

  const sizeError = validateSparkVideoFile(file);
  if (sizeError) {
    return { error: sizeError };
  }

  return { metadata, needsTrim: false };
}

type PresignSparkResponse = {
  ok?: boolean;
  mediaId?: string;
  uploadUrl?: string;
  publicUrl?: string;
  storageKey?: string;
  expiresAt?: string;
  message?: string;
};

type CreateSparkResponse = {
  ok?: boolean;
  spark?: SparkItem;
  message?: string;
};

export async function publishSpark({
  roomId,
  file,
  metadata,
  caption,
  onStageChange,
  onUploadProgress,
}: {
  file: File;
  metadata: { width: number; height: number; durationMs: number };
  caption?: string;
  roomId?: string;
  onStageChange?: (stage: "uploading" | "publishing") => void;
  onUploadProgress?: (percent: number) => void;
}): Promise<SparkItem> {
  const fileError = validateSparkVideoFile(file);
  if (fileError) throw new Error(fileError);

  const metadataError = validateSparkVideoMetadata(metadata);
  if (metadataError) throw new Error(metadataError);

  const normalizedCaption = (caption ?? "").trim();
  if (normalizedCaption.length > MAX_SPARK_CAPTION_LENGTH) {
    throw new Error(
      `A legenda pode ter no máximo ${MAX_SPARK_CAPTION_LENGTH} caracteres.`,
    );
  }

  const contentType = file.type.trim().toLowerCase();
  onStageChange?.("uploading");

  const presignResponse = await fetch("/api/sparks/media/presign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      mimeType: contentType,
      sizeBytes: file.size,
      width: metadata.width,
      height: metadata.height,
      durationMs: metadata.durationMs,
    }),
  });

  const presignPayload = (await presignResponse
    .json()
    .catch(() => null)) as PresignSparkResponse | null;

  if (
    !presignResponse.ok ||
    !presignPayload?.mediaId ||
    !presignPayload.uploadUrl
  ) {
    throw new Error(
      presignPayload?.message ??
        "Não foi possível preparar o envio do vídeo. Tente novamente.",
    );
  }

  onUploadProgress?.(0);
  await putFileToSignedUrl(
    presignPayload.uploadUrl,
    file,
    contentType,
    "VIDEO",
    onUploadProgress,
  );

  onStageChange?.("publishing");
  const createResponse = await fetch("/api/sparks", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      mediaId: presignPayload.mediaId,
      ...(roomId ? { roomId } : {}),
      ...(normalizedCaption ? { caption: normalizedCaption } : {}),
    }),
  });

  const createPayload = (await createResponse
    .json()
    .catch(() => null)) as CreateSparkResponse | null;

  if (!createResponse.ok || !createPayload?.spark) {
    throw new Error(
      createPayload?.message ??
        "Não foi possível publicar o Spark. Tente novamente.",
    );
  }

  return createPayload.spark;
}
