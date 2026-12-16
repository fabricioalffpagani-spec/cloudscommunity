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
      externalSharePrompt="Compartilhar este Spark" externalShareText={title + "\n" + url} onClose={onClose} />,
    document.body,
  );
}
