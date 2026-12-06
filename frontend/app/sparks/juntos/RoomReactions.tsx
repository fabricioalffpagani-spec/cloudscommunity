"use client";

import { useEffect, useId, useRef, useState } from "react";
import { request, type RoomReaction } from "./room-ui";
import styles from "./RoomReactions.module.css";

const choices = [
  ["❤️", "Coração"], ["😂", "Risada"], ["🔥", "Fogo"],
  ["👏", "Palmas"], ["😍", "Amei"], ["😮", "Surpresa"],
] as const;
const lifetime = 6000;

function FloatingEmoji({ reaction, age }: { reaction: RoomReaction; age: number }) {
  const [delay] = useState(() => -Math.max(0, age));
  const lane = parseInt(reaction.id.slice(0, 4), 16) % 80;
  return <span className={styles.float} style={{ left: (10 + lane) + "%", animationDelay: delay + "ms" }}>
    {reaction.emoji}
  </span>;
}

export function RoomReactions({ roomId, reactions, now }: {
  roomId: string; reactions: RoomReaction[]; now: number;
}) {
  const [open, setOpen] = useState(false);
  const [local, setLocal] = useState<RoomReaction[]>([]);
  const [error, setError] = useState("");
  const pickerId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  async function send(emoji: string) {
    setOpen(false);
    toggle.current?.focus();
    setError("");
    try {
      const result = await request<RoomReaction>("/" + roomId + "/reactions", "POST", { emoji });
      setLocal(previous => [...previous.filter(r => now - Date.parse(r.createdAt) < lifetime).slice(-39), result]);
    } catch (e) { setError((e as Error).message); }
  }
  const events = new Map([...reactions, ...local].map(r => [r.id, r]));
  return <div ref={root} className="relative mt-3" onKeyDown={event => {
    if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); }
  }}>
    <div aria-hidden="true" data-testid="floating-reactions" className="pointer-events-none absolute inset-x-0 bottom-full z-10 h-32 overflow-hidden">
      {Array.from(events.values()).map(r => {
        const age = now - Date.parse(r.createdAt);
        return age < lifetime && <FloatingEmoji key={r.id} reaction={r} age={age} />;
      })}
    </div>
    <button ref={toggle} type="button" aria-expanded={open} aria-controls={pickerId}
      className="rounded-full border border-purple-400/40 px-3 py-1.5 text-sm font-semibold text-purple-100 hover:bg-purple-500/20"
      onClick={() => setOpen(value => !value)}><span aria-hidden="true">☺ </span>Emojis</button>
    {open && <div id={pickerId} role="group" aria-label="Escolher reação" className="absolute bottom-full left-0 z-20 mb-2 flex max-w-full flex-wrap rounded-2xl border border-white/15 bg-[#251936] p-1 shadow-lg">
      {choices.map(([emoji, label]) => <button key={emoji} type="button" aria-label={label} title={label}
        className="rounded-lg p-2 text-2xl hover:bg-purple-500/25 focus-visible:bg-purple-500/25" onClick={() => void send(emoji)}>{emoji}</button>)}
    </div>}
    {error && <p role="alert" className="mt-1 text-sm text-red-200">{error}</p>}
  </div>;
}
