import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { readVideoMetadata } from "./cloud-media";
import {
  MAX_SPARK_CLIP_SECONDS,
  MAX_SPARK_DURATION_MS,
  MAX_SPARK_VIDEO_BYTES,
  MIN_SPARK_CLIP_SECONDS,
} from "./sparks";

const FFMPEG_CORE_VERSION = "0.12.9";
const FFMPEG_SINGLE_THREAD_BASES = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
] as const;

let ffmpegSingletonPromise: Promise<FFmpeg> | null = null;
let trimRunCounter = 0;

export function clampTrimWindow(
  rawStart: number,
  rawEnd: number,
  totalDurationSeconds: number,
  changedHandle: "start" | "end",
): { startSeconds: number; endSeconds: number } {
  const total = Math.max(MIN_SPARK_CLIP_SECONDS, totalDurationSeconds);
  const maxSpan = Math.min(MAX_SPARK_CLIP_SECONDS, total);

  let start = Math.max(0, Math.min(rawStart, total - MIN_SPARK_CLIP_SECONDS));
  let end = Math.max(MIN_SPARK_CLIP_SECONDS, Math.min(rawEnd, total));

  if (changedHandle === "start") {
    if (end - start < MIN_SPARK_CLIP_SECONDS) {
      end = Math.min(total, start + MIN_SPARK_CLIP_SECONDS);
      start = Math.max(0, end - MIN_SPARK_CLIP_SECONDS);
    }
    if (end - start > maxSpan) {
      end = Math.min(total, start + maxSpan);
    }
  } else {
    if (end - start < MIN_SPARK_CLIP_SECONDS) {
      start = Math.max(0, end - MIN_SPARK_CLIP_SECONDS);
      end = Math.min(total, start + MIN_SPARK_CLIP_SECONDS);
    }
    if (end - start > maxSpan) {
      start = Math.max(0, end - maxSpan);
    }
  }

  return {
    startSeconds: Number(start.toFixed(2)),
    endSeconds: Number(end.toFixed(2)),
  };
}

async function getFfmpegSingleton(): Promise<FFmpeg> {
  if (typeof window === "undefined") {
    throw new Error("O recorte de vídeo está disponível apenas no navegador.");
  }

  if (ffmpegSingletonPromise) {
    return ffmpegSingletonPromise;
  }

  ffmpegSingletonPromise = (async () => {
    const [{ FFmpeg: FFmpegClass }, { toBlobURL }] = await Promise.all([
      import("@ffmpeg/ffmpeg"),
      import("@ffmpeg/util"),
    ]);

    const ffmpeg = new FFmpegClass();
    let lastError: unknown = null;

    for (const baseUrl of FFMPEG_SINGLE_THREAD_BASES) {
      try {
        const [coreURL, wasmURL] = await Promise.all([
          toBlobURL(`${baseUrl}/ffmpeg-core.js`, "text/javascript"),
          toBlobURL(`${baseUrl}/ffmpeg-core.wasm`, "application/wasm"),
        ]);

        // Single-thread core only (no workerURL / SharedArrayBuffer / COOP-COEP needed).
        await ffmpeg.load({ coreURL, wasmURL });
        return ffmpeg;
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error(
      `Não foi possível carregar o editor de vídeo no navegador. Verifique sua conexão e tente novamente.${
        lastError instanceof Error ? ` (${lastError.message})` : ""
      }`,
    );
  })().catch((err) => {
    ffmpegSingletonPromise = null;
    throw err;
  });

  return ffmpegSingletonPromise;
}

function buildTrimmedFileName(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, "").trim() || "spark";
  return `${base}-recorte.mp4`;
}

function toCleanArrayBuffer(data: Uint8Array | string): ArrayBuffer {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function trimSparkVideo(
  file: File,
  startSeconds: number,
  endSeconds: number,
  onProgress?: (percent: number) => void,
): Promise<File> {
  const safeStart = Math.max(0, Number.isFinite(startSeconds) ? startSeconds : 0);
  const rawDuration = endSeconds - safeStart;
  if (!Number.isFinite(rawDuration) || rawDuration < MIN_SPARK_CLIP_SECONDS) {
    throw new Error("Selecione um trecho de pelo menos 1 segundo.");
  }

  let targetDuration = Math.min(MAX_SPARK_CLIP_SECONDS, rawDuration);
  onProgress?.(5);

  const ffmpeg = await getFfmpegSingleton();
  const { fetchFile } = await import("@ffmpeg/util");

  const runId = `${Date.now()}_${++trimRunCounter}`;
  const inputName = `spark_in_${runId}.mp4`;
  const outputName = `spark_out_${runId}.mp4`;
  const trimmedName = buildTrimmedFileName(file.name);

  const progressHandler = ({ progress }: { progress: number }) => {
    if (typeof progress === "number" && Number.isFinite(progress)) {
      const scaled = Math.min(95, Math.max(15, Math.round(15 + progress * 80)));
      onProgress?.(scaled);
    }
  };

  ffmpeg.on("progress", progressHandler);

  try {
    onProgress?.(12);
    await ffmpeg.writeFile(inputName, await fetchFile(file));

    let finalFile: File | null = null;
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const exitCode = await ffmpeg.exec([
        "-ss",
        safeStart.toFixed(3),
        "-i",
        inputName,
        "-t",
        targetDuration.toFixed(3),
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        outputName,
      ]);

      if (exitCode !== 0) {
        throw new Error(
          "Não foi possível recortar este vídeo MP4. Tente outro trecho ou arquivo.",
        );
      }

      const rawOutput = await ffmpeg.readFile(outputName);
      const candidate = new File([toCleanArrayBuffer(rawOutput)], trimmedName, {
        type: "video/mp4",
      });

      await ffmpeg.deleteFile(outputName).catch(() => undefined);

      if (candidate.size <= 0) {
        throw new Error(
          "O recorte gerou um arquivo vazio. Tente selecionar outro trecho.",
        );
      }

      const meta = await readVideoMetadata(candidate);
      if (!meta.durationMs || meta.durationMs <= MAX_SPARK_DURATION_MS) {
        finalFile = candidate;
        break;
      }

      // Keyframe snapping with `-c copy` can overshoot 60s slightly; back off `-t` and retry.
      const overshootSeconds = (meta.durationMs - 59_200) / 1000;
      const backoffSeconds = Math.max(1.5, overshootSeconds);
      const nextDuration = targetDuration - backoffSeconds;

      if (nextDuration < MIN_SPARK_CLIP_SECONDS || attempt === maxAttempts - 1) {
        throw new Error(
          "Devido aos quadros-chave deste MP4, o trecho recortado ficou acima de 60 segundos. Selecione um intervalo um pouco menor (ex.: até 55s).",
        );
      }

      targetDuration = nextDuration;
    }

    if (!finalFile) {
      throw new Error("Não foi possível concluir o recorte do vídeo.");
    }

    if (finalFile.size > MAX_SPARK_VIDEO_BYTES) {
      throw new Error(
        "O trecho recortado ainda excede 100 MB. Selecione um trecho mais curto.",
      );
    }

    onProgress?.(100);
    return finalFile;
  } finally {
    ffmpeg.off("progress", progressHandler);
    await ffmpeg.deleteFile(inputName).catch(() => undefined);
    await ffmpeg.deleteFile(outputName).catch(() => undefined);
  }
}
