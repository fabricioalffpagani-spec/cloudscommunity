"use client";

import { useState, type FormEvent } from "react";
import { Dialog, btn, field } from "./juntos/room-ui";

const REASONS = [
  ["spam", "Spam ou publicidade"],
  ["harassment", "Assédio ou bullying"],
  ["violence", "Violência ou ameaças"],
  ["inappropriate", "Conteúdo impróprio"],
  ["other", "Outro motivo"],
] as const;

export function SparkReport({ sparkId, sequenceId, commentId, onClose }: { sparkId: string; sequenceId?: string; commentId?: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason || pending) return;
    setPending(true);
    setError("");
    try {
      const sparkPath = sequenceId
        ? `/api/spark-rooms/${encodeURIComponent(sequenceId)}/sparks`
        : "/api/sparks";
      const commentPath = commentId ? "/comments/" + encodeURIComponent(commentId) : "";
      const response = await fetch(sparkPath + "/" + encodeURIComponent(sparkId) + commentPath + "/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean; message?: string } | null;
      if (!response.ok || !result?.ok) {
        throw new Error(result?.message || "Não foi possível registrar a denúncia.");
      }
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar a denúncia.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog title={commentId ? "Denunciar comentário" : "Denunciar Spark"} close={onClose}>
      {sent ? (
        <>
          <p role="status" className="text-sm text-white/80">Denúncia registrada.</p>
          <button type="button" className={`${btn} mt-4`} onClick={onClose}>Concluir</button>
        </>
      ) : (
        <form onSubmit={submit}>
          <label className="block text-sm font-semibold" htmlFor="spark-report-reason">Motivo da denúncia</label>
          <select id="spark-report-reason" className={`${field} w-full`} value={reason} required disabled={pending} onChange={(event) => setReason(event.target.value)}>
            <option value="">Selecione um motivo</option>
            {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
          <button type="submit" className={`${btn} mt-4`} disabled={!reason || pending}>
            {pending ? "Enviando…" : "Enviar denúncia"}
          </button>
        </form>
      )}
    </Dialog>
  );
}
