"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { UserAvatar, useSessionUser } from "../../components/session-user";
import { MobileAppNav, useMobileFeedTabSwipe } from "../../components/MobileAppChrome";
import { CreateSparkModal } from "../../components/CreateSparkModal";
import { Dialog, btn, secondary, request, type Clip, type Detail, type Room, type LibraryItem } from "../juntos/room-ui";
import { SendSparkButton } from "../juntos/SendSparkButton";
import { ForwardSpark } from "../juntos/ForwardSpark";
import { SequenceTabs } from "../sequence-tabs";
import { SequencePlayer } from "./SequencePlayer";
import { readSequenceSaves, sequenceSaveKey } from "./sequence-saves";

type Sequence = Room & { expiresAt: string; publicSequence: boolean; recommended?: boolean };
const path = "/sparks/sequencias";
const watch = (id: string, onlyMine = false, sparkId?: string, commentId?: string) => {
  const params = new URLSearchParams({ id });
  if (onlyMine) params.set("mine", "1");
  if (sparkId) params.set("spark", sparkId);
  if (commentId) params.set("comment", commentId);
  return `${path}?${params}`;
};

function timeLeft(expiresAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  if (seconds >= 3600) return Math.floor(seconds / 3600) + "h " + String(Math.floor(seconds / 60) % 60).padStart(2, "0") + "m";
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

export function Sequences({ id, onlyMine, initialSpark, initialComment, onProfileSelection, profileAuthorId, profileHref }: {
  id: string | null;
  onlyMine: boolean;
  initialSpark?: string | null;
  initialComment?: string | null;
  onProfileSelection?: (id: string | null) => void;
  profileAuthorId?: string;
  profileHref?: string;
}) {
  const { user } = useSessionUser();
  const router = useRouter();
  const mobileFeedTabSwipe = useMobileFeedTabSwipe(!id && !onProfileSelection);
  const [items, setItems] = useState<Sequence[]>([]);
  const [detail, setDetail] = useState<(Detail & { room: Sequence }) | null>(null);
  const [active, setActive] = useState(initialSpark ?? null);
  const [forward, setForward] = useState(false);
  const [modal, setModal] = useState<"create" | "library" | "upload" | "delete" | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionLock = useRef(false);
  const removedId = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    if (id) {
      const result = await request<Detail & { room: Sequence }>("/" + encodeURIComponent(id));
      if (removedId.current === id) return;
      setDetail(result.room.expiresAt && (!profileAuthorId || result.room.hostId === profileAuthorId) ? result : null);
    } else setItems(await request<Sequence[]>(profileAuthorId ? `/sequences/${encodeURIComponent(profileAuthorId)}` : "/sequences"));
    setLoaded(true);
  }, [id, profileAuthorId]);
  useEffect(() => {
    const read = () => void refresh().catch(e => {
      if (id && (profileAuthorId || e.status === 404 || e.status === 403)) setDetail(null);
      setError(e.message);
      setLoaded(true);
    });
    read();
    const timer = window.setInterval(read, 12000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(timer); clearInterval(clock); };
  }, [refresh, user?.id, id, profileAuthorId]);

  async function act(action: () => Promise<unknown>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError((e as Error).message); } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }
  function requireAccount() {
    if (user && !user.isGuest) return true;
    router.push("/login?returnTo=" + encodeURIComponent(profileHref ?? (id ? watch(id, onlyMine, active && active !== "finished" ? active : undefined, active === initialSpark ? initialComment ?? undefined : undefined) : path)));
    return false;
  }
  function create(publicSequence: boolean) {
    if (!user || user.isGuest) return;
    void act(async () => {
      const result = await request<{ id: string }>("", "POST", {
        title: `Sequência de ${user.displayName || user.username}`.slice(0, 100),
        description: publicSequence ? "Sequência aberta a colaboradores." : "Vídeos escolhidos pelo criador da sequência.",
        durationMinutes: 24 * 60,
        publicSequence,
      });
      window.dispatchEvent(new Event("clouds:profile-sequences-changed"));
      router.push(`/sparks?${new URLSearchParams({ sequence: result.id })}`);
    });
  }

  const room = detail?.room;
  const expired = room && now >= Date.parse(room.expiresAt);
  const queue = detail?.queue ?? [];
  const clip = active === "finished" ? undefined : queue.find(item => item.id === active) ?? queue[0];
  const own = queue.filter(item => item.contributedByMe ?? item.mine);
  const destination = room ? [{ ...room, selectedIds: own.map(item => item.id) }] : [];
  const ownerId = profileAuthorId ?? (onlyMine ? user?.id : undefined);
  const scopedToProfile = onlyMine || Boolean(profileAuthorId);
  const display = items.filter(item => Date.parse(item.expiresAt) > now && (!scopedToProfile || item.hostId === ownerId));
  const [savedClips, setSavedClips] = useState<ReturnType<typeof readSequenceSaves>>([]);
  const viewerId = user?.isGuest ? undefined : user?.id;
  useEffect(() => {
    if (!id) setSavedClips(readSequenceSaves(sequenceSaveKey(viewerId)));
  }, [id, viewerId]);
  const visibleSavedClips = savedClips.filter((clip) =>
    Date.parse(clip.expiresAt) > now && display.some((sequence) => sequence.id === clip.sequenceId),
  );
  const alert = error && <p role="alert" className="text-sm text-red-300">{error}</p>;
  const close = () => { if (!busy) { setModal(null); setError(""); } };
  const closeHref = onlyMine ? `${path}?mine=1` : path;
  const closePlayer = onProfileSelection ? () => onProfileSelection(null) : undefined;
  const Content = onProfileSelection ? "section" : "main";
  const canContribute = room && (room.publicSequence || room.isHost) && !room.banned && own.length < room.perMember;

  const canDelete = Boolean(viewerId && room?.hostId === viewerId);

  function deleteSequence() {
    if (!room || !canDelete) return;
    void act(async () => {
      await request("/sequences/" + encodeURIComponent(room.id), "DELETE");
      removedId.current = room.id;
      setDetail(null);
      setModal(null);
      window.dispatchEvent(new Event("clouds:profile-sequences-changed"));
      if (closePlayer) closePlayer();
      else router.replace(closeHref);
    });
  }

  function like(target: Clip, liked: boolean) {
    if (!room || !requireAccount()) return;
    void act(async () => {
      if (!room.joined) await request("/" + room.id + "/join", "POST", { role: "spectator" });
      await request("/" + room.id + "/sparks/" + target.id + "/like", "POST", { liked });
      await refresh();
    });
  }

  function contribute(mode: "library" | "upload") {
    if (!room || !requireAccount()) return;
    void act(async () => {
      if (!room.joined || room.spectator) await request("/" + room.id + "/join", "POST", { role: "collaborator" });
      if (mode === "library") setLibrary(await request<LibraryItem[]>("/library"));
      await refresh();
      setModal(mode);
    });
  }
  return <>
    {!id ? <div {...mobileFeedTabSwipe} className={onProfileSelection ? "bg-black text-white" : "min-h-dvh bg-black pb-24 pt-[max(1rem,env(safe-area-inset-top))] text-white [touch-action:pan-y_pinch-zoom]"}>
      {!onProfileSelection && <SequenceTabs active="sequences" />}
      <Content className={`mx-auto px-4 pt-6 ${onProfileSelection ? "max-w-3xl" : "max-w-6xl md:px-8 md:pt-8"}`}>
        {!modal && alert}
        {!loaded && <p role="status">Carregando sequências…</p>}
        <header className="mb-8 flex items-start justify-between gap-3">
          {onProfileSelection ? <h2 className="text-lg font-bold">{onlyMine ? "Minhas sequências" : "Sequências do perfil"}</h2> : <h1 className="max-w-[17rem] text-2xl font-bold leading-tight md:max-w-none">{onlyMine ? "Minhas sequências" : "Assista sequências de seus amigos"}</h1>}
          {(!onProfileSelection || onlyMine) && <button type="button" aria-label="Criar sequência" aria-expanded={modal === "create"} aria-controls="sequence-creation" className="size-11 shrink-0 rounded-full bg-white/10 text-2xl" onClick={() => { if (requireAccount()) setModal("create"); }}>+</button>}
        </header>
        {modal === "create" && (
          <section id="sequence-creation" aria-labelledby="sequence-creation-title" className="mb-8 space-y-3 rounded-2xl border border-white/15 p-4">
            <h2 id="sequence-creation-title" className="font-semibold">Quem pode adicionar Sparks?</h2>
            <p className="text-sm text-white/65">A sequência ficará ativa por 24 horas.</p>
            {alert}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} disabled={busy} onClick={() => create(false)}>Só eu</button>
              <button type="button" className={btn} disabled={busy} onClick={() => create(true)}>Permitir colaboradores</button>
              <button type="button" className={secondary} disabled={busy} onClick={close}>Cancelar</button>
            </div>
          </section>
        )}
        <div className={`grid grid-cols-3 gap-x-2 gap-y-8 sm:gap-y-10 ${onProfileSelection ? "" : "md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"}`}>
          {display.map(item => {
            const label = item.title + (item.recommended ? ", recomendada" : "");
            const itemClass = "flex min-w-0 flex-col items-center text-center";
            const content = <>
            <span className={"rounded-full p-[3px] " + (item.recommended ? "bg-gradient-to-br from-orange-400 via-orange-500 to-red-600" : "bg-gradient-to-br from-violet-700 via-purple-500 to-fuchsia-500")}>
              <span className="block rounded-full bg-black p-1"><UserAvatar size={64} user={{ id: item.hostId, displayName: item.hostName, username: item.hostUsername, avatarUrl: item.hostAvatarUrl }} /></span>
            </span>
            <span className="mt-1.5 w-full truncate text-sm font-semibold">{onProfileSelection ? item.title : `@${item.hostUsername || item.hostName}`}</span>
            <span className="text-sm tabular-nums text-fuchsia-300">{timeLeft(item.expiresAt, now)}</span>
            </>;
            return onProfileSelection
              ? <button key={item.id} type="button" className={itemClass} aria-label={label} onClick={() => onProfileSelection(item.id)}>{content}</button>
              : <Link key={item.id} href={watch(item.id, onlyMine)} className={itemClass} aria-label={label}>{content}</Link>;
          })}
        </div>
        {loaded && !display.length && <p className="text-white/65">Nenhuma sequência disponível agora.</p>}
        {!onProfileSelection && !onlyMine && visibleSavedClips.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-2 text-sm font-semibold">Sparks salvos de sequências</h2>
            <ul className="space-y-2">{visibleSavedClips.map((item) => (
              <li key={item.sequenceId + item.sparkId}>
                <Link className="text-sm text-fuchsia-200" href={watch(item.sequenceId, false, item.sparkId)}>{item.title}</Link>
              </li>
            ))}</ul>
          </section>
        )}
      </Content>
      {!onProfileSelection && <MobileAppNav active="sparks" minimal />}
    </div> : room && !expired && !room.banned ? (
      <SequencePlayer
        room={room}
        queue={queue}
        clip={clip}
        initialCommentId={clip?.id === initialSpark ? initialComment ?? undefined : undefined}
        timeLeft={timeLeft(room.expiresAt, now)}
        closeHref={closeHref}
        onClose={closePlayer}
        viewerId={viewerId}
        requireAccount={requireAccount}
        suspended={modal !== null || forward}
        busy={busy}
        error={error}
        choose={setActive}
        like={like}
        forward={() => { if (requireAccount()) setForward(true); }}
        add={canContribute ? () => contribute("library") : undefined}
        upload={canContribute ? () => contribute("upload") : undefined}
        deleteSequence={canDelete ? () => { setError(""); setModal("delete"); } : undefined}
      />
    ) : (
      <Content className={`grid place-content-center gap-4 bg-black p-5 text-center text-white ${onProfileSelection ? "min-h-48" : "min-h-dvh"}`}>
        {!loaded ? <p role="status">Carregando sequência…</p> : expired ? <p>Esta sequência encerrou.</p> : alert || <p>Esta sequência está indisponível.</p>}
        {closePlayer ? <button type="button" onClick={closePlayer} className="text-fuchsia-200">Voltar às sequências</button> : <Link href={closeHref} className="text-fuchsia-200">Voltar às sequências</Link>}
      </Content>
    )}
    {!expired && room && canDelete && modal === "delete" && <Dialog title="Excluir sequência?" close={close}>
      <p>A sequência será removida para todos.</p>
      {alert}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} disabled={busy} onClick={close}>Cancelar</button>
        <button type="button" className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50" disabled={busy} onClick={deleteSequence}>Excluir</button>
      </div>
    </Dialog>}
    {!expired && room && !room.banned && modal === "library" && <Dialog title="Adicionar Sparks" close={close}>
      {!library.length && <p>Você ainda não publicou Sparks.</p>}
      {library.map(item => <div key={item.id} className="flex items-center justify-between gap-2"><span>{item.caption || "Spark"}</span><SendSparkButton sparkId={item.id} rooms={destination} refresh={refresh} /></div>)}
    </Dialog>}
    {!expired && room && !room.banned && modal === "upload" && <CreateSparkModal sequenceId={room.id} onClose={close} onPublished={() => { close(); void refresh().catch(e => setError(e.message)); }} />}
    {!expired && room && !room.banned && clip && forward && <ForwardSpark path={clip.roomOnly ? watch(room.id, false, clip.id) : "/sparks?" + new URLSearchParams({ spark: clip.id })} title={clip.caption || "Spark de " + clip.author} onClose={() => setForward(false)} />}
  </>;
}
