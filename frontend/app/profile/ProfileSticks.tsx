"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "../components/ui-icons";
import { readJsonResponse } from "../lib/api-error";
import { secondaryAction, StickerImage, type Pack } from "../sticks/stick-editors";

type PackPage = {
  packs: { id: string; title: string; count: number; coverUrl?: string }[];
  nextOffset: number | null;
};

async function readSticks<T>(path: string, signal: AbortSignal, message: string) {
  return readJsonResponse<T>(await fetch(path, { signal, cache: "no-store" }), message);
}

export function ProfileSticks({ ownerId }: { ownerId: string }) {
  const [page, setPage] = useState<PackPage>({ packs: [], nextOffset: null });
  const [request, setRequest] = useState({ offset: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { nextOffset } = page;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ ownerId, offset: String(request.offset) });
    void readSticks<PackPage>(`/api/sticks?${params}`, controller.signal, "Não foi possível carregar os pacotes.")
      .then((result) => {
        if (controller.signal.aborted) return;
        setPage((current) => request.offset === 0 ? result : {
          packs: [...current.packs, ...result.packs.filter(({ id }) => !current.packs.some((pack) => pack.id === id))],
          nextOffset: result.nextOffset,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Não foi possível carregar os pacotes.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ownerId, request]);

  function loadPage(offset: number) {
    setError("");
    setLoading(true);
    setRequest({ offset });
  }

  return (
    <section aria-label="Sticks do perfil" className="space-y-4 pt-4">
      {selected ? <ProfileStickPack ownerId={ownerId} id={selected} back={() => setSelected(null)} /> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {page.packs.map((pack) => (
            <button key={pack.id} type="button" onClick={() => setSelected(pack.id)}
              aria-label={pack.title} className="min-w-0 rounded-2xl border border-white/10 bg-[#16131b] p-3 text-left hover:border-violet-500">
              {pack.coverUrl && <div className="mb-2 aspect-[4/3] overflow-hidden rounded-xl bg-violet-500/10">
                <StickerImage sticker={{ id: pack.id, mediaUrl: pack.coverUrl }} />
              </div>}
              <span className="block truncate font-semibold">{pack.title}</span>
              <span className="text-xs text-white/65">{pack.count} {pack.count === 1 ? "figurinha" : "figurinhas"}</span>
            </button>
          ))}
        </div>
        {loading ? <p role="status" className="text-sm text-white/65">Carregando pacotes…</p>
          : error ? <p role="alert" className="text-sm text-red-300">{error}{" "}
            <button type="button" className="underline" onClick={() => loadPage(request.offset)}>Tentar novamente</button>
          </p>
          : page.packs.length === 0 ? <p className="py-4 text-center text-sm text-white/65">Nenhuma figurinha publicada.</p>
          : nextOffset !== null && <button type="button" className={secondaryAction}
            onClick={() => loadPage(nextOffset)}>Carregar mais</button>}
      </>}
    </section>
  );
}

function ProfileStickPack({ ownerId, id, back }: { ownerId: string; id: string; back: () => void }) {
  const [pack, setPack] = useState<Pack | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ ownerId });
    void readSticks<{ pack: Pack }>(`/api/sticks/${encodeURIComponent(id)}?${params}`, controller.signal, "Pacote indisponível.")
      .then((result) => {
        if (!controller.signal.aborted) setPack(result.pack);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Não foi possível abrir este pacote.");
      });
    return () => controller.abort();
  }, [id, ownerId]);

  return (
    <>
      <button type="button" className="flex min-h-11 items-center gap-2 text-sm text-white/80 hover:text-white" onClick={back}>
        <ArrowLeftIcon s={18} /> Voltar aos pacotes
      </button>
      {pack ? <>
        <h2 className="break-words text-xl font-semibold">{pack.title}</h2>
        {pack.description && <p className="break-words text-sm text-white/70">{pack.description}</p>}
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {pack.stickers.map((sticker, index) => (
            <div key={sticker.id} className="aspect-square rounded-xl bg-white/5 p-2">
              <StickerImage sticker={sticker} alt={`Figurinha ${index + 1} de ${pack.title}`} />
            </div>
          ))}
        </div>
        <Link className={`${secondaryAction} inline-flex`} href={`/sticks?${new URLSearchParams({ pack: pack.id })}`}>Abrir em Sticks</Link>
      </> : error ? <p role="alert" className="text-sm text-red-300">{error}</p>
        : <p role="status" className="text-sm text-white/65">Carregando figurinhas…</p>}
    </>
  );
}
