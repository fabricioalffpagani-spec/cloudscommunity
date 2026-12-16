"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type Room = {
  id: string;
  title: string;
  description: string;
  opensAt: string;
  hostId: string;
  hostName: string;
  hostUsername: string;
  hostAvatarUrl: string | null;
  spectator: boolean;
  capacity: number | null;
  perMember: number;
  memberCount: number;
  sparkCount: number;
  isHost: boolean;
  joined: boolean;
  banned: boolean;
};
export type Clip = {
  id: string;
  mine: boolean;
  contributedByMe?: boolean;
  availableUntil?: string | null;
  caption: string | null;
  author: string;
  liked: boolean;
  likes: number;
  commentsCount?: number;
  authorId?: string;
  authorUsername?: string;
  authorAvatarUrl?: string | null;
  width?: number;
  height?: number;
  roomOnly: boolean;
  url?: string;
  durationMs: number;
};
export type RoomReaction = { id: string; emoji: string; createdAt: string };
export type Detail = {
  room: Room;
  serverTime: number;
  queue?: Clip[];
  members?: { id: string; name: string }[];
  messages?: { id: string; author: string; body: string }[];
  reactions?: RoomReaction[];
};
export type LibraryItem = {
  id: string;
  caption: string | null;
  createdAt: string;
  media: { url: string };
};

export async function request<T>(
  path = "",
  method = "GET",
  data?: unknown,
): Promise<T> {
  const res = await fetch("/api/spark-rooms" + path, {
    method,
    cache: "no-store",
    ...(data === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || result === null)
    throw Object.assign(new Error(result?.message || "Não foi possível acessar a sala."), { status: res.status });
  return result as T;
}

export function remaining(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  return [
    days && days + "d",
    hours && hours + "h",
    minutes && minutes + "min",
    (seconds % 60) + "s",
  ]
    .filter(Boolean)
    .join(" ");
}
export const btn =
  "rounded-full bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-45";
export const secondary =
  "rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-45";
export const field =
  "mt-1 block w-full rounded-xl border border-white/20 bg-[#161124] px-3 py-2.5 text-white";
export const panel =
  "rounded-3xl border border-white/10 bg-[#171126] p-5 sm:p-6";

export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,32rem)] overflow-auto rounded-3xl border border-white/15 bg-[#1b142a] p-6 text-white backdrop:bg-black/75"
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        <button className={secondary} onClick={close} aria-label="Fechar">
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Limits({ room }: { room?: Room }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label>
        Vagas, incluindo o host
        <input
          className={field}
          name="capacity"
          type="number"
          min={1}
          step={1}
          defaultValue={room?.capacity ?? ""}
          placeholder="Sem limite"
        />
      </label>
      <label>
        Sparks por pessoa
        <input
          required
          className={field}
          name="perMember"
          type="number"
          min={1}
          step={1}
          defaultValue={room?.perMember ?? 3}
        />
      </label>
    </div>
  );
}

export function Player({ clips, elapsed, actions }: { clips: Clip[]; elapsed: number; actions?: (clip: Clip) => ReactNode }) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  let offset = elapsed;
  let current: Clip | undefined;
  for (const clip of clips) {
    if (offset < clip.durationMs) {
      current = clip;
      break;
    }
    offset -= clip.durationMs;
  }
  const position = Math.max(0, offset / 1000);
  function sync() {
    const el = video.current;
    if (!el || !el.readyState) return;
    if (Math.abs(el.currentTime - position) > 0.8) el.currentTime = position;
    if (el.paused) void el.play().catch(() => {});
  }
  useEffect(sync, [current?.id, position]);
  if (!current)
    return (
      <p className={panel}>
        {clips.length
          ? "A sequência terminou. O chat continua aberto."
          : "A sala abriu sem Sparks na sequência."}
      </p>
    );
  return (
    <div className={panel}>
      <video
        key={current.id}
        ref={video}
        src={current.url}
        onLoadedMetadata={sync}
        autoPlay
        playsInline
        muted={muted}
        className="mx-auto max-h-[62dvh] w-full rounded-xl bg-black object-contain"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-purple-300">
            Spark {clips.indexOf(current) + 1} de {clips.length}
          </p>
          {current.caption && <p>{current.caption}</p>}
          <p className="break-words text-sm text-purple-200">Enviado por {current.author}</p>
        </div>
        <button
          className={secondary}
          onClick={() => {
            setMuted(!muted);
            void video.current?.play().catch(() => {});
          }}
        >
          {muted ? "Ativar som" : "Silenciar"}
        </button>
      </div>
      {actions?.(current)}
    </div>
  );
}
