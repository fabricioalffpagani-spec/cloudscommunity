import { unzipSync, zipSync } from "fflate";

const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export function imageType(filename: string) {
  return MIME_BY_EXTENSION[filename.split(".").pop()?.toLowerCase() ?? ""];
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    image.src = url;
  });
}

function toDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

export async function importedStickers(file: File): Promise<File[]> {
  if (!file.name.toLowerCase().endsWith(".zip")) return [file];
  if (file.size > MAX_ARCHIVE_BYTES) throw new Error("O pacote ZIP pode ter até 8 MB.");

  let accepted = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (!imageType(entry.name) || entry.name.startsWith("__MACOSX/") || entry.originalSize > MAX_IMAGE_BYTES) return false;
      if (++accepted > 12) throw new Error("Importe até 12 figurinhas por pacote ZIP.");
      return true;
    },
  });
  const stickers = Object.entries(entries).map(([path, data]) => {
    const name = path.split(/[\\/]/).pop() || "sticker";
    return new File([new Uint8Array(data)], name, { type: imageType(name) });
  });
  if (!stickers.length) throw new Error("O ZIP não contém figurinhas compatíveis de até 512 KB.");
  return stickers;
}

export async function importSticker(file: File) {
  const type = imageType(file.name);
  if (!type || !file.size || file.size > MAX_IMAGE_BYTES) {
    throw new Error("Use PNG, JPEG, GIF ou WebP de até 512 KB por figurinha.");
  }
  const dataUrl = await toDataUrl(new Blob([file], { type }));
  await loadImage(dataUrl);
  return dataUrl;
}

export async function cropSticker(url: string, caption: string, zoom: number, x: number, y: number) {
  const image = await loadImage(url);
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não conseguiu criar a figurinha.");

  const scale = zoom * Math.max(size / image.width, size / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  ctx.drawImage(image, (size - width) * x / 100, (size - height) * y / 100, width, height);
  const text = caption.trim();
  if (text) {
    ctx.font = "bold 52px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineWidth = 8;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#000";
    ctx.fillStyle = "#fff";
    ctx.strokeText(text, size / 2, size - 28, size - 38);
    ctx.fillText(text, size / 2, size - 28, size - 38);
  }
  return canvas.toDataURL("image/webp", 0.86);
}

export async function stickerFile(mediaUrl: string, filename: string) {
  const response = await fetch(mediaUrl);
  if (!response.ok) throw new Error("Não foi possível baixar a figurinha.");
  let blob = await response.blob();
  if (mediaUrl.startsWith("/api/stickers/system/") && blob.type.startsWith("image/svg+xml")) {
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível preparar a figurinha.");
      ctx.drawImage(image, 0, 0, 512, 512);
      blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível preparar a figurinha.")), "image/png"));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const extension = Object.keys(MIME_BY_EXTENSION).find((key) => MIME_BY_EXTENSION[key] === blob.type);
  if (!extension) throw new Error("Esta figurinha não tem um formato de imagem compatível.");
  return new File([blob], filename + "." + extension, { type: blob.type });
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function downloadPack(title: string, stickers: { mediaUrl: string }[]) {
  const files = await Promise.all(stickers.map((sticker, index) => stickerFile(sticker.mediaUrl, "stick-" + (index + 1))));
  const entries = await Promise.all(files.map(async (file) => [file.name, new Uint8Array(await file.arrayBuffer())] as const));
  const zip = zipSync(Object.fromEntries(entries), { level: 0 });
  const name = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "") || "sticks";
  downloadFile(new File([new Uint8Array(zip)], name + ".zip", { type: "application/zip" }));
}
