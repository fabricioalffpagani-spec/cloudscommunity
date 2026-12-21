"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type TouchEvent } from "react";
import { UserAvatar } from "../../components/session-user";
import { SendIcon, TrashIcon, XIcon } from "../../components/ui-icons";
import { useDismissMenu } from "../../lib/use-dismiss-menu";
import { formatSparkHandle } from "../../lib/sparks";
import { SparkComments } from "../spark-comments";
import { SparkReport } from "../spark-report";
import { Dialog, type Clip, type Room } from "../juntos/room-ui";
import { AddToSequenceDialog } from "./AddToSequenceDialog";
import { readSavedIds } from "../../lib/saved-content";
import { readSequenceSaves, savedSparkKey, sequenceSaveKey } from "./sequence-saves";

type Sequence = Room & { expiresAt: string; publicSequence: boolean };

type Props = {
  room: Sequence;
  queue: Clip[];
  clip?: Clip;
  initialCommentId?: string;
  timeLeft: string;
  closeHref: string;
  onClose?: () => void;
  viewerId?: string;
  requireAccount: () => boolean;
  suspended: boolean;
  busy: boolean;
  error: string;
  choose: (id: string) => void;
  like: (clip: Clip, liked: boolean) => void;
  forward: () => void;
  add?: () => void;
  upload?: () => void;
  deleteSequence?: () => void;
};

const actionClass = "grid min-h-10 min-w-11 justify-items-center gap-1 rounded-lg px-1 py-0.5 text-xs drop-shadow-[0_1px_4px_#000] hover:text-fuchsia-200 focus-visible:outline-2 focus-visible:outline-fuchsia-300 disabled:opacity-55";
const menuClass = "block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/10";

export function SequencePlayer({
  room, queue, clip, initialCommentId, timeLeft, closeHref, onClose, viewerId, requireAccount, suspended,
  busy, error, choose, like, forward, add, upload, deleteSequence,
}: Props) {
  const index = clip ? queue.findIndex((item) => item.id === clip.id) : -1;
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissMenu(menuOpen, () => setMenuOpen(false));
  const [panel, setPanel] = useState<"queue" | "comments" | "report" | "add-to-sequence" | null>(
    initialCommentId ? "comments" : null,
  );
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [sequenceSaves, setSequenceSaves] = useState(() => readSequenceSaves(sequenceSaveKey(viewerId)));
  const [reply, setReply] = useState("");
  const [replyPending, setReplyPending] = useState(false);
  const [replyStatus, setReplyStatus] = useState("");
  const [replyError, setReplyError] = useState("");
  const replyRequest = useRef<{ content: string; id: string } | null>(null);
  const replyLock = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const suppressTapUntil = useRef(0);
  const tapTimer = useRef<number | null>(null);
  const pausedByViewer = useRef(false);
  const playBlocked = suspended || panel !== null;
  const clipId = clip?.id;
  const clipUrl = clip?.url;
  const author = clip?.authorUsername ? formatSparkHandle(clip.authorUsername) : clip?.author;
  const hostName = room.hostName || room.hostUsername || "criador da sequência";
  const host = room.hostUsername ? formatSparkHandle(room.hostUsername) : hostName;
  const saved = clip?.roomOnly
    ? sequenceSaves.some((entry) => entry.sequenceId === room.id && entry.sparkId === clip.id)
    : Boolean(clip && savedIds.includes(clip.id));
  const commentsCount = Math.max(clip?.commentsCount ?? 0, clipId ? commentCounts[clipId] ?? 0 : 0);

  useEffect(() => {
    setSavedIds(readSavedIds(savedSparkKey(viewerId)));
    setSequenceSaves(readSequenceSaves(sequenceSaveKey(viewerId)));
  }, [viewerId]);

  useEffect(() => {
    pausedByViewer.current = false;
    return () => {
      if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
      tapTimer.current = null;
    };
  }, [clipId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !clipUrl) return;
    if (playBlocked) video.pause();
    else if (!pausedByViewer.current) void video.play()?.catch(() => setPlaying(false));
  }, [clipId, clipUrl, playBlocked]);

  function step(direction: 1 | -1) {
    if (panel === "comments") return;
    setMenuOpen(false);
    const next = index + direction;
    if (next < 0 || index < 0) return;
    choose(queue[next]?.id ?? "finished");
  }

  function endTouch(event: TouchEvent<HTMLButtonElement>) {
    const start = touch.current;
    touch.current = null;
    const point = event.changedTouches[0];
    if (!start || !point) return;
    const deltaY = point.clientY - start.y;
    if (Math.abs(deltaY) < 48 || Math.abs(deltaY) <= Math.abs(point.clientX - start.x)) return;
    suppressTapUntil.current = Date.now() + 350;
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    tapTimer.current = null;
    step(deltaY < 0 ? 1 : -1);
  }

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    pausedByViewer.current = !video.paused;
    if (video.paused) void video.play()?.catch(() => setPlaying(false));
    else video.pause();
  }

  function tapVideo() {
    if (panel === "comments") return;
    if (Date.now() < suppressTapUntil.current) return;
    if (tapTimer.current !== null) {
      window.clearTimeout(tapTimer.current);
      tapTimer.current = null;
      if (clip && !clip.liked && !busy) like(clip, true);
    } else {
      tapTimer.current = window.setTimeout(() => {
        tapTimer.current = null;
        togglePlayback();
      }, 280);
    }
  }

  function saveClip() {
    if (!clip) return;
    setReplyError("");
    try {
      if (clip.roomOnly) {
        const key = sequenceSaveKey(viewerId);
        const remaining = readSequenceSaves(key).filter((entry) => entry.sequenceId !== room.id || entry.sparkId !== clip.id);
        const expiresAt = clip.availableUntil && Date.parse(clip.availableUntil) < Date.parse(room.expiresAt)
          ? clip.availableUntil
          : room.expiresAt;
        const next = saved ? remaining : [{ sequenceId: room.id, sparkId: clip.id, title: clip.caption || room.title, expiresAt }, ...remaining];
        localStorage.setItem(key, JSON.stringify(next));
        setSequenceSaves(next);
      } else {
        const key = savedSparkKey(viewerId);
        const current = readSavedIds(key).filter((id) => id !== clip.id);
        const next = saved ? current : [...current, clip.id];
        localStorage.setItem(key, JSON.stringify(next));
        setSavedIds(next);
      }
    } catch {
      setReplyError("Não foi possível salvar o Spark neste dispositivo.");
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = reply.trim();
    if (!content || replyLock.current || !requireAccount()) return;
    replyLock.current = true;
    setReplyPending(true);
    setReplyStatus("");
    setReplyError("");
    if (replyRequest.current?.content !== content) {
      replyRequest.current = { content, id: `sequence-reply-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    }
    try {
      const response = await fetch("/api/direct-messages/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerUserId: room.hostId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.conversation?.id) {
        throw new Error(result?.message || "Não foi possível abrir a conversa.");
      }
      const sent = await fetch(`/api/direct-messages/conversations/${encodeURIComponent(result.conversation.id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, clientMessageId: replyRequest.current.id }),
      });
      const payload = await sent.json().catch(() => null);
      if (!sent.ok || payload?.ok === false) throw new Error(payload?.message || "Não foi possível enviar a resposta.");
      replyRequest.current = null;
      setReply("");
      setReplyStatus("Resposta enviada.");
    } catch (cause) {
      setReplyError(cause instanceof Error ? cause.message : "Não foi possível enviar a resposta.");
    } finally {
      replyLock.current = false;
      setReplyPending(false);
    }
  }

  const Container = onClose ? "section" : "main";
  const closeClass = "pointer-events-auto grid size-10 shrink-0 place-items-center rounded-lg hover:bg-white/10";
  return (
    <Container aria-label={room.title} className={`relative flex items-center justify-center bg-black text-white md:gap-4 ${onClose ? "overflow-hidden rounded-xl border border-white/10" : "min-h-dvh"}`}>
      <div className={`relative isolate flex w-full min-w-0 max-w-[540px] flex-col justify-between overflow-hidden bg-black ${onClose ? "h-[min(90dvh,48rem)]" : "h-dvh"}`}>
        {clipUrl && (
          <>
            <video
              ref={videoRef}
              key={clipId}
              src={clipUrl}
              playsInline
              muted={muted}
              preload="metadata"
              aria-label={clip?.caption || `Spark de ${author}`}
              onEnded={() => step(1)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => setPlaying(false)}
              className={`absolute inset-0 size-full ${clip?.width && clip?.height && clip.height <= clip.width ? "object-contain" : "object-cover"}`}
            />
            <button
              type="button"
              aria-label={playing ? "Pausar vídeo" : "Reproduzir vídeo"}
              className="absolute inset-0 touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fuchsia-300"
              onClick={tapVideo}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  step(event.key === "ArrowDown" ? 1 : -1);
                }
              }}
              onTouchStart={(event) => {
                const point = event.touches[0];
                touch.current = event.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : null;
              }}
              onTouchEnd={endTouch}
              onTouchCancel={() => { touch.current = null; }}
            >
              {!playing && !playBlocked && <span aria-hidden="true" className="rounded-full bg-black/55 px-4 py-3 text-xl">▶</span>}
            </button>
          </>
        )}

        <header className="pointer-events-none relative flex min-w-0 items-center gap-2.5 bg-gradient-to-b from-black/70 to-transparent px-3.5 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-5">
          <div className="shrink-0 rounded-full bg-gradient-to-br from-fuchsia-400 via-fuchsia-600 to-purple-700 p-[2px]">
            <div className="rounded-full bg-black p-[2px]">
              <UserAvatar size={39} user={{ id: room.hostId, displayName: hostName, username: room.hostUsername, avatarUrl: room.hostAvatarUrl }} />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold drop-shadow">{host}</p>
            {index >= 0 && <p className="text-xs tabular-nums">{index + 1} de {queue.length}</p>}
          </div>
          <p className="shrink-0 whitespace-nowrap text-xs text-white/90 tabular-nums drop-shadow sm:text-sm">Expira em {timeLeft}</p>
          {deleteSequence && (
            <button type="button" aria-label="Excluir sequência" onClick={deleteSequence} disabled={busy} className={closeClass}>
              <TrashIcon s={21} />
            </button>
          )}
          {onClose ? <button type="button" onClick={onClose} aria-label="Fechar sequência" className={closeClass}><XIcon s={26} /></button>
            : <Link href={closeHref} aria-label="Fechar sequência" className={closeClass}><XIcon s={26} /></Link>}
        </header>

        {!clipUrl && (
          <div className="relative mx-auto space-y-4 px-5 text-center">
            <h1 className="text-xl font-bold">{clip ? "Spark indisponível" : queue.length ? "Você chegou ao fim da sequência." : "A sequência ainda não tem Sparks."}</h1>
            {clip && <button type="button" className={menuClass} onClick={() => step(1)}>Próximo Spark</button>}
            {queue.length > 0 && !clip && <button type="button" className={menuClass} onClick={() => choose(queue[0].id)}>Reassistir sequência</button>}
            {add && <button type="button" disabled={busy} className={menuClass} onClick={add}>Adicionar meus Sparks</button>}
            {upload && <button type="button" disabled={busy} className={menuClass} onClick={upload}>Enviar vídeo</button>}
          </div>
        )}

        <div className="pointer-events-none relative mt-auto bg-gradient-to-t from-black via-black/85 to-transparent px-3.5 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-16 sm:px-5">
          {clip?.url && (
            <div className="flex items-end justify-between gap-3">
              <div className="mb-1 min-w-0 pb-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar size={38} user={{ id: clip.authorId || clip.id, displayName: clip.author, username: clip.authorUsername ?? "", avatarUrl: clip.authorAvatarUrl ?? null }} />
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{author}</p>
                    <p className="text-xs text-white/85">Criador do Spark</p>
                  </div>
                </div>
                {clip.caption && <p className="pointer-events-auto mt-2 max-h-[12dvh] overflow-y-auto whitespace-pre-wrap break-words text-sm text-white/95">{clip.caption}</p>}
              </div>
              <div className="pointer-events-auto flex shrink-0 flex-col items-center gap-2 sm:gap-3">
                <button type="button" aria-label={clip.liked ? "Remover curtida" : "Curtir Spark"} aria-pressed={clip.liked} disabled={busy} onClick={() => like(clip, !clip.liked)} className={actionClass}>
                  <svg viewBox="0 0 24 24" width="26" height="26" fill={clip.liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true" className={clip.liked ? "text-red-500" : ""}>
                    <path d="M12 20.5C9.4 18.7 3 14.1 3 9.3a4.8 4.8 0 0 1 9-2.3 4.8 4.8 0 0 1 9 2.3c0 4.8-6.4 9.4-9 11.2Z" />
                  </svg>
                  {clip.likes}
                </button>
                <button type="button" aria-label="Comentários do Spark" aria-expanded={panel === "comments"} onClick={() => setPanel(panel === "comments" ? null : "comments")} className={actionClass}>
                  <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.5-4A8.5 8.5 0 1 1 21 11.5Z" /></svg>
                  {commentsCount}
                </button>
                <button type="button" onClick={forward} className={actionClass}><SendIcon s={25} />Enviar</button>
                <button type="button" aria-pressed={saved} className={actionClass} onClick={saveClip}>
                  <svg viewBox="0 0 24 24" width="25" height="25" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4Z" /></svg>
                  {saved ? "Salvo" : "Salvar"}
                </button>
                <div ref={menuRef} className="relative">
                  <button type="button" aria-label="Mais opções do Spark" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className={`${actionClass} place-items-center`}>
                    <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
                  </button>
                  {menuOpen && (
                    <div className="absolute bottom-0 right-full z-10 mr-2 w-48 rounded-xl border border-white/15 bg-[#181818] p-1 shadow-xl">
                      <button type="button" className={menuClass} onClick={() => { setMuted(!muted); setMenuOpen(false); }}>{muted ? "Ativar som" : "Silenciar vídeo"}</button>
                      <button type="button" className={menuClass} onClick={() => { setMenuOpen(false); setPanel("queue"); }}>Ver sequência</button>
                      <button type="button" className={menuClass} onClick={() => { setMenuOpen(false); if (requireAccount()) setPanel("add-to-sequence"); }}>Adicionar à minha sequência</button>
                      {add && <button type="button" className={menuClass} disabled={busy} onClick={() => { setMenuOpen(false); add(); }}>Adicionar meus Sparks</button>}
                      {upload && <button type="button" className={menuClass} disabled={busy} onClick={() => { setMenuOpen(false); upload(); }}>Enviar vídeo</button>}
                      {!clip.mine && <button type="button" className={`${menuClass} text-red-300`} onClick={() => { setMenuOpen(false); if (requireAccount()) setPanel("report"); }}>Denunciar Spark</button>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {(error || replyError) && <p role="alert" className="mb-2 text-sm text-red-300">{replyError || error}</p>}
          {replyStatus && <p role="status" className="mb-2 text-sm text-white/85">{replyStatus}</p>}
          {!room.isHost && !room.banned && clipUrl && (
            <form onSubmit={sendReply} className="pointer-events-auto mt-2 flex items-center rounded-full border border-white/25 bg-white/10 pl-4 pr-1">
              <input value={reply} onChange={(event) => setReply(event.target.value)} disabled={replyPending} maxLength={4000} required
                aria-label={`Responder a ${hostName}`} placeholder={`Responder a ${hostName.split(" ")[0]}…`}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-base text-white outline-none placeholder:text-white/70" />
              <button type="submit" disabled={!reply.trim() || replyPending} aria-label="Enviar resposta" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/10 disabled:opacity-55"><SendIcon s={22} /></button>
            </form>
          )}
          {clipUrl && (
            <div className="pointer-events-auto mx-auto mt-1 flex w-fit items-center gap-3">
              {index > 0 && <button type="button" onClick={() => step(-1)} className="hidden min-h-8 rounded-full px-3 text-xs text-white/80 hover:bg-white/10 hover:text-white md:inline-flex md:items-center">Spark anterior</button>}
              <button type="button" onClick={() => step(1)} className="flex min-h-8 items-center justify-center gap-2 rounded-full px-3 text-xs text-white/80 hover:bg-white/10 hover:text-white" aria-label={index + 1 === queue.length ? "Concluir sequência" : "Próximo Spark"}>
                <svg className="md:hidden" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m5 15 7-7 7 7" /></svg>
                <span className="md:hidden">Deslize para o próximo</span>
                <span className="hidden md:inline">{index + 1 === queue.length ? "Concluir sequência" : "Próximo Spark"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {panel === "queue" && (
        <Dialog title={room.title} close={() => setPanel(null)}>
          {room.description && <p className="mb-3 text-sm text-white/75">{room.description}</p>}
          <ol className="space-y-1">{queue.map((item, position) => (
            <li key={item.id}><button type="button" aria-current={item.id === clipId ? "step" : undefined} className={menuClass} onClick={() => { choose(item.id); setPanel(null); }}>
              {position + 1}. {item.caption || `Spark de ${item.author}`}
            </button></li>
          ))}</ol>
        </Dialog>
      )}
      {panel === "comments" && clip && (
        <SparkComments key={clip.id} id={clip.id} sequenceId={room.id} highlightedComment={initialCommentId} viewerId={viewerId} canComment={Boolean(viewerId)} close={() => setPanel(null)} onComment={() => {
          setCommentCounts((previous) => ({
            ...previous,
            [clip.id]: Math.max(clip.commentsCount ?? 0, previous[clip.id] ?? 0) + 1,
          }));
        }} />
      )}
      {panel === "report" && clip && <SparkReport key={clip.id} sparkId={clip.id} sequenceId={room.id} onClose={() => setPanel(null)} />}
      {panel === "add-to-sequence" && clip && viewerId && (
        <AddToSequenceDialog key={clip.id} sourceId={room.id} sparkId={clip.id} viewerId={viewerId}
          restricted={clip.roomOnly && !room.publicSequence} onClose={() => setPanel(null)} />
      )}
    </Container>
  );
}
