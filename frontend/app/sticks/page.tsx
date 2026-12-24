"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { recordStickerUse } from "../lib/sticker-usage";
import { officialStickerCollection, officialStickerThemes } from "../lib/official-sticker-collection";
import { useDesktopViewport } from "../lib/use-desktop-viewport";
import { MobileAppNav } from "../components/MobileAppChrome";
import { MobileProfileLink } from "../components/MobileProfileLink";
import { ArrowLeftIcon, PlusIcon, SearchIcon, StickerIcon } from "../components/ui-icons";
import { useSessionUser } from "../components/session-user";
import { readJsonResponse } from "../lib/api-error";
import { Dialog } from "../sparks/juntos/room-ui";
import { PackEditor, primaryAction, secondaryAction, StickerEditor, StickerImage, type Pack, type Sticker } from "./stick-editors";
import { downloadFile, downloadPack, importedStickers, importSticker, stickerFile } from "./sticker-files";

type Tab = "explore" | "official" | "collection" | "packs";
type PackCard = Omit<Pack, "stickers"> & { count: number; coverUrl?: string; previewIds?: string[] };
type Directory = { packs: PackCard[]; nextOffset: number | null };

async function api<T>(path: string, options?: RequestInit) {
  return readJsonResponse<T>(await fetch(path, { cache: "no-store", ...options }), "Não foi possível concluir a ação.");
}

function json(method: string, body: object): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

function SticksContent() {
  const { user } = useSessionUser();
  const memberId = user?.isGuest ? undefined : user?.id;
  const params = useSearchParams();
  const router = useRouter();
  const packId = params.get("pack");
  const mobilePreview = params.get("mobilePreview") === "1";
  const mobile = useDesktopViewport() === false || mobilePreview;
  const basePath = mobilePreview ? "/sticks?mobilePreview=1" : "/sticks";
  const packPath = (id: string) => basePath + (mobilePreview ? "&" : "?") + new URLSearchParams({ pack: id });
  const [tab, setTab] = useState<Tab>("explore");
  const activeTab = memberId || tab === "official" ? tab : "explore";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState(false);
  const [officialTheme, setOfficialTheme] = useState("");
  const [officialSearch, setOfficialSearch] = useState("");
  const [officialLimit, setOfficialLimit] = useState(24);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [pack, setPack] = useState<Pack | null>(null);
  const [library, setLibrary] = useState<{ owner: string; stickers: Sticker[] }>();
  const stickers = library?.owner === memberId ? library?.stickers ?? [] : [];
  const [selected, setSelected] = useState<Sticker | null>(null);
  const [editor, setEditor] = useState<"sticker" | "pack" | null>(null);
  const [confirmPackRemoval, setConfirmPackRemoval] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<"personal" | "official">("personal");
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [libraryError, setLibraryError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionLock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadLibrary = useCallback(async (signal?: AbortSignal) => {
    if (!memberId) return;
    const result = await api<{ stickers: Sticker[] }>("/api/stickers", { signal });
    if (!signal?.aborted) setLibrary({ owner: memberId, stickers: result.stickers });
  }, [memberId]);

  useEffect(() => {
    if (!editor && activeTab !== "collection" && activeTab !== "official") return;
    const controller = new AbortController();
    setLibraryError("");
    void loadLibrary(controller.signal).catch((error: Error) => {
      if (!controller.signal.aborted) setLibraryError(error.message);
    });
    return () => controller.abort();
  }, [activeTab, editor, loadLibrary]);

  const directoryParams = new URLSearchParams(activeTab === "packs" ? { mine: "1" } : { q: query });
  if (mobile) {
    directoryParams.set("previews", "1");
    if (activeTab === "explore" && gifs) directoryParams.set("gifs", "1");
  }
  const directoryUrl = "/api/sticks?" + directoryParams;
  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    if (packId) {
      setPack(null);
      void api<{ pack: Pack }>("/api/sticks/" + encodeURIComponent(packId), { signal: controller.signal })
        .then((result) => { if (!controller.signal.aborted) setPack(result.pack); })
        .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    } else if (activeTab === "explore" || activeTab === "packs") {
      setDirectory(null);
      void api<Directory>(directoryUrl, { signal: controller.signal })
        .then((result) => { if (!controller.signal.aborted) setDirectory(result); })
        .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    }
    return () => controller.abort();
  }, [activeTab, directoryUrl, memberId, packId, revision]);

  async function run(action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setNotice("");
    setActionError("");
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  async function saveSticker(mediaUrl: string) {
    return api<{ alreadySaved?: boolean }>("/api/stickers", json("POST", { mediaUrl }));
  }

  function savePack(id: string) {
    return run(async () => {
      const { count } = await api<{ count: number }>(`/api/sticks/${encodeURIComponent(id)}/save`, { method: "POST" });
      setNotice(count ? "Pacote salvo na coleção." : "Este pacote já está na sua coleção.");
      await loadLibrary();
    });
  }

  function importFiles(files: File[]) {
    void run(async () => {
      let saved = 0;
      let duplicates = 0;
      let failed = 0;
      let firstError = "";
      if (files.length > 12) throw new Error("Importe até 12 arquivos por vez.");
      for (const file of files) {
        try {
          for (const sticker of await importedStickers(file)) {
            try {
              const result = await saveSticker(await importSticker(sticker));
              if (result.alreadySaved) duplicates++;
              else saved++;
            } catch (error) {
              failed++;
              firstError ||= error instanceof Error ? error.message : "Figurinha inválida.";
            }
          }
        } catch (error) {
          failed++;
          firstError ||= error instanceof Error ? error.message : "Arquivo inválido.";
        }
      }
      if (saved || duplicates) {
        setLibraryFilter("personal");
        setTab("collection");
        setNotice(saved === 0 ? "As figurinhas já estão na coleção." : saved === 1 ? "Figurinha importada." : saved + " figurinhas importadas.");
        await loadLibrary();
      }
      if (failed) setActionError(firstError);
    });
  }

  function viewSticker(sticker: Sticker) {
    setActionError("");
    setNotice("");
    setSelected(sticker);
  }

  function exportSticker(sticker: Sticker, share = false) {
    void run(async () => {
      const file = await stickerFile(sticker.mediaUrl, "figurinha-clouds");
      if (share && typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; }
        catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
      }
      downloadFile(file);
    });
  }

  const activePack = pack?.id === packId ? pack : null;
  const official = (sticker: Sticker) => sticker.mediaUrl.startsWith("/api/stickers/system/");
  const visibleLibrary = stickers.filter((sticker) => official(sticker) === (libraryFilter === "official"));
  const officialMatches = activeTab === "official" ? officialStickerCollection.filter((sticker) => (!officialTheme || sticker.theme === officialTheme) && sticker.title.toLocaleLowerCase("pt-BR").includes(officialSearch.trim().toLocaleLowerCase("pt-BR"))) : [];
  const tabs: { id: Tab; label: string }[] = memberId
    ? [{ id: "explore", label: "Explorar" }, { id: "official", label: "Oficiais" }, { id: "collection", label: "Coleção" }, { id: "packs", label: "Meus pacotes" }]
    : [{ id: "explore", label: "Explorar" }, { id: "official", label: "Oficiais" }];
  const loginHref = "/login?returnTo=" + encodeURIComponent(packId ? packPath(packId) : basePath);
  const notices = <>{notice && <p role="status" className="text-sm text-violet-200">{notice}</p>}
    {actionError && <p role="alert" className="text-sm text-red-300">{actionError}</p>}</>;

  return (
    <div className="min-h-dvh bg-black text-white">
      <main className={`mx-auto px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] ${mobilePreview ? "max-w-[430px]" : "max-w-6xl md:px-8 md:pb-12 md:pt-8"}`}>
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {packId && <Link href={basePath} aria-label="Voltar para Sticks" className="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-white/10"><ArrowLeftIcon /></Link>}
            <h1 className="truncate text-3xl font-extrabold tracking-tight">{activePack?.title ?? "Sticks"}</h1>
          </div>
          <MobileProfileLink force={mobilePreview} />
        </header>

        {!selected && !confirmPackRemoval && (notice || actionError) && <div className={mobile ? "fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm space-y-1 rounded-xl border border-white/15 bg-[#191919] px-4 py-3 shadow-lg" : "mb-3 space-y-1"}>{notices}</div>}

        {!packId && <>
          <div className={`mb-4 grid grid-cols-2 gap-2 ${mobilePreview ? "" : "md:flex md:justify-end"}`}>
            {memberId ? <>
              <button type="button" className={primaryAction + " flex items-center justify-center gap-1.5"} onClick={() => setEditor("sticker")}><PlusIcon />Criar figurinha</button>
              <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={secondaryAction + " flex items-center justify-center gap-2"}>
                {mobile && <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" /></svg>}
                Importar
              </button>
              <input ref={fileInput} aria-label="Importar figurinhas" type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.zip" multiple hidden onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length) importFiles(files);
              }} />
            </> : <Link className={primaryAction + " col-span-2 text-center"} href={loginHref}>Entre para criar ou importar</Link>}
          </div>
          <nav aria-label="Abas de Sticks" className="mb-4 flex gap-2 border-b border-white/15">
            {tabs.map(({ id, label }) => <button key={id} type="button" aria-pressed={activeTab === id}
              onClick={() => { setTab(id); setActionError(""); setNotice(""); }}
              className="min-h-11 flex-1 border-b-2 border-transparent px-1 text-xs sm:text-sm text-white/65 aria-pressed:border-violet-400 aria-pressed:font-semibold aria-pressed:text-white">{label}</button>)}
          </nav>
        </>}

        {loadError && <p role="alert" className="mb-4 text-sm text-red-300">{loadError} <button type="button" onClick={() => setRevision((value) => value + 1)} className="underline">Tentar novamente</button></p>}
        {packId ? activePack ? <>
          <div className="mb-4 space-y-1">
            {activePack.creator && <p className="text-sm text-violet-300">@{activePack.creator}</p>}
            {activePack.description && <p className="break-words text-sm text-white/70">{activePack.description}</p>}
          </div>
          <div className="mb-5 flex flex-wrap gap-2">
            {activePack.stickers.length > 0 && <>
              {!activePack.isOwner && (memberId ? <button type="button" className={primaryAction} disabled={busy} onClick={() => void savePack(activePack.id)}>Salvar pacote</button> : <Link className={primaryAction} href={loginHref}>Entrar para salvar</Link>)}
              <button type="button" className={secondaryAction} disabled={busy} onClick={() => void run(() => downloadPack(activePack.title, activePack.stickers))}>Baixar ZIP</button>
            </>}
            {activePack.isPublic && <button type="button" className={secondaryAction} disabled={busy} onClick={() => void run(async () => {
              const url = new URL("/sticks?" + new URLSearchParams({ pack: activePack.id }), window.location.origin).href;
              if (navigator.share) {
                try { await navigator.share({ title: activePack.title, url }); return; }
                catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
              }
              await navigator.clipboard.writeText(url);
              setNotice("Link copiado.");
            })}>Compartilhar pacote</button>}
            {activePack.isOwner && <>
              <button type="button" className={secondaryAction} onClick={() => setEditor("pack")}>Editar pacote</button>
              <button type="button" className={secondaryAction + " text-red-300"} onClick={() => { setActionError(""); setNotice(""); setConfirmPackRemoval(true); }}>Excluir pacote</button>
            </>}
          </div>
          <StickerGrid stickers={activePack.stickers} select={viewSticker} />
          {!activePack.stickers.length && <p className="py-6 text-white/60">Este pacote está vazio.</p>}
        </> : !loadError && <p role="status">Carregando pacote…</p> : activeTab === "official" ? (
          <section aria-label="Catálogo oficial de figurinhas">
            <div className="mb-3 flex flex-wrap gap-2">
              <input type="search" aria-label="Buscar no catálogo oficial" placeholder="Buscar figurinhas oficiais" value={officialSearch} onChange={(event) => { setOfficialSearch(event.target.value); setOfficialLimit(24); }} className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2" />
              <select aria-label="Tema das figurinhas" value={officialTheme} onChange={(event) => { setOfficialTheme(event.target.value); setOfficialLimit(24); }} className="rounded-xl bg-[#222] p-2 text-sm">
                <option value="">Todos os temas</option>
                {officialStickerThemes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <p className="mb-3 text-sm text-white/75">{officialMatches.length} figurinhas oficiais</p>
            <StickerGrid stickers={officialMatches.slice(0, officialLimit)} select={viewSticker} />
            {officialMatches.length > officialLimit && <button type="button" className={secondaryAction + " mt-4"} onClick={() => setOfficialLimit((n) => n + 24)}>Ver mais figurinhas</button>}
          </section>
        ) : activeTab === "collection" ? <>
          <div className="mb-4 flex gap-2">
            <button type="button" aria-pressed={libraryFilter === "personal"} onClick={() => setLibraryFilter("personal")} className={secondaryAction + " aria-pressed:bg-white/10"}>Minhas figurinhas</button>
            <button type="button" aria-pressed={libraryFilter === "official"} onClick={() => setLibraryFilter("official")} className={secondaryAction + " aria-pressed:bg-white/10"}>Oficiais</button>
          </div>
          {libraryError ? <p role="alert" className="text-red-300">{libraryError}</p> : !library ? <p role="status">Carregando figurinhas…</p> : visibleLibrary.length ?
            <StickerGrid stickers={visibleLibrary} select={viewSticker} /> : <p className="py-6 text-white/65">Nenhuma figurinha nesta coleção.</p>}
        </> : <>
          {activeTab === "explore" ? <form onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }} className={mobile ? "mb-3 flex items-center rounded-full bg-white/10 px-2 focus-within:outline-2 focus-within:outline-violet-400" : "mb-4 flex items-center gap-2"}>
            <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); if (!event.target.value) setQuery(""); }}
              maxLength={60} aria-label={mobile ? "Buscar figurinhas e pacotes" : "Buscar pacotes"} placeholder={mobile ? "Buscar figurinhas e pacotes" : "Buscar pacotes"} className={mobile ? "min-w-0 flex-1 bg-transparent px-1 py-2.5 text-base outline-none" : "min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-base"} />
            <button type="submit" aria-label="Buscar" className={mobile ? "order-first grid size-9 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-violet-300" : "grid size-11 shrink-0 place-items-center rounded-xl bg-violet-600"}><SearchIcon s={21} /></button>
          </form> : <button type="button" className={primaryAction + " mb-4"} onClick={() => setEditor("pack")}>Criar pacote</button>}
          {mobile && activeTab === "explore" && (
            <div className="mb-4 flex gap-2" role="group" aria-label="Filtrar pacotes">
              <button type="button" aria-pressed={!gifs} onClick={() => setGifs(false)} className={secondaryAction + " rounded-full aria-pressed:border-violet-500 aria-pressed:bg-violet-700"}>Todos</button>
              <button type="button" aria-pressed={gifs} onClick={() => setGifs(true)} className={secondaryAction + " rounded-full aria-pressed:border-violet-500 aria-pressed:bg-violet-700"}>GIFs</button>
            </div>
          )}
          {directory ? <>
            {mobile && activeTab === "explore" && directory.packs.length > 0 && <h2 className="mb-2 text-lg font-bold">{query ? "Resultados da busca" : gifs ? "Pacotes com GIFs" : "Pacotes recentes"}</h2>}
            <div className={`grid grid-cols-2 gap-3 ${mobile ? "" : "md:grid-cols-3 xl:grid-cols-4"}`}>
              {directory.packs.map((item) => mobile ? (
                <article key={item.id} className="relative min-w-0 rounded-xl border border-white/[.07] bg-[#121212] p-2.5">
                  <Link href={packPath(item.id)} className="block rounded focus-visible:outline-2 focus-visible:outline-violet-300">
                    <div className={`mb-2 grid aspect-[4/3] min-w-0 place-items-center overflow-hidden rounded-md ${(item.previewIds?.length ?? 0) > 1 ? "grid-cols-2 grid-rows-2 gap-1" : ""}`}>
                      {item.previewIds?.length ? item.previewIds.map((id) => (
                        <div key={id} className="size-full min-h-0 min-w-0">
                          <StickerImage sticker={{ id, mediaUrl: `/api/sticks/${encodeURIComponent(item.id)}/preview/${encodeURIComponent(id)}` }} />
                        </div>
                      )) : item.coverUrl ? <StickerImage sticker={{ id: item.id, mediaUrl: item.coverUrl }} /> : <StickerIcon s={36} />}
                    </div>
                    <div className={item.count && !item.isOwner ? "pr-9" : ""}>
                      <h3 className="truncate text-sm font-bold">{item.title}</h3>
                      {item.creator && <p className="truncate text-xs text-white/75">@{item.creator}</p>}
                      {activeTab === "packs" && <p className="text-xs text-white/65">{item.count} {item.count === 1 ? "figurinha" : "figurinhas"} · {item.isPublic ? "Público" : "Privado"}</p>}
                    </div>
                  </Link>
                  {item.count > 0 && !item.isOwner && (memberId ? (
                    <button type="button" aria-label={`Salvar pacote ${item.title}`} title="Salvar pacote" disabled={busy} onClick={() => void savePack(item.id)} className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-lg bg-violet-700 hover:bg-violet-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:opacity-60"><PlusIcon /></button>
                  ) : (
                    <Link href={loginHref} aria-label={`Entre para salvar ${item.title}`} className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-lg bg-violet-700 focus-visible:outline-2 focus-visible:outline-violet-300"><PlusIcon /></Link>
                  ))}
                </article>
              ) : <Link key={item.id} href={packPath(item.id)} className="min-w-0 rounded-2xl border border-white/10 bg-[#16131b] p-3 hover:border-violet-500">
                <div className="mb-2 grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-violet-500/10 text-violet-300">
                  {item.coverUrl ? <StickerImage sticker={{ id: item.id, mediaUrl: item.coverUrl }} /> : <StickerIcon s={38} />}
                </div>
                <h2 className="truncate font-semibold">{item.title}</h2>
                {item.creator && <p className="truncate text-xs text-white/65">@{item.creator}</p>}
                <p className="mt-1 text-xs text-white/65">{item.count} {item.count === 1 ? "figurinha" : "figurinhas"}{activeTab === "packs" ? (item.isPublic ? " · Público" : " · Privado") : ""}</p>
              </Link>)}
            </div>
            {!directory.packs.length && <p className="py-6 text-center text-white/65">{activeTab === "packs" ? "Você ainda não criou pacotes." : "Nenhum pacote encontrado."}</p>}
            {directory.nextOffset !== null && <button type="button" disabled={busy} className={secondaryAction + " mt-4"} onClick={() => void run(async () => {
              const next = await api<Directory>(directoryUrl + "&offset=" + directory.nextOffset);
              setDirectory((current) => current ? { packs: [...current.packs, ...next.packs.filter((item) => !current.packs.some(({ id }) => id === item.id))], nextOffset: next.nextOffset } : next);
            })}>Carregar mais</button>}
          </> : !loadError && <p role="status">Carregando pacotes…</p>}
        </>}

        {editor === "sticker" && <StickerEditor close={() => setEditor(null)} save={async (image) => {
          await saveSticker(image);
          await loadLibrary();
          setTab("collection");
          setLibraryFilter("personal");
          setNotice("Figurinha criada e salva na coleção.");
        }} />}
        {editor === "pack" && <PackEditor pack={activePack ?? undefined} stickers={stickers} close={() => setEditor(null)} save={async (draft) => {
          await api(activePack ? "/api/sticks/" + activePack.id : "/api/sticks", json(activePack ? "PATCH" : "POST", draft));
          setNotice("Pacote salvo.");
          setRevision((value) => value + 1);
        }} />}

        {selected && <Dialog title={selected.title ?? "Figurinha"} close={() => { if (!busy) { setSelected(null); setActionError(""); } }}>
          <div className="mx-auto mb-4 aspect-square w-44 rounded-xl bg-white/5"><StickerImage sticker={selected} alt="Prévia da figurinha" /></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryAction} disabled={busy} onClick={() => exportSticker(selected)}>Baixar</button>
            <button type="button" className={secondaryAction} disabled={busy} onClick={() => exportSticker(selected, true)}>Compartilhar</button>
            {activeTab === "official" && memberId && (
              <button type="button" className={secondaryAction} disabled={busy || stickers.some((sticker) => sticker.mediaUrl === selected.mediaUrl)} onClick={() => void run(async () => {
                await recordStickerUse(selected.mediaUrl);
                await loadLibrary();
                setNotice("Figurinha salva na coleção e disponível nos chats.");
              })}>{stickers.some((sticker) => sticker.mediaUrl === selected.mediaUrl) ? "Salva na coleção" : "Salvar na coleção"}</button>
            )}
            {activeTab === "official" && !memberId && <Link href={loginHref} className={secondaryAction}>Entrar para salvar</Link>}
            {activePack && !activePack.isOwner && memberId && <button type="button" className={secondaryAction} disabled={busy} onClick={() => void run(async () => {
              await saveSticker(selected.mediaUrl);
              setNotice("Figurinha salva na coleção.");
              await loadLibrary();
            })}>Salvar na coleção</button>}
            {!packId && !official(selected) && <button type="button" className={secondaryAction + " text-red-300"} disabled={busy} onClick={() => void run(async () => {
              await api("/api/stickers", json("DELETE", { id: selected.id }));
              setSelected(null);
              await loadLibrary();
              setNotice("Figurinha removida da coleção e dos seus pacotes.");
            })}>Remover da coleção</button>}
          </div>
          <div className="mt-3">{notices}</div>
        </Dialog>}

        {activePack && confirmPackRemoval && <Dialog title="Excluir pacote?" close={() => { if (!busy) setConfirmPackRemoval(false); }}>
          <p className="mb-3 text-sm text-white/75">As figurinhas continuam na sua coleção.</p>
          <div className="space-x-2">
            <button type="button" disabled={busy} className={secondaryAction} onClick={() => setConfirmPackRemoval(false)}>Cancelar</button>
            <button type="button" disabled={busy} className={primaryAction + " bg-red-700 hover:bg-red-600"} onClick={() => void run(async () => {
              await api("/api/sticks/" + activePack.id, { method: "DELETE" });
              setConfirmPackRemoval(false);
              setNotice("Pacote excluído.");
              setPack(null);
              router.replace(basePath);
            })}>Excluir</button>
          </div>
          <div className="mt-3">{notices}</div>
        </Dialog>}
      </main>
      <MobileAppNav active="sticks" minimal force={mobilePreview} />
    </div>
  );
}

function StickerGrid({ stickers, select }: { stickers: Sticker[]; select: (sticker: Sticker) => void }) {
  return <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
    {stickers.map((sticker, index) => <button key={sticker.id} type="button" aria-label={sticker.title ? "Abrir " + sticker.title : "Abrir figurinha " + (index + 1)} onClick={() => select(sticker)}
      className="aspect-square min-w-0 rounded-xl border border-white/10 bg-white/5 p-2 hover:border-violet-400">
      <StickerImage sticker={sticker} />
    </button>)}
  </div>;
}

export default function SticksPage() {
  return <Suspense fallback={null}><SticksContent /></Suspense>;
}
