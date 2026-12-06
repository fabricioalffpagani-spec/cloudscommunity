import Link from "next/link";
import { UserAvatar } from "../../components/session-user";
import type { Room } from "./room-ui";

export function RoomCard({ room, now, onJoin }: { room: Room; now: number; onJoin: () => void }) {
  const live = Date.parse(room.opensAt) <= now;
  const full = room.capacity !== null && room.memberCount >= room.capacity;
  const actionStyle = "rounded-full bg-purple-600 px-3 py-1 text-center text-xs font-bold hover:bg-purple-500 disabled:opacity-50 sm:py-2 sm:text-sm";
  return <article className="flex aspect-square min-h-0 min-w-0 flex-col gap-1.5 overflow-hidden rounded-2xl border border-purple-300/20 bg-gradient-to-br from-[#302042] to-[#141020] p-2.5 text-white sm:gap-3 sm:rounded-3xl sm:p-5">
    <Link href={"/users/" + room.hostId} aria-label={"Perfil de " + room.hostName}
      className="flex min-w-0 shrink-0 items-center gap-2 rounded-md text-xs text-purple-200 hover:underline sm:text-sm">
      <UserAvatar size={26} user={{ id: room.hostId, displayName: room.hostName, username: room.hostUsername, avatarUrl: room.hostAvatarUrl }} />
      <span className="truncate">{room.hostName}</span>
    </Link>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <h2 className="break-words text-sm font-bold leading-tight sm:text-xl">{room.title}</h2>
      <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-snug text-white/75 sm:text-sm">{room.description}</p>
    </div>
    <p className="truncate text-[10px] text-purple-200 sm:text-xs">{live ? "Sala aberta" : new Date(room.opensAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} <span className="hidden sm:inline">· {room.memberCount}{room.capacity ? "/" + room.capacity : ""} participantes · {room.sparkCount} Sparks</span></p>
    {room.joined
      ? <Link className={actionStyle} href={"/sparks/juntos?room=" + room.id}>Entrar na sala</Link>
      : <button type="button" className={actionStyle} disabled={room.banned || full} onClick={onJoin}>{room.banned ? "Acesso removido" : full ? "Sala lotada" : "Participar"}</button>}
  </article>;
}
