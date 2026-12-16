"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { XIcon } from "../components/ui-icons";
import { SparkReport } from "./spark-report";
import styles from "./spark-comments.module.css";

type CommentPreview = { id: string; body: string; author: { profile: { username: string } | null } };
type Comment = CommentPreview & { authorId: string; likesCount: number; likedByMe: boolean; replyTo?: CommentPreview | null };

function username(comment: CommentPreview) {
  return "@" + (comment.author.profile?.username ?? "usuário");
}

export function SparkComments({ id, sequenceId, highlightedComment, canComment, viewerId, close, onComment }: {
  id: string;
  sequenceId?: string;
  highlightedComment?: string;
  canComment: boolean;
  viewerId?: string;
  close: () => void;
  onComment: () => void;
}) {
  const [comments, setComments] = useState<Comment[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<CommentPreview | null>(null);
  const [reportedId, setReportedId] = useState<string | null>(null);
  const [likePending, setLikePending] = useState<string | null>(null);
  const likeLock = useRef(false);
  const composer = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const highlighted = useRef<HTMLLIElement>(null);
  const sparkPath = sequenceId
    ? `/api/spark-rooms/${encodeURIComponent(sequenceId)}/sparks`
    : "/api/sparks";
  const endpoint = `${sparkPath}/${encodeURIComponent(id)}/comments`;
  const readUrl = sequenceId && highlightedComment
    ? `${endpoint}?highlight=${encodeURIComponent(highlightedComment)}`
    : endpoint;
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== closeButton.current) opener.current = active;
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    if (!panel || !viewport) return;
    const updateBottom = () => {
      const inset = viewport.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      panel.style.setProperty("--spark-keyboard-inset", `${inset}px`);
    };
    viewport.addEventListener("resize", updateBottom);
    viewport.addEventListener("scroll", updateBottom);
    updateBottom();
    return () => {
      viewport.removeEventListener("resize", updateBottom);
      viewport.removeEventListener("scroll", updateBottom);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(readUrl, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Não foi possível carregar os comentários.");
        const items = await response.json() as Comment[];
        if (!controller.signal.aborted) setComments(items);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [readUrl]);
  useEffect(() => {
    highlighted.current?.scrollIntoView?.({ block: "nearest" });
  }, [comments, highlightedComment]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || likeLock.current) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "").trim();
    if (!body) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body, ...(reply ? { replyToId: reply.id } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível comentar.");
      form.reset();
      setReply(null);
      onComment();
      const latest = await fetch(readUrl, { cache: "no-store" });
      if (latest.ok) setComments(await latest.json() as Comment[]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function toggleLike(item: Comment) {
    if (!canComment || busy || likeLock.current) return;
    likeLock.current = true;
    setLikePending(item.id);
    setError("");
    try {
      const response = await fetch(endpoint + "/" + encodeURIComponent(item.id) + "/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liked: !item.likedByMe }),
      });
      const payload = await response.json().catch(() => null) as { likesCount: number; likedByMe: boolean; message?: string } | null;
      if (!response.ok || !payload) throw new Error(payload?.message || "Não foi possível atualizar a curtida.");
      setComments((current) => current?.map((comment) => comment.id === item.id
        ? { ...comment, likesCount: payload.likesCount, likedByMe: payload.likedByMe } : comment));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a curtida.");
    } finally {
      likeLock.current = false;
      setLikePending(null);
    }
  }

  function dismiss() {
    close();
    opener.current?.focus({ preventScroll: true });
  }

  return <section ref={panelRef} aria-labelledby={titleId} data-feed-swipe-ignore
    onKeyDown={(event) => { if (event.key === "Escape" && !reportedId) { event.stopPropagation(); dismiss(); } }}
    className={`${styles.panel} absolute inset-x-0 z-[60] flex min-w-0 flex-col overflow-hidden rounded-t-3xl border-t border-white/15 bg-[#101010] text-white md:relative md:inset-auto md:z-auto md:my-auto md:h-[min(85dvh,48rem)] md:w-[min(24rem,40vw)] md:shrink-0 md:rounded-2xl md:border`}>
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
      <h2 id={titleId} className="text-base font-semibold">Comentários do Spark</h2>
      <button ref={closeButton} type="button" onClick={dismiss} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-300"><XIcon s={20} /></button>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
      {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
      {comments ? <ul className="space-y-3 text-sm">{comments.map(item =>
        <li key={item.id} ref={item.id === highlightedComment ? highlighted : undefined}
          aria-current={item.id === highlightedComment ? "true" : undefined}
          className={`break-words ${item.id === highlightedComment ? "rounded-lg bg-fuchsia-500/15 p-2" : ""}`}>
          <strong className="block text-purple-200">{username(item)}</strong>
          {item.replyTo && <blockquote className="my-1 border-l-2 border-white/15 pl-2 text-xs text-white/60">
            <span className="block font-medium">Em resposta a {username(item.replyTo)}</span>
            <span className="line-clamp-2">{item.replyTo.body}</span>
          </blockquote>}
          {item.body}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-white/65">
            {canComment ? <>
              <button type="button" aria-label={item.likedByMe ? "Remover curtida do comentário" : "Curtir comentário"} aria-pressed={Boolean(item.likedByMe)} disabled={busy || likePending !== null} onClick={() => void toggleLike(item)} className="inline-flex min-h-8 items-center gap-1 hover:text-white aria-pressed:text-red-400 disabled:opacity-60">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill={item.likedByMe ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 20s-8-4.8-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.2-8 10-8 10Z" /></svg>
                {item.likesCount ?? 0}
              </button>
              <button type="button" disabled={busy} className="min-h-8 hover:text-white" onClick={() => { setReply(item); composer.current?.focus(); }}>Responder</button>
              {item.authorId !== viewerId && <button type="button" className="min-h-8 hover:text-red-300" onClick={() => setReportedId(item.id)}>Denunciar</button>}
            </> : (item.likesCount ?? 0) > 0 && <span>{item.likesCount} {item.likesCount === 1 ? "curtida" : "curtidas"}</span>}
          </div>
        </li>
      )}{!comments.length && <li>Nenhum comentário.</li>}</ul> : !error && <p role="status">Carregando…</p>}
    </div>
    {canComment ? <form onSubmit={submit} className="shrink-0 border-t border-white/10 px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
      {reply && <div className="mb-2 flex items-center justify-between gap-2 text-xs text-white/65">
        <span>Respondendo a {username(reply)}</span>
        <button type="button" aria-label="Cancelar resposta" disabled={busy} onClick={() => setReply(null)} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10"><XIcon s={16} /></button>
      </div>}
      <div className="flex items-center gap-2">
        <input ref={composer} required name="body" aria-label="Comentário" placeholder="Adicione um comentário…" maxLength={1000} className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/5 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-purple-300" />
        <button type="submit" disabled={busy || likePending !== null} className="shrink-0 rounded-full bg-purple-700 px-3 py-2 text-sm font-semibold hover:bg-purple-600 disabled:opacity-50">{reply ? "Responder" : "Comentar"}</button>
      </div>
    </form> : <p className="shrink-0 border-t border-white/10 px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] text-sm text-white/65">Entre na sua conta para comentar.</p>}
    {reportedId && <SparkReport sparkId={id} sequenceId={sequenceId} commentId={reportedId} onClose={() => setReportedId(null)} />}
  </section>;
}
