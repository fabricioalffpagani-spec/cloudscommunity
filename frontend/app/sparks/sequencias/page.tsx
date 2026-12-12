"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { UserAvatar, useSessionUser } from "../../components/session-user";
import { MobileAppNav } from "../../components/MobileAppChrome";
import { CreateSparkModal } from "../../components/CreateSparkModal";
import { Dialog, btn, secondary, field, request, type Detail, type Room, type LibraryItem } from "../juntos/room-ui";
import { SendSparkButton } from "../juntos/SendSparkButton";
import { ForwardSpark } from "../juntos/ForwardSpark";
import { SequenceTabs } from "../sequence-tabs";

type Sequence = Room & { expiresAt: string; publicSequence: boolean; recommended?: boolean };
const path = "/sparks/sequencias";
const watch = (id: string) => path + "?id=" + encodeURIComponent(id);

function timeLeft(expiresAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  if (seconds >= 3600) return Math.floor(seconds / 3600) + "h " + String(Math.floor(seconds / 60) % 60).padStart(2, "0") + "m";
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function Sequences({ id, onlyMine, initialSpark }: { id: string | null; onlyMine: boolean; initialSpark: string | null }) {
  const { user } = useSessionUser();
  const router = useRouter();
  const [items, setItems] = useState<Sequence[]>([]);
  const [detail, setDetail] = useState<(Detail & { room: Sequence }) | null>(null);
  const [active, setActive] = useState(initialSpark);
  const [forward, setForward] = useState(false);
  const [modal, setModal] = useState<"create" | "library" | "upload" | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    if (id) setDetail(await request<Detail & { room: Sequence }>("/" + encodeURIComponent(id)));
    else setItems(await request<Sequence[]>("/sequences"));
    setLoaded(true);
  }, [id]);
  useEffect(() => {
    const read = () => void refresh().catch(e => { setError(e.message); setLoaded(true); });
    read();
    const timer = window.setInterval(read, 12000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(timer); clearInterval(clock); };
  }, [refresh, user?.id]);

  async function act(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function requireAccount() {
    if (user && !user.isGuest) return true;
    router.push("/login?returnTo=" + encodeURIComponent(id ? watch(id) : path));
    return false;
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void act(async () => {
      const result = await request<{ id: string }>("", "POST", {
        title: form.get("title"), description: form.get("description"), perMember: Number(form.get("limit")),
        durationMinutes: Number(form.get("duration")), publicSequence: form.get("public") === "on",
      });
      router.push(watch(result.id));
    });
  }

  const room = detail?.room;
  const expired = room && now >= Date.parse(room.expiresAt);
  const queue = detail?.queue ?? [];
  const clip = active === "finished" ? undefined : queue.find(item => item.id === active) ?? queue[0];
  const own = queue.filter(item => item.mine);
  const destination = room ? [{ ...room, selectedIds: own.map(item => item.id) }] : [];
  const display = items.filter(item => Date.parse(item.expiresAt) > now && (!onlyMine || item.hostId === user?.id));
  const alert = error && <p role="alert" className="text-sm text-red-300">{error}</p>;
  const close = () => { if (!busy) { setModal(null); setError(""); } };
  return <div className="min-h-dvh bg-black pb-24 pt-[max(1rem,env(safe-area-inset-top))] text-white">
    <SequenceTabs active="sequences" />
    <main className="mx-auto max-w-3xl px-4 pt-6">
      {!modal && alert}
      {!loaded && <p role="status">Carregando sequências…</p>}
      {!id && <><header className="mb-8 flex items-start justify-between gap-3">
        <h1 className="max-w-[17rem] text-2xl font-bold leading-tight">{onlyMine ? "Minhas sequências" : "Assista sequências de seus amigos"}</h1>
        <button type="button" aria-label="Criar sequência" className="size-11 shrink-0 rounded-full bg-white/10 text-2xl" onClick={() => { if (requireAccount()) setModal("create"); }}>+</button>
      </header>
      <div className="grid grid-cols-3 gap-x-2 gap-y-8 sm:gap-y-10">
        {display.map(item => <Link key={item.id} href={watch(item.id)} className="flex min-w-0 flex-col items-center text-center" aria-label={item.title + (item.recommended ? ", recomendada" : "")}>
          <span className={"rounded-full p-[3px] " + (item.recommended ? "bg-gradient-to-br from-orange-400 via-orange-500 to-red-600" : "bg-gradient-to-br from-violet-700 via-purple-500 to-fuchsia-500")}>
            <span className="block rounded-full bg-black p-1"><UserAvatar size={64} user={{ id: item.hostId, displayName: item.hostName, username: item.hostUsername, avatarUrl: item.hostAvatarUrl }} /></span>
          </span>
          <span className="mt-1.5 w-full truncate text-sm font-semibold">@{item.hostUsername || item.hostName}</span>
          <span className="text-sm tabular-nums text-fuchsia-300">{timeLeft(item.expiresAt, now)}</span>
        </Link>)}
      </div>
      {loaded && !display.length && <p className="text-white/65">Nenhuma sequência disponível agora.</p>}
      <Link href="/sparks/juntos" className="mt-8 inline-block text-sm text-purple-200">Salas de Assista junto</Link></>}
      {id && <Link href={path} className="text-sm text-purple-300">← Sequências</Link>}
      {room?.expiresAt && !expired && <div className="mt-4 space-y-4">
        <header><h1 className="text-2xl font-bold">{room.title}</h1><p className="text-white/70">{room.description}</p><p className="text-fuchsia-300">{timeLeft(room.expiresAt, now)} restantes</p></header>
        {clip?.url ? <section>
          <video key={clip.id} src={clip.url} playsInline controls autoPlay muted className="mx-auto max-h-[65dvh] w-full rounded-xl bg-[#141019]" onEnded={() => setActive(queue[queue.indexOf(clip) + 1]?.id ?? "finished")} />
          <p>{clip.caption}</p><p className="text-sm text-purple-200">Enviado por {clip.author}</p>
          <div className="mt-2 flex gap-2">
            <button className={secondary} aria-pressed={clip.liked} disabled={busy} onClick={() => { if (requireAccount()) void act(async () => {
              if (!room.joined) await request("/" + room.id + "/join", "POST", { role: "spectator" });
              await request("/" + room.id + "/sparks/" + clip.id + "/like", "POST", { liked: !clip.liked });
              await refresh();
            }); }}>{clip.liked ? "♥ Curtido" : "♡ Curtir"} · {clip.likes}</button>
            <button className={secondary} onClick={() => { if (requireAccount()) setForward(true); }}>Encaminhar</button>
          </div>
        </section> : <p>{queue.length ? "Você chegou ao fim da sequência." : "A sequência ainda não tem Sparks."}</p>}
        {queue.length > 0 && <ol className="space-y-2">{queue.map((item, index) => <li key={item.id}><button type="button" className={secondary} aria-current={item.id === clip?.id} onClick={() => setActive(item.id)}>{index + 1}. {item.caption || "Spark de " + item.author}</button></li>)}</ol>}
        {(room.publicSequence || room.isHost) && !room.banned && own.length < room.perMember && <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={busy} onClick={() => { if (requireAccount()) void act(async () => {
            if (!room.joined || room.spectator) await request("/" + room.id + "/join", "POST", { role: "collaborator" });
            setLibrary(await request<LibraryItem[]>("/library")); await refresh(); setModal("library");
          }); }}>Adicionar meus Sparks</button>
          <button className={secondary} disabled={busy} onClick={() => { if (requireAccount()) void act(async () => {
            if (!room.joined || room.spectator) await request("/" + room.id + "/join", "POST", { role: "collaborator" });
            setModal("upload");
          }); }}>Enviar vídeo</button>
        </div>}
      </div>}
      {expired && <p className="mt-4">Esta sequência encerrou.</p>}
    </main>
    {modal === "create" && <Dialog title="Criar sequência" close={close}><form className="space-y-3" onSubmit={create}>
      <label>Nome<input name="title" maxLength={100} required className={field} /></label>
      <label>Descrição<textarea name="description" maxLength={2000} required className={field} /></label>
      <label>Duração em minutos<input name="duration" required type="number" min="1" max="1440" defaultValue="120" className={field} /></label>
      <label>Sparks por pessoa<input name="limit" required type="number" min="1" max="20" defaultValue="5" className={field} /></label>
      <label className="block"><input name="public" type="checkbox" /> Pública, permite contribuições</label>
      {alert}<button className={btn} disabled={busy}>Criar sequência</button>
    </form></Dialog>}
    {!expired && room && modal === "library" && <Dialog title="Adicionar Sparks" close={close}>
      {!library.length && <p>Você ainda não publicou Sparks.</p>}
      {library.map(item => <div key={item.id} className="flex items-center justify-between gap-2"><span>{item.caption || "Spark"}</span><SendSparkButton sparkId={item.id} rooms={destination} refresh={refresh} /></div>)}
    </Dialog>}
    {!expired && room && modal === "upload" && <CreateSparkModal roomId={room.id} onClose={close} onPublished={() => { close(); void refresh().catch(e => setError(e.message)); }} />}
    {!expired && room && clip && forward && <ForwardSpark clip={clip} roomId={room.id} sequence onClose={() => setForward(false)} />}
    <MobileAppNav active="sparks" minimal />
  </div>;
}

function Route() {
  const params = useSearchParams();
  const id = params.get("id");
  return <Sequences key={id ?? "directory"} id={id} onlyMine={params.get("mine") === "1"} initialSpark={params.get("spark")} />;
}

export default function SequencesPage() {
  return <Suspense fallback={<p>Carregando sequências…</p>}><Route /></Suspense>;
}
