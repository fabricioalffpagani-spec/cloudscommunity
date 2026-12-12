"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "./room-ui";

export type Destination = {
  id: string;
  title: string;
  hostName: string;
  opensAt: string;
  expiresAt?: string | null;
  perMember: number;
  selectedIds: string[];
};

export function useSparkDestinations(userId?: string) {
  const [snapshot, setSnapshot] = useState<{ userId: string; rooms: Destination[] }>();
  const version = useRef(0);
  const refresh = useCallback(async () => {
    if (!userId) return;
    const current = ++version.current;
    try {
      const rooms = await request<Destination[]>("/destinations");
      if (current === version.current && Array.isArray(rooms)) setSnapshot({ userId, rooms });
    } catch {
      // An unavailable room directory should not interrupt video playback.
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    void refresh();
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 10000);
    window.addEventListener("focus", refresh);
    return () => { ++version.current; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [userId, refresh]);
  const rooms = snapshot?.userId === userId ? snapshot?.rooms ?? [] : [];
  return { rooms, refresh };
}

export function SendSparkButton({ sparkId, rooms, refresh }: {
  sparkId: string;
  rooms: Destination[];
  refresh: () => Promise<void>;
}) {
  const [choice, setChoice] = useState("");
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const available = rooms.filter(r => Date.parse(r.expiresAt ?? r.opensAt) > Date.now());
  const room = available.find(r => r.id === choice) ?? available[0];
  if (!room) return null;
  const sent = room.selectedIds.includes(sparkId);
  const left = Math.max(0, room.perMember - room.selectedIds.length);
  async function send(target: Destination) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      await request("/" + target.id + "/queue/" + sparkId, "POST");
      await refresh();
      window.alert((target.expiresAt ? "Spark adicionado à sequência de " : "Spark enviado para sala de ") + target.hostName);
    } catch (e) {
      window.alert((e as Error).message);
      await refresh();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return <div className="mt-2 flex min-w-0 flex-col items-start gap-1">
    {available.length > 1 && <select aria-label="Sala de destino" value={room.id} disabled={pending}
      onChange={event => setChoice(event.target.value)} className="max-w-full rounded-lg bg-[#251c32] p-1 text-xs text-white">
      {available.map(r => <option key={r.id} value={r.id}>{r.title} · {r.hostName}</option>)}
    </select>}
    <button type="button" disabled={pending || sent || left === 0} onClick={() => void send(room)}
      title={room.title + " · " + room.hostName}
      className="rounded-xl bg-purple-700 px-3 py-2 text-left text-xs font-semibold text-white hover:bg-purple-600 disabled:bg-[#40364e]">
      <span className="block">{pending ? "Enviando…" : sent ? "Na sequência" : "Enviar para a sequência"}</span>{" "}
      <span className="block font-normal">{left === 1 ? "1 Spark restante" : left + " Sparks restantes"}</span>
    </button>
  </div>;
}
