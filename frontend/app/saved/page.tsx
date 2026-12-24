"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MobileCloudchatCard } from "../components/MobileCloudchatCard";
import type { CloudParticipant } from "../components/CloudParticipantsSheet";
import { useDesktopViewport } from "../lib/use-desktop-viewport";
import { MobileAppNav } from "../components/MobileAppChrome";
import { useSessionUser } from "../components/session-user";
import { ArrowLeftIcon, BookmarkIcon, PlayIcon } from "../components/ui-icons";
import { readSavedIds, savedCloudKey } from "../lib/saved-content";
import type { SparkItem } from "../lib/sparks";
import { readSequenceSaves, savedSparkKey, sequenceSaveKey } from "../sparks/sequencias/sequence-saves";

type SavedTab = "sparks" | "clouds";
type SavedItem = { id: string; title: string; subtitle?: string; imageUrl?: string | null; href?: string; cloud?: SavedCloud };
type SavedCloud = { title: string; status: string; author?: CloudParticipant; participantsCount?: number; scheduledAt?: string | null; media?: { kind: string; url: string } | null };

async function loadSavedItem(tab: SavedTab, id: string, signal: AbortSignal): Promise<SavedItem> {
  const path = (tab === "sparks" ? "/sparks/" : "/clouds/") + encodeURIComponent(id);
  const response = await fetch("/api" + path, { cache: "no-store", signal });
  const unavailable = { id, title: tab === "sparks" ? "Spark indisponível" : "Cloudchat indisponível" };
  if ([403, 404, 410].includes(response.status)) return unavailable;
  if (!response.ok) throw new Error();
  if (tab === "sparks") {
    const { spark } = await response.json() as { spark?: SparkItem };
    if (!spark) return unavailable;
    return { id, title: spark.caption?.trim() || "Spark de " + spark.author.displayName, subtitle: "@" + spark.author.username,
      imageUrl: spark.author.avatarUrl, href: "/sparks?" + new URLSearchParams({ spark: id }) };
  }
  const { cloud } = await response.json() as { cloud?: SavedCloud };
  if (!cloud || cloud.status === "deleted") return unavailable;
  const ended = cloud.status === "ended" || cloud.status === "archived";
  const cloudHref = "/cloud/" + encodeURIComponent(id);
  return { id, cloud, title: cloud.title, subtitle: ended ? "Encerrada" : "Ao vivo",
    imageUrl: cloud.media?.kind === "IMAGE" ? cloud.media.url : cloud.author?.avatarUrl,
    href: ended ? cloudHref + "/conversation?from=saved" : cloudHref };
}

function SavedItems({ viewerId, tab }: { viewerId: string; tab: SavedTab }) {
  const mobile = useDesktopViewport() === false;
  const storageKey = tab === "sparks" ? savedSparkKey(viewerId) : savedCloudKey(viewerId);
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const ids = [...new Set(readSavedIds(storageKey))].reverse();
    void Promise.allSettled(ids.map((id) => loadSavedItem(tab, id, controller.signal))).then((results) => {
      if (controller.signal.aborted) return;
      setItems(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
      setLoadFailed(results.some((result) => result.status === "rejected"));
    });
    return () => controller.abort();
  }, [retry, storageKey, tab]);

  const [sequenceSaves, setSequenceSaves] = useState<ReturnType<typeof readSequenceSaves>>([]);
  useEffect(() => {
    if (tab === "sparks") setSequenceSaves(readSequenceSaves(sequenceSaveKey(viewerId)).reverse());
  }, [tab, viewerId]);

  function remove(id: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(readSavedIds(storageKey).filter((savedId) => savedId !== id)));
      setItems((current) => current?.filter((item) => item.id !== id) ?? null);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  return (
    <>
      {items === null && <p role="status" className="py-8 text-center text-white/60">Carregando salvos…</p>}
      {loadFailed && <p role="alert" className="py-4 text-sm text-red-200">Não foi possível carregar alguns itens. <button type="button" className="underline" onClick={() => { setLoadFailed(false); setItems(null); setRetry((value) => value + 1); }}>Tentar novamente</button></p>}
      {saveFailed && <p role="alert" className="py-4 text-sm text-red-200">Não foi possível remover o item.</p>}
      {items?.length === 0 && !loadFailed && sequenceSaves.length === 0 && (
        <p className="py-8 text-center text-white/65">{tab === "sparks" ? "Nenhum Spark salvo." : "Nenhum Cloudchat salvo."}</p>
      )}
      <ul className="divide-y divide-white/10">
        {items?.map((item) => {
          const host = item.cloud?.author;
          if (mobile && item.cloud && host) {
            const scheduled = Boolean(item.cloud.scheduledAt && Date.parse(item.cloud.scheduledAt) > Date.now());
            return <li key={item.id} className="py-4">
              <MobileCloudchatCard title={item.title} host={host} href={scheduled ? undefined : item.href}
                status={scheduled ? "Agendada" : item.subtitle === "Encerrada" ? "Encerrada" : "Ao vivo"}
                count={item.cloud.participantsCount} imageUrl={item.cloud.media?.kind === "IMAGE" ? item.cloud.media.url : undefined}
                options={<button type="button" aria-label={`Remover ${item.title} dos salvos`} onClick={() => remove(item.id)} className="grid size-10 place-items-center rounded-full text-fuchsia-200 hover:bg-white/10"><BookmarkIcon filled /></button>} />
            </li>;
          }
          const label = <><span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/10">
            {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : tab === "sparks" ? <PlayIcon /> : <BookmarkIcon />}
          </span><span className="min-w-0"><span className="block break-words font-semibold [overflow-wrap:anywhere]">{item.title}</span>
            {item.subtitle && <span className="block text-sm text-white/60">{item.subtitle}</span>}</span></>;
          const row = "flex min-w-0 flex-1 items-center gap-3";
          return <li key={item.id} className="flex items-center gap-2 py-3">
            {item.href ? <Link href={item.href} className={row + " hover:text-purple-200"}>{label}</Link> : <div className={row + " text-white/65"}>{label}</div>}
            <button type="button" aria-label={"Remover " + item.title + " dos salvos"} onClick={() => remove(item.id)} className="grid size-10 shrink-0 place-items-center rounded-full text-fuchsia-200 hover:bg-white/10"><BookmarkIcon filled /></button>
          </li>;
        })}
      </ul>
      {sequenceSaves.length > 0 && (
        <section className="mt-5">
          <h2 className="font-semibold">Sparks de sequências</h2>
          <ul className="divide-y divide-white/10">
            {sequenceSaves.map((item) => <li key={item.sequenceId + ":" + item.sparkId}>
              <Link className="flex items-center gap-3 py-3 hover:text-purple-200" href={"/sparks/sequencias?" + new URLSearchParams({ id: item.sequenceId, spark: item.sparkId })}>
                <PlayIcon /><span className="break-words [overflow-wrap:anywhere]">{item.title}</span>
              </Link>
            </li>)}
          </ul>
        </section>
      )}
    </>
  );
}

function SavedPageContent() {
  const { user, status } = useSessionUser();
  const tab = useSearchParams().get("tab") === "clouds" ? "clouds" : "sparks";
  const viewerId = user?.isGuest ? undefined : user?.id;
  return (
    <div className="min-h-dvh bg-black text-white">
      <main className="mx-auto max-w-[680px] px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <header className="flex items-center gap-3 pb-5">
          <Link href="/profile" aria-label="Voltar ao perfil" className="grid size-10 place-items-center rounded-full hover:bg-white/10"><ArrowLeftIcon /></Link>
          <h1 className="text-2xl font-bold">Conteúdo salvo</h1>
        </header>
        {status === "loading" ? <p role="status">Carregando…</p> : viewerId ? (
          <>
            <nav aria-label="Tipos de conteúdo salvo" className="mb-3 grid grid-cols-2 border-b border-white/20 text-center">
              <Link href="/saved" aria-current={tab === "sparks" ? "page" : undefined} className="py-3 text-white/65 aria-[current=page]:border-b-2 aria-[current=page]:border-fuchsia-400 aria-[current=page]:font-bold aria-[current=page]:text-white">Sparks</Link>
              <Link href="/saved?tab=clouds" aria-current={tab === "clouds" ? "page" : undefined} className="py-3 text-white/65 aria-[current=page]:border-b-2 aria-[current=page]:border-fuchsia-400 aria-[current=page]:font-bold aria-[current=page]:text-white">Cloudchats</Link>
            </nav>
            <SavedItems key={viewerId + ":" + tab} viewerId={viewerId} tab={tab} />
          </>
        ) : <Link href="/login?returnTo=%2Fsaved" className="text-purple-200 underline">Entre para acessar seu conteúdo salvo.</Link>}
      </main>
      <MobileAppNav active="profile" minimal iconOnly />
    </div>
  );
}

export default function SavedPage() {
  return <Suspense fallback={null}><SavedPageContent /></Suspense>;
}
