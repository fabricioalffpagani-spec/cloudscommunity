"use client";
import { useEffect, useState } from "react";
import { ForwardToContactModal, type ForwardContact } from "../../components/ForwardToContactModal";
import type { Clip } from "./room-ui";

export function ForwardSpark({ clip, roomId, sequence = false, onClose }: { clip: Clip; roomId: string; sequence?: boolean; onClose: () => void }) {
  const [contacts, setContacts] = useState<ForwardContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/users/following?compact=1", { cache: "no-store", signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) setContacts(data.users ?? []);
      }).catch(() => { if (!controller.signal.aborted) setError("Não foi possível carregar os contatos."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  const path = clip.roomOnly ? (sequence ? "/sparks/sequencias?id=" : "/sparks/juntos?room=") + roomId + "&spark=" + clip.id : "/sparks?spark=" + clip.id;
  const url = new URL(path, window.location.origin).href;
  const title = clip.caption || "Spark de " + clip.author;
  return <ForwardToContactModal title="Encaminhar Spark" preview={title} label={title} url={url}
    contacts={contacts} loading={loading} contactsError={error} externalSharePrompt="Compartilhar este Spark"
    externalShareText={title + "\n" + url} onClose={onClose} />;
}
