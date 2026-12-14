"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Dialog, btn, request } from "../juntos/room-ui";
import type { Destination } from "../juntos/SendSparkButton";

type SequenceDestination = Destination & { hostId: string; expiresAt: string };

export function AddToSequenceDialog({ sourceId, sparkId, viewerId, restricted, onClose }: {
  sourceId: string;
  sparkId: string;
  viewerId: string;
  restricted: boolean;
  onClose: () => void;
}) {
  const [rooms, setRooms] = useState<SequenceDestination[] | null>(null);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");
  const [pending, setPending] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    if (restricted) return;
    let active = true;
    void request<SequenceDestination[]>("/destinations").then((items) => {
      if (active) setRooms(items.filter((room) =>
        room.id !== sourceId && room.hostId === viewerId && Date.parse(room.expiresAt) > Date.now()
      ));
    }).catch(() => {
      if (active) {
        setRooms([]);
        setError("Não foi possível carregar suas sequências.");
      }
    });
    return () => { active = false; };
  }, [restricted, sourceId, viewerId]);

  async function add(room: SequenceDestination) {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setError("");
    try {
      const path = [sourceId, "sparks", sparkId, "add-to-sequence", room.id]
        .map(encodeURIComponent).join("/");
      await request("/" + path, "POST");
      setAdded(room.title);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível adicionar o Spark.");
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog title="Adicionar à minha sequência" close={onClose}>
      {restricted ? (
        <p className="text-sm text-white/80">Este Spark é exclusivo de uma sequência privada.</p>
      ) : added ? (
        <div className="space-y-3">
          <p role="status" className="text-sm text-white/85">Spark adicionado à sequência {added}.</p>
          <button type="button" className={btn} onClick={onClose}>Concluir</button>
        </div>
      ) : (
        <>
          {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
          {rooms === null ? <p role="status" className="text-sm">Carregando suas sequências…</p> : rooms.length ? (
            <ul className="space-y-2">
              {rooms.map((room) => {
                const alreadyAdded = room.selectedIds.includes(sparkId);
                const full = room.selectedIds.length >= room.perMember;
                return <li key={room.id}>
                  <button type="button" disabled={pending || alreadyAdded || full} onClick={() => void add(room)}
                    className="w-full rounded-xl border border-white/15 px-4 py-3 text-left text-sm hover:bg-white/10 disabled:opacity-55">
                    {room.title}
                    {(alreadyAdded || full) && <span className="ml-2 text-xs text-white/65">{alreadyAdded ? "Já adicionado" : "Sem vagas"}</span>}
                  </button>
                </li>;
              })}
            </ul>
          ) : !error && (
            <div className="space-y-3 text-sm">
              <p>Você ainda não tem outra sequência aberta.</p>
              <Link className="text-fuchsia-200 underline" href="/sparks/sequencias?mine=1">Abrir minhas sequências</Link>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
