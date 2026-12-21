"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ForwardToContactModal, type ForwardContact } from "../../components/ForwardToContactModal";
import { useSessionUser } from "../../components/session-user";
import { isConversationForViewer, type ConversationParticipantIds } from "../../lib/direct-conversation";

type ContactConversation = ConversationParticipantIds & {
  participant: ForwardContact;
  blockedByPeer?: boolean;
  blockedByMe?: boolean;
};

export function ForwardSpark({ path, title, onClose }: { path: string; title: string; onClose: () => void }) {
  const { user } = useSessionUser();
  const viewerId = user?.isGuest ? undefined : user?.id;
  const [contacts, setContacts] = useState<ForwardContact[]>([]);
  const [loading, setLoading] = useState(Boolean(viewerId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!viewerId) return;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError(null);
      setContacts([]);
      try {
        const options = { cache: "no-store" as const, signal: controller.signal };
        const [inbox, following] = await Promise.allSettled([
          fetch("/api/direct-messages/conversations", options).then(async (response) => {
            const payload = await response.json() as { conversations?: ContactConversation[] };
            if (!response.ok || !Array.isArray(payload.conversations)) throw new Error();
            return payload.conversations;
          }),
          fetch("/api/users/following?compact=1", options).then(async (response) => {
            const payload = await response.json() as { users?: ForwardContact[] };
            if (!response.ok || !Array.isArray(payload.users)) throw new Error();
            return payload.users;
          }),
        ]);
        if (inbox.status === "rejected" && following.status === "rejected") throw new Error();
        const byId = new Map<string, ForwardContact>();
        if (following.status === "fulfilled") {
          for (const contact of following.value) {
            if (contact.id !== viewerId) byId.set(contact.id, contact);
          }
        }
        if (inbox.status === "fulfilled") {
          for (const conversation of inbox.value) {
            if (!conversation.participant || !isConversationForViewer(conversation, viewerId)) continue;
            const { participant } = conversation;
            if (conversation.blockedByMe || conversation.blockedByPeer) byId.delete(participant.id);
            else byId.set(participant.id, participant);
          }
        }
        if (!controller.signal.aborted) {
          setContacts([...byId.values()]);
          if (inbox.status === "rejected" && !byId.size) setError("Não foi possível carregar os contatos do Messages.");
        }
      } catch {
        if (!controller.signal.aborted) setError("Não foi possível carregar os contatos do Messages.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [viewerId]);

  const url = new URL(path, window.location.origin).href;
  return createPortal(
    <ForwardToContactModal title="Encaminhar Spark" preview={title} label={title} url={url} forwarded={false}
      contacts={viewerId ? contacts : []} loading={Boolean(viewerId && loading)} contactsError={viewerId ? error : null}
      extraDestinations={viewerId ? <CloudDestinations url={url} /> : undefined}
      externalSharePrompt="Compartilhar este Spark" externalShareText={title + "\n" + url} onClose={onClose} />,
    document.body,
  );
}

function CloudDestinations({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  const [clouds, setClouds] = useState<{ id: string; title: string }[]>([]);
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string[]>([]);

  async function load() {
    setOpen(true);
    setStatus("Carregando Cloudchats…");
    try {
      const response = await fetch("/api/sparks/sharing-clouds", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = await response.json() as { clouds: { id: string; title: string }[] };
      setClouds(result.clouds);
      setStatus(result.clouds.length ? "" : "Entre em um Cloudchat para enviar o Spark.");
    } catch { setStatus("Não foi possível carregar seus Cloudchats."); }
  }

  async function send(id: string) {
    if (sending || sent.includes(id)) return;
    setSending(true);
    setStatus("");
    try {
      const response = await fetch("/api/clouds/" + encodeURIComponent(id) + "/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "link", content: url, clientMessageId: crypto.randomUUID() }),
      });
      if (!response.ok) throw new Error();
      setSent((current) => [...current, id]);
      setStatus("Spark enviado ao Cloudchat.");
    } catch { setStatus("Não foi possível enviar o Spark."); }
    finally { setSending(false); }
  }

  return <section className="mb-4 space-y-2 border-b border-white/10 pb-3">
    <button type="button" aria-expanded={open} onClick={() => open ? setOpen(false) : void load()} className="text-sm font-semibold text-violet-200">Enviar a um Cloudchat</button>
    {open && <>
      {status && <p role="status" className="text-xs text-white/70">{status}</p>}
      <div className="max-h-32 space-y-1 overflow-y-auto">{clouds.map((cloud) => <button key={cloud.id} type="button" disabled={sending || sent.includes(cloud.id)}
        onClick={() => void send(cloud.id)} className="block w-full rounded-lg bg-white/5 px-3 py-2 text-left text-sm disabled:opacity-60">
        {sent.includes(cloud.id) ? "Enviado · " : ""}{cloud.title}
      </button>)}</div>
    </>}
  </section>;
}
