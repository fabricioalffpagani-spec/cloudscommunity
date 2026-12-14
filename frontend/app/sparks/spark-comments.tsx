"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog, btn, field } from "./juntos/room-ui";

type Comment = { id: string; body: string; author: { profile: { username: string } | null } };

export function SparkComments({ id, sequenceId, highlightedComment, canComment, close, onComment }: {
  id: string;
  sequenceId?: string;
  highlightedComment?: string;
  canComment: boolean;
  close: () => void;
  onComment: () => void;
}) {
  const [comments, setComments] = useState<Comment[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const highlighted = useRef<HTMLLIElement>(null);
  const sparkPath = sequenceId
    ? `/api/spark-rooms/${encodeURIComponent(sequenceId)}/sparks`
    : "/api/sparks";
  const endpoint = `${sparkPath}/${encodeURIComponent(id)}/comments`;
  const readUrl = sequenceId && highlightedComment
    ? `${endpoint}?highlight=${encodeURIComponent(highlightedComment)}`
    : endpoint;
  useEffect(() => {
    const controller = new AbortController();
    void fetch(readUrl, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Não foi possível carregar os comentários.");
        setComments(await response.json() as Comment[]);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [readUrl]);
  useEffect(() => {
    highlighted.current?.scrollIntoView?.({ block: "nearest" });
  }, [comments, highlightedComment]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "").trim();
    if (!body) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível comentar.");
      form.reset();
      onComment();
      const latest = await fetch(readUrl, { cache: "no-store" });
      if (latest.ok) setComments(await latest.json() as Comment[]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <Dialog title="Comentários do Spark" close={close}>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {comments ? <ul className="max-h-72 space-y-2 overflow-auto">{comments.map(item =>
      <li key={item.id} ref={item.id === highlightedComment ? highlighted : undefined}
        aria-current={item.id === highlightedComment ? "true" : undefined}
        className={`break-words ${item.id === highlightedComment ? "rounded-lg bg-fuchsia-500/15 p-2" : ""}`}>
        <strong className="text-purple-200">@{item.author.profile?.username ?? "usuário"}</strong> {item.body}
      </li>
    )}{!comments.length && <li>Nenhum comentário.</li>}</ul> : !error && <p role="status">Carregando…</p>}
    {canComment ? <form onSubmit={submit} className="mt-3 space-y-2">
      <input required name="body" aria-label="Comentário" maxLength={1000} className={field} />
      <button disabled={busy} className={btn}>Comentar</button>
    </form> : <p className="mt-3 text-white/65">Entre na sua conta para comentar.</p>}
  </Dialog>;
}
