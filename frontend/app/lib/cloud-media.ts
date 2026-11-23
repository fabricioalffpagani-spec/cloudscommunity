export type CloudMediaKind = "IMAGE" | "VIDEO";

export type CloudMedia = {
  id: string;
  kind: CloudMediaKind;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
};

export type CloudMediaMetadata = {
  width?: number;
  height?: number;
  durationMs?: number;
};

export const ALLOWED_CLOUD_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_CLOUD_VIDEO_MIME_TYPES = ["video/mp4"] as const;

export const MAX_CLOUD_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_CLOUD_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

export function validateCloudImageFile(file: File): string | null {
  const normalizedType = file.type.trim().toLowerCase();
  if (
    !(ALLOWED_CLOUD_IMAGE_MIME_TYPES as readonly string[]).includes(
      normalizedType,
    )
  ) {
    return "Formato não suportado. Selecione uma imagem JPEG, PNG ou WebP.";
  }

  if (file.size <= 0) {
    return "O arquivo selecionado está vazio.";
  }

  if (file.size > MAX_CLOUD_IMAGE_BYTES) {
    return "A imagem excede o limite máximo de 10 MB.";
  }

  return null;
}

export function validateCloudVideoFile(file: File): string | null {
  const normalizedType = file.type.trim().toLowerCase();
  if (
    !(ALLOWED_CLOUD_VIDEO_MIME_TYPES as readonly string[]).includes(
      normalizedType,
    )
  ) {
    return "Formato de vídeo não suportado. Selecione um arquivo MP4 (video/mp4).";
  }

  if (file.size <= 0) {
    return "O arquivo selecionado está vazio.";
  }

  if (file.size > MAX_CLOUD_VIDEO_BYTES) {
    return "O vídeo excede o limite máximo de 100 MB.";
  }

  return null;
}

export function validateCloudMediaFile(
  file: File,
  kind: CloudMediaKind,
): string | null {
  return kind === "VIDEO"
    ? validateCloudVideoFile(file)
    : validateCloudImageFile(file);
}

export function formatMediaDuration(durationMs?: number | null): string | null {
  if (!durationMs || durationMs <= 0) return null;
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function readImageDimensions(
  file: File,
): Promise<{ width?: number; height?: number }> {
  if (typeof window === "undefined" || typeof URL === "undefined") {
    return Promise.resolve({});
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };

    img.onload = () => {
      const width =
        Number.isInteger(img.naturalWidth) && img.naturalWidth > 0
          ? img.naturalWidth
          : undefined;
      const height =
        Number.isInteger(img.naturalHeight) && img.naturalHeight > 0
          ? img.naturalHeight
          : undefined;
      cleanup();
      resolve({ width, height });
    };

    img.onerror = () => {
      cleanup();
      resolve({});
    };

    img.src = objectUrl;
  });
}

export function readVideoMetadata(file: File): Promise<CloudMediaMetadata> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof URL === "undefined"
  ) {
    return Promise.resolve({});
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (metadata: CloudMediaMetadata) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(metadata);
    };

    const timer = window.setTimeout(() => finish({}), 8000);

    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    video.onloadedmetadata = () => {
      const width =
        Number.isInteger(video.videoWidth) && video.videoWidth > 0
          ? video.videoWidth
          : undefined;
      const height =
        Number.isInteger(video.videoHeight) && video.videoHeight > 0
          ? video.videoHeight
          : undefined;
      const durationMs =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration * 1000)
          : undefined;
      finish({ width, height, durationMs });
    };

    video.onerror = () => finish({});
    video.src = objectUrl;
  });
}

type PresignResponse = {
  ok?: boolean;
  mediaId?: string;
  uploadUrl?: string;
  publicUrl?: string;
  storageKey?: string;
  expiresAt?: string;
  message?: string;
};

export function putFileToSignedUrl(
  uploadUrl: string,
  file: File,
  contentType: string,
  kind: CloudMediaKind,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const mediaLabel = kind === "VIDEO" ? "do vídeo" : "da imagem";

  if (typeof XMLHttpRequest === "undefined") {
    return fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
      },
      credentials: "omit",
      body: file,
    })
      .catch(() => {
        throw new Error(
          `Falha de conexão ao enviar o arquivo ${mediaLabel} para o armazenamento. Verifique sua rede e tente novamente.`,
        );
      })
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            `Não foi possível concluir o envio ${mediaLabel} para o armazenamento. Tente novamente.`,
          );
        }
        onProgress?.(100);
      });
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.withCredentials = false;
    xhr.setRequestHeader("Content-Type", contentType);

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(
            100,
            Math.max(0, Math.round((event.loaded / event.total) * 100)),
          );
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(
          new Error(
            `Não foi possível concluir o envio ${mediaLabel} para o armazenamento. Tente novamente.`,
          ),
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          `Falha de conexão ao enviar o arquivo ${mediaLabel} para o armazenamento. Verifique sua rede e tente novamente.`,
        ),
      );
    };

    xhr.onabort = () => {
      reject(new Error(`Envio ${mediaLabel} cancelado.`));
    };

    xhr.send(file);
  });
}

export async function uploadCloudMedia({
  file,
  kind,
  metadata,
  onProgress,
}: {
  file: File;
  kind: CloudMediaKind;
  metadata?: CloudMediaMetadata | null;
  onProgress?: (percent: number) => void;
}): Promise<{ mediaId: string; publicUrl: string }> {
  const validationError = validateCloudMediaFile(file, kind);
  if (validationError) {
    throw new Error(validationError);
  }

  const contentType = file.type.trim().toLowerCase();
  const mediaLabel = kind === "VIDEO" ? "do vídeo" : "da imagem";

  const presignResponse = await fetch("/api/clouds/media/presign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      kind,
      mimeType: contentType,
      sizeBytes: file.size,
      ...(metadata?.width ? { width: metadata.width } : {}),
      ...(metadata?.height ? { height: metadata.height } : {}),
      ...(metadata?.durationMs ? { durationMs: metadata.durationMs } : {}),
    }),
  });

  const presignPayload = (await presignResponse
    .json()
    .catch(() => null)) as PresignResponse | null;

  if (
    !presignResponse.ok ||
    !presignPayload?.mediaId ||
    !presignPayload.uploadUrl
  ) {
    throw new Error(
      presignPayload?.message ??
        `Não foi possível preparar o envio ${mediaLabel}. Tente novamente.`,
    );
  }

  onProgress?.(0);
  await putFileToSignedUrl(
    presignPayload.uploadUrl,
    file,
    contentType,
    kind,
    onProgress,
  );

  return {
    mediaId: presignPayload.mediaId,
    publicUrl: presignPayload.publicUrl ?? "",
  };
}

export async function uploadCloudImage(
  file: File,
  dimensions?: { width?: number; height?: number } | null,
  onProgress?: (percent: number) => void,
): Promise<{ mediaId: string; publicUrl: string }> {
  return uploadCloudMedia({
    file,
    kind: "IMAGE",
    metadata: dimensions,
    onProgress,
  });
}
