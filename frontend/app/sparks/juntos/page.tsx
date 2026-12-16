"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { MobileAppNav } from "../../components/MobileAppChrome";
import { GuestCloudSignupModal } from "../../components/GuestCloudSignupModal";
import { useSessionUser } from "../../components/session-user";
import { SendSparkButton } from "./SendSparkButton";
import { RoomReactions } from "./RoomReactions";
import { RoomCard } from "./RoomCard";
import { ForwardSpark } from "./ForwardSpark";
import {
  btn,
  secondary,
  field,
  panel,
  Dialog,
  Limits,
  Player,
  remaining,
  request,
  type Detail,
  type Clip,
  type LibraryItem,
  type Room,
} from "./room-ui";

const Upload = dynamic(
  () =>
    import("../../components/CreateSparkModal").then((m) => m.CreateSparkModal),
  { ssr: false },
);
const roomUrl = (id: string) => "/sparks/juntos?room=" + encodeURIComponent(id);
const dateLabel = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });

function Together({ id }: { id: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedSparkId = searchParams.get("spark");
  const showPreparation = searchParams.get("prepare") === "1";
  const { user } = useSessionUser();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [modal, setModal] = useState<
    "create" | "join" | "joined" | "settings" | "library" | "upload" | "signin" | null
  >(null);
  const [joinTarget, setJoinTarget] = useState<Room | null>(null);
  const [forward, setForward] = useState<Clip | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [now, setNow] = useState(Date.now);
  const chatLog = useRef<HTMLDivElement>(null);
  const followChat = useRef(true);
  const lastMessage = detail?.messages?.at(-1)?.id;
  useEffect(() => {
    const log = chatLog.current;
    if (log && followChat.current) log.scrollTop = log.scrollHeight;
  }, [lastMessage]);
  const skew = useRef(0);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++generation.current;
    try {
      if (id) {
        const start = Date.now();
        const data = await request<Detail>("/" + encodeURIComponent(id));
        if (seq !== generation.current) return;
        skew.current = data.serverTime - (start + Date.now()) / 2;
        setNow(Date.now() + skew.current);
        setDetail(data);
      } else {
        const data = await request<Room[]>();
        if (seq !== generation.current) return;
        setRooms(data);
      }
      setReadError("");
    } catch (e) {
      if (seq === generation.current) setReadError((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    void refresh();
    const interval = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      id ? 3000 : 10000,
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      generation.current++;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh, id, user?.id]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + skew.current), 500);
    return () => clearInterval(timer);
  }, []);
  const room = detail?.room;
  const elapsed = room ? now - Date.parse(room.opensAt) : 0;
  const live = Boolean(room && elapsed >= 0);
  const queue = detail?.queue ?? [];
  const ownCount = queue.filter((c) => c.mine).length;
  const destinations = room?.joined && !room.spectator && !live
    ? [{ ...room, selectedIds: queue.filter(c => c.mine).map(c => c.id) }]
    : [];
  const previousLive = useRef(live);
  useEffect(() => {
    if (room && live && !previousLive.current) {
      setModal(current => current === "library" || current === "joined" || current === "upload" ? null : current);
      void refresh();
    }
    previousLive.current = live;
  }, [live, room, refresh]);

  function signed(action: () => void) {
    setError("");
    if (!user || user.isGuest) setModal("signin");
    else action();
  }
  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submitSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const limits = {
      capacity: values.get("capacity") ? Number(values.get("capacity")) : null,
      perMember: Number(values.get("perMember")),
    };
    void act(async () => {
      if (modal === "settings") await request("/" + id, "PATCH", limits);
      else {
        const created = await request<{ id: string }>("", "POST", {
          ...limits,
          title: values.get("title"),
          description: values.get("description"),
          opensAt: new Date(String(values.get("opensAt"))).toISOString(),
        });
        router.push(roomUrl(created.id));
      }
      setModal(null);
    });
  }
  const alert = error && (
    <p role="alert" className="my-3 rounded-xl bg-red-950 p-3 text-red-200">
      {error}
    </p>
  );
  const close = () => {
    if (showPreparation && id) router.replace(roomUrl(id));
    setModal(null);
    setError("");
  };
  const goJoin = (target: Room) => {
    setJoinTarget(target);
    signed(() => setModal("join"));
  };
  const joinAs = (role: "spectator" | "collaborator") => void act(async () => {
    if (!joinTarget) return;
    await request("/" + joinTarget.id + "/join", "POST", { role });
    const canPrepare = role === "collaborator" && Date.parse(joinTarget.opensAt) > Date.now() + skew.current;
    if (!id) {
      setModal(null);
      router.push(roomUrl(joinTarget.id) + (canPrepare ? "&prepare=1" : ""));
    } else {
      setModal(canPrepare ? "joined" : null);
    }
  });
  const linkedSpark = queue.find(clip => clip.id === linkedSparkId);
  const preparationOpen = Boolean(room?.joined && !room.spectator && !live && (modal === "joined" || (!modal && showPreparation)));
  const sparkActions = (clip: Clip) => <div className="mt-2 flex flex-wrap gap-2">
    <button type="button" aria-pressed={clip.liked} className={secondary} disabled={busy}
      onClick={() => void act(async () => { await request("/" + id + "/sparks/" + clip.id + "/like", "POST", { liked: !clip.liked }); })}>
      <span aria-hidden="true">{clip.liked ? "♥" : "♡"}</span> {clip.liked ? "Curtido" : "Curtir"} · {clip.likes}
    </button>
    <button type="button" className={secondary} onClick={() => setForward(clip)}>Encaminhar</button>
  </div>;
  const openLibrary = () => void act(async () => {
    setLibrary(await request<LibraryItem[]>("/library"));
    if (showPreparation && id) router.replace(roomUrl(id));
    setModal("library");
  });
  return (
    <div className="min-h-dvh bg-black px-4 pb-28 pt-4 text-white sm:px-8">
      <nav aria-label="Abas de Sparks" className="mb-10 flex gap-2">
        <Link href="/sparks" className={secondary}>
          Sparks
        </Link>
        <Link href="/sparks/juntos" aria-current="page" className={btn}>
          Assista junto
        </Link>
      </nav>
      <main className="mx-auto max-w-5xl space-y-5">
        {readError && (
          <p role="alert">
            {readError}{" "}
            <button className={secondary} onClick={() => void refresh()}>
              Tentar novamente
            </button>
          </p>
        )}
        {!modal && !preparationOpen && !linkedSpark?.url && alert}
        {!id && (
          <>
            <header className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-4xl font-bold tracking-tight">
                  Assista junto
                </h1>
                <p className="mt-2 text-purple-200/80">
                  Escolha uma sala para assistir e conversar sobre Sparks.
                </p>
              </div>
              <button
                className={btn}
                onClick={() => signed(() => setModal("create"))}
              >
                Criar sala
              </button>
            </header>
            {rooms === null ? (
              <p>Carregando salas…</p>
            ) : rooms.length === 0 ? (
              <p className={panel}>
                Ainda não há salas. Agende a primeira sessão.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:gap-4 md:grid-cols-3">
                {rooms.map((r) => (
                  <RoomCard key={r.id} room={r} now={now} onJoin={() => goJoin(r)} />
                ))}
              </div>
            )}
          </>
        )}
        {id && !room && !readError && <p>Carregando sala…</p>}
        {room && (
          <>
            <Link href="/sparks/juntos" className="text-sm text-purple-300">
              ← Todas as salas
            </Link>
            <header className="space-y-2">
              <p className="text-sm font-semibold text-purple-300">
                {live ? "Sala aberta" : "Abertura · " + dateLabel(room.opensAt)}
              </p>
              <h1 className="break-words text-4xl font-bold tracking-tight">
                {room.title}
              </h1>
              <p className="text-white/70">Anfitrião · {room.hostName}</p>
              <p className="whitespace-pre-wrap break-words">
                {room.description}
              </p>
              <p className="text-sm text-white/65">
                {room.memberCount}
                {room.capacity ? " / " + room.capacity : ""} participantes · Até{" "}
                {room.perMember} Sparks por pessoa
              </p>
            </header>
            {!room.joined ? (
              <button
                className={btn}
                disabled={
                  busy ||
                  room.banned ||
                  !!(room.capacity && room.memberCount >= room.capacity)
                }
                onClick={() => goJoin(room)}
              >
                {room.banned
                  ? "Acesso removido"
                  : room.capacity && room.memberCount >= room.capacity
                    ? "Sala lotada"
                    : "Participar"}
              </button>
            ) : (
              <>
                {!live && !room.spectator && (
                  <section className={panel}>
                    <h2 className="text-xl font-bold">Prepare seus Sparks</h2>
                    <p className="my-3 text-white/75">
                      A sala abre em {remaining(-elapsed)}. Você escolheu{" "}
                      {ownCount} de {room.perMember} Sparks.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={btn}
                        disabled={busy || ownCount >= room.perMember}
                        onClick={openLibrary}
                      >
                        Escolher meus Sparks
                      </button>
                      <button
                        className={secondary}
                        disabled={ownCount >= room.perMember}
                        onClick={() => setModal("upload")}
                      >
                        Enviar vídeo para a sala
                      </button>
                    </div>
                  </section>
                )}
                {!live && room.spectator && <p className={panel}>Você participa como espectador. A sala abre em {remaining(-elapsed)}.</p>}
                {live && <Player clips={queue} elapsed={elapsed} actions={sparkActions} />}
                <div className="grid items-start gap-4 md:grid-cols-2">
                  <section className={panel}>
                    <h2 className="mb-3 text-xl font-bold">
                      Sequência da sala
                    </h2>
                    {!queue.length && (
                      <p className="text-white/65">Nenhum Spark escolhido.</p>
                    )}
                    <ol className="list-decimal space-y-2 pl-5">
                      {queue.map((c) => (
                        <li key={c.id}>
                          {c.caption && <span className="block break-words">{c.caption}</span>}
                          <small className="break-words text-purple-300">Enviado por {c.author}</small>{" "}
                            {sparkActions(c)}
                          {!live && c.mine && (
                            <button
                              disabled={busy}
                              className={secondary}
                              onClick={() =>
                                void act(async () => {
                                  await request(
                                    "/" + id + "/queue/" + c.id,
                                    "DELETE",
                                  );
                                })
                              }
                            >
                              Retirar
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>
                  <section className={panel}>
                    <h2 className="mb-3 text-xl font-bold">Chat da sala</h2>
                    {!live ? (
                      <p className="text-white/65">
                        A conversa começa quando a sala abrir.
                      </p>
                    ) : (
                      <>
                        <div
                          role="log"
                          ref={chatLog}
                          onScroll={(event) => {
                            const log = event.currentTarget;
                            followChat.current =
                              log.scrollHeight -
                                log.scrollTop -
                                log.clientHeight <
                              48;
                          }}
                          className="max-h-80 space-y-2 overflow-y-auto"
                        >
                          {detail?.messages?.length ? (
                            detail.messages.map((m) => (
                              <p className="break-words" key={m.id}>
                                <strong className="text-purple-300">
                                  {m.author}
                                </strong>{" "}
                                {m.body}
                              </p>
                            ))
                          ) : (
                            <p className="text-white/65">
                              Inicie a conversa sobre a sequência.
                            </p>
                          )}
                        </div>
                        <RoomReactions roomId={room.id} reactions={detail?.reactions ?? []} now={now} />
                        <form
                          className="mt-4 flex items-end gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const body = new FormData(form).get("body");
                            void act(async () => {
                              await request("/" + id + "/chat", "POST", {
                                body,
                              });
                              followChat.current = true;
                              form.reset();
                            });
                          }}
                        >
                          <input
                            required
                            name="body"
                            maxLength={1000}
                            aria-label="Mensagem para a sala"
                            placeholder="Mensagem para a sala"
                            className={field}
                          />
                          <button className={btn} disabled={busy}>
                            Enviar
                          </button>
                        </form>
                      </>
                    )}
                  </section>
                </div>
                {room.isHost && (
                  <details className={panel}>
                    <summary className="cursor-pointer font-bold">
                      Gerenciar sala
                    </summary>
                    <button
                      className={secondary + " my-4"}
                      onClick={() => setModal("settings")}
                    >
                      Editar limites
                    </button>
                    <ul className="space-y-2">
                      {detail?.members?.map((m) => (
                        <li
                          key={m.id}
                          className="flex items-center justify-between"
                        >
                          {m.name}
                          {m.id !== room.hostId && (
                            <button
                              disabled={busy}
                              className={secondary}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    "Banir " + m.name + " desta sala?",
                                  )
                                )
                                  void act(async () => {
                                    await request(
                                      "/" + id + "/ban/" + m.id,
                                      "POST",
                                    );
                                  });
                              }}
                            >
                              Banir
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </>
        )}
      </main>
      {modal === "join" && joinTarget && <Dialog title={"Participar de " + joinTarget.title} close={close}>
        <p className="mb-3 whitespace-pre-wrap break-words text-sm text-white/80">{joinTarget.description}</p>
        <div className="grid gap-3">
          <button className={btn + " text-left"} disabled={busy} onClick={() => joinAs("collaborator")}>
            Participar como colaborador
            <span className="block text-xs font-normal">{Date.parse(joinTarget.opensAt) > now
              ? "Escolha até " + joinTarget.perMember + " Sparks nos próximos " + remaining(Date.parse(joinTarget.opensAt) - now) + "."
              : "A sequência já começou e o prazo de envio terminou."}</span>
          </button>
          <button className={secondary + " text-left"} disabled={busy} onClick={() => joinAs("spectator")}>
            Participar como espectador
            <span className="block text-xs font-normal">Assista à sequência, curta os Sparks e converse no chat.</span>
          </button>
        </div>{alert}
      </Dialog>}
      {forward && id && <ForwardSpark path={forward.roomOnly ? "/sparks/juntos?" + new URLSearchParams({ room: id, spark: forward.id }) : "/sparks?" + new URLSearchParams({ spark: forward.id })} title={forward.caption || "Spark de " + forward.author} onClose={() => setForward(null)} />}
      {linkedSpark?.url && live && room?.joined && !modal && !forward && <Dialog title="Spark encaminhado" close={() => router.replace(roomUrl(room.id))}>
        <video src={linkedSpark.url} controls playsInline className="max-h-[55dvh] w-full rounded-xl bg-black" />
        <p>{linkedSpark.caption}</p><p className="text-sm text-purple-200">Enviado por {linkedSpark.author}</p>
        {sparkActions(linkedSpark)}
        {alert}
      </Dialog>}
      {(modal === "create" || modal === "settings") && (
        <Dialog
          title={modal === "create" ? "Agendar sala" : "Editar limites"}
          close={close}
        >
          <form onSubmit={submitSettings} className="space-y-4">
            {modal === "create" && (
              <>
                <label className="block">
                  Nome da sala
                  <input
                    name="title"
                    maxLength={100}
                    required
                    className={field}
                  />
                </label>
                <label className="block">
                  Descrição e regras
                  <textarea
                    name="description"
                    required
                    maxLength={2000}
                    className={field}
                    placeholder="Quais Sparks trazer? Quais são as regras da sala?"
                  />
                </label>
                <label className="block">
                  Data e horário de abertura
                  <input
                    name="opensAt"
                    required
                    type="datetime-local"
                    className={field}
                  />
                </label>
              </>
            )}
            <Limits room={room} />
            {alert}
            <button className={btn} disabled={busy}>
              {modal === "create" ? "Agendar" : "Salvar limites"}
            </button>
          </form>
        </Dialog>
      )}
      {preparationOpen && (
        <Dialog title="Você está na sala" close={close}>
          <p>
            Você tem <strong>{remaining(-elapsed)}</strong> para escolher seus
            Sparks antes da abertura da sala.
          </p>
          {alert}
          <button className={btn + " mt-5"} disabled={busy} onClick={openLibrary}>
            Escolher meus Sparks
          </button>
        </Dialog>
      )}
      {modal === "library" && (
        <Dialog title="Escolher meus Sparks" close={close}>
          {alert}
          {!library.length && (
            <p>
              Você ainda não publicou Sparks. Envie um vídeo diretamente para a
              sala.
            </p>
          )}
          <ul className="space-y-3">
            {library.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <video
                  muted
                  playsInline
                  preload="metadata"
                  src={item.media.url}
                  className="h-16 w-14 rounded-lg bg-black object-cover"
                />
                <span className="flex-1">
                  {item.caption || "Spark de " + dateLabel(item.createdAt)}
                </span>
                <SendSparkButton sparkId={item.id} rooms={destinations} refresh={refresh} />
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {modal === "upload" && id && (
        <Upload
          roomId={id}
          onClose={close}
          onPublished={() => {
            close();
            void refresh();
          }}
        />
      )}
      {modal === "signin" && (
        <GuestCloudSignupModal
          returnTo={id ? roomUrl(id) + (linkedSparkId ? "&spark=" + encodeURIComponent(linkedSparkId) : "") : joinTarget ? roomUrl(joinTarget.id) : "/sparks/juntos"}
          onClose={close}
        />
      )}
      <MobileAppNav active="sparks" />
    </div>
  );
}

function RoomsRoute() {
  const id = useSearchParams().get("room");
  return <Together key={id || "rooms"} id={id} />;
}
export default function WatchTogetherPage() {
  return (
    <Suspense fallback={<p>Carregando salas…</p>}>
      <RoomsRoute />
    </Suspense>
  );
}
