"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "../sparks/juntos/room-ui";
import { cropSticker } from "./sticker-files";

export const primaryAction = "rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50";
export const secondaryAction = "rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50";
const input = "w-full rounded-xl border border-white/15 bg-white/[0.05] p-3 text-base focus-visible:outline-purple-400";

export type Sticker = { id: string; mediaUrl: string; title?: string };
export type Pack = {
  id: string; title: string; description: string; creator?: string;
  isOwner: boolean; isPublic: boolean; stickers: Sticker[];
};

export function StickerImage({ sticker, alt = "" }: { sticker: Sticker; alt?: string }) {
  return <img src={sticker.mediaUrl} alt={alt} loading="lazy" decoding="async" className="size-full object-contain" />;
}

export function StickerEditor({ close, save }: { close: () => void; save: (source: string) => Promise<void> }) {
  const [source, setSource] = useState("");
  const [caption, setCaption] = useState("");
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);

  useEffect(() => {
    if (!source) return;
    return () => URL.revokeObjectURL(source);
  }, [source]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    void cropSticker(source, caption, zoom, horizontal, vertical).then((image) => {
      if (!cancelled) setPreview(image);
    }, (cause: Error) => {
      if (!cancelled) setError(cause.message);
    });
    return () => { cancelled = true; };
  }, [source, caption, zoom, horizontal, vertical]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!source || active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const image = await cropSticker(source, caption, zoom, horizontal, vertical);
      if (image.length > 700_000) throw new Error("A figurinha ficou acima de 512 KB.");
      await save(image);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a figurinha.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog title="Criar figurinha" close={() => { if (!busy) close(); }}>
      <form className="space-y-3" onSubmit={submit}>
        <label className="block text-sm">Escolher imagem
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className={input + " mt-1"}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              setError("");
              if (file.size > 10 * 1024 * 1024) { setError("A imagem pode ter até 10 MB."); return; }
              setPreview("");
              setSource(URL.createObjectURL(file));
            }} />
        </label>
        {source && <>
          {preview && <img src={preview} alt="Prévia da figurinha" className="mx-auto aspect-square w-44 rounded-xl bg-white/10 object-contain" />}
          <label className="block text-sm">Texto <input maxLength={32} className={input + " mt-1"} value={caption} onChange={(event) => setCaption(event.target.value)} /></label>
          <label className="block text-sm">Zoom <input className="block w-full accent-violet-400" type="range" min={1} max={3} step={0.05} value={zoom} onChange={(event) => setZoom(event.target.valueAsNumber)} /></label>
          <details className="text-sm">
            <summary className="cursor-pointer py-1">Posição do recorte</summary>
            <label className="block">Horizontal <input className="block w-full accent-violet-400" type="range" min={0} max={100} value={horizontal} onChange={(event) => setHorizontal(event.target.valueAsNumber)} /></label>
            <label className="block">Vertical <input className="block w-full accent-violet-400" type="range" min={0} max={100} value={vertical} onChange={(event) => setVertical(event.target.valueAsNumber)} /></label>
          </details>
        </>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={!preview || busy} className={primaryAction}>{busy ? "Salvando…" : "Salvar na coleção"}</button>
      </form>
    </Dialog>
  );
}

export function PackEditor({ pack, stickers, close, save }: {
  pack?: Pack; stickers: Sticker[]; close: () => void;
  save: (draft: { title: string; description: string; isPublic: boolean; stickerIds: string[] }) => Promise<void>;
}) {
  const [title, setTitle] = useState(pack?.title ?? "");
  const [description, setDescription] = useState(pack?.description ?? "");
  const [isPublic, setIsPublic] = useState(pack?.isPublic ?? false);
  const [stickerIds, setStickerIds] = useState(pack?.stickers.map(({ id }) => id) ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const eligible = stickers.filter(({ mediaUrl }) =>
    mediaUrl.length <= 700_000 && /^data:image\/(png|jpeg|gif|webp);base64,/.test(mediaUrl));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !stickerIds.length) return;
    setBusy(true);
    setError("");
    try {
      await save({ title: title.trim(), description: description.trim(), isPublic, stickerIds });
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o pacote.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={pack ? "Editar pacote" : "Criar pacote"} close={() => { if (!busy) close(); }}>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block text-sm">Nome do pacote
          <input required maxLength={60} className={input + " mt-1"} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="block text-sm">Descrição
          <textarea rows={2} maxLength={240} className={input + " mt-1"} value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} className="accent-violet-500" />Publicar em Explorar</label>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Figurinhas selecionadas ({stickerIds.length}/12)</legend>
          {eligible.length ? <div className="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto">
            {eligible.map((sticker, index) => {
              const selected = stickerIds.includes(sticker.id);
              return <button key={sticker.id} type="button" aria-label={"Figurinha " + (index + 1)} aria-pressed={selected}
                disabled={!selected && stickerIds.length >= 12}
                onClick={() => setStickerIds((current) => selected ? current.filter((id) => id !== sticker.id) : [...current, sticker.id])}
                className="aspect-square rounded-xl border border-white/10 bg-black/30 p-1 aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20 disabled:opacity-40">
                <StickerImage sticker={sticker} />
              </button>;
            })}
          </div> : <p className="text-sm text-white/65">Importe ou crie figurinhas de até 512 KB para montar seu pacote.</p>}
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={busy || !title.trim() || !stickerIds.length} className={primaryAction}>{busy ? "Salvando…" : "Salvar pacote"}</button>
      </form>
    </Dialog>
  );
}
