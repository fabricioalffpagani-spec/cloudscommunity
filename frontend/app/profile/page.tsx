"use client";

import { RecloudCard, type Recloud } from "../components/RecloudCard";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HeaderBrand } from "../components/HeaderBrand";
import { FlameIcon } from "../components/FlameIcon";
import { HypeCount } from "../components/HypeCount";
import { ProfileInvitation } from "../components/ProfileInvitation";
import { CloudParticipantsSheet } from "../components/CloudParticipantsSheet";
import { CloudDetailsDialog } from "../components/CloudDetailsDialog";
import { CloudMediaPreview } from "../components/CloudMediaPreview";
import type { CloudMedia } from "../lib/cloud-media";
import { CloudDescriptionEditor } from "../components/CloudDescriptionEditor";
import { ProfileScheduleActions } from "../components/ProfileScheduleActions";
import { useDismissMenu } from "../lib/use-dismiss-menu";
import { filterPeople } from "../lib/filter-people";
import { LongPressHint } from "../components/LongPressHint";
import {
  SessionUserAvatar,
  getSessionUserDisplayName,
  getSessionUserHandle,
  type SessionUser,
  useSessionUser,
} from "../components/session-user";
import { MobileAppNav, MobileCloudEntryLink } from "../components/MobileAppChrome";
import { NotificationsBell } from "../components/NotificationsPanel";
import { ProfilePhotoCropper } from "../components/ProfilePhotoCropper";
import { ProfileAvatarViewer } from "../components/ProfileAvatarViewer";
import { ProfileSparks } from "./ProfileSparks";
import { Sequences } from "../sparks/sequencias/Sequences";

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15V3m-4 4 4-4 4 4M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" />
    </svg>
  );
}

function GearIcon({ s = 15 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}

function BackIcon({ s = 18 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18 8 12l7-6" />
    </svg>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-white/[0.08] bg-[#120a2e] p-6 ${className}`}>{children}</div>;
}

function Sub({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#6B7280]">{children}</h3>;
}

function Field({
  label,
  value,
  onChange,
  placeholder = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">{label}</label>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-white/[0.08] bg-[#1a0e3d] px-4 py-3 text-[14px] text-[#F9FAFB] placeholder:text-[#6B7280] outline-none transition focus:border-[#A855F7]"
      />
    </div>
  );
}

function hasCountryAndCity(location: string) {
  const [country, ...cityParts] = location.split(",");
  return Boolean(country?.trim() && cityParts.join(",").trim());
}

const DURATION_SECONDS: Record<string, number> = {
  "10min": 10 * 60,
  "30min": 30 * 60,
  "1h": 60 * 60,
  "2h": 2 * 60 * 60,
  "5h": 5 * 60 * 60,
  "24h": 24 * 60 * 60,
};

function parseDurationSeconds(duration: string) {
  return DURATION_SECONDS[duration] ?? 30 * 60;
}

function formatCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type FollowListUser = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  hypesCount?: number;
};

function FollowListModal({
  title,
  emptyMessage,
  loading,
  users,
  onClose,
  actionLabel,
  onAction,
  actioningId,
  showHypes,
  hint,
}: {
  title: string;
  emptyMessage: string;
  loading: boolean;
  users: FollowListUser[];
  onClose: () => void;
  actionLabel?: string;
  onAction?: (user: FollowListUser) => void;
  actioningId?: string | null;
  showHypes?: boolean;
  hint?: string;
}) {
  const [query, setQuery] = useState("");
  const visibleUsers = filterPeople(users, query);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="absolute left-1/2 top-1/2 flex max-h-[calc(100dvh-3rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#1a0e3d] p-4 sm:p-6"
        style={{ width: "calc(100% - 3rem)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[18px] font-bold">{title}</h3>
          <button type="button" onClick={onClose} className="text-white/50 transition hover:text-white" aria-label="Fechar">
            <XIcon />
          </button>
        </div>
        {hint && <p className="mb-4 text-[12px] leading-relaxed text-white/55">{hint}</p>}
        {!showHypes && <input type="search" aria-label={`Pesquisar ${title.toLowerCase()}`} placeholder="Buscar por nome ou @username" value={query} onChange={(event) => setQuery(event.target.value)} className="mb-3 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-[#A855F7]" />}
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-purple pr-1">
          {loading ? (
            <p className="py-4 text-center text-white/50">Carregando...</p>
          ) : users.length === 0 ? (
            <p className="py-4 text-center text-white/50">{emptyMessage}</p>
          ) : visibleUsers.length === 0 ? (
            <p className="py-4 text-center text-white/50">Nenhum resultado encontrado.</p>
          ) : (
            <div className="space-y-3">
              {visibleUsers.map((listedUser) => (
                <div
                  key={listedUser.id}
                  className="flex items-center gap-3 rounded-xl p-3 transition hover:bg-white/5"
                >
                  <Link href={`/users/${listedUser.username}`} className="flex min-w-0 flex-1 items-center gap-3" onClick={onClose}>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] font-bold text-white">
                    {listedUser.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={listedUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      listedUser.displayName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <p className="truncate font-semibold text-white">{listedUser.displayName}</p>
                    <p className="truncate text-sm text-white/50">@{listedUser.username}</p>
                  </div>
                  </Link>
                  {showHypes && <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center text-[#FF7A18]"><FlameIcon s={22} filled /><span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#7C3AED] px-1 text-[9px] font-extrabold leading-none text-white">{listedUser.hypesCount}</span></span>}
                  {actionLabel && onAction && <button type="button" disabled={actioningId === listedUser.id} onClick={() => onAction(listedUser)} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-[12px] font-semibold text-white/80 transition hover:border-red-400/60 hover:text-red-300 disabled:opacity-50">{actioningId === listedUser.id ? "..." : actionLabel}</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function formatMemberSince(value?: string | null) {
  if (!value) {
    return "agora";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "agora";
  }

  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(date);
}

function ProfileEmptyState() {
  return (
    <div className="mt-10 rounded-2xl border border-white/[0.06] bg-[#120a2e] p-6 text-center">
      <p className="text-[16px] font-semibold text-white">As clouds que criar aparecerão aqui.</p>
      <p className="mt-2 text-[13px] text-white/45">Você pode ocultá-las de seu perfil nas configurações.</p>
      <Link
        href="/"
        className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#22C55E]/15 px-4 py-2 text-[13px] font-semibold text-[#22C55E] transition hover:bg-[#22C55E]/25"
      >
        Explorar feed
      </Link>
    </div>
  );
}

type ProfileCloud = {
  id: string;
  authorId: string;
  title: string;
  description: string | null;
  duration: string;
  visibility: "public" | "private";
  createdAt: string;
  startedAt?: string | null;
  endedAt: string | null;
  scheduledAt: string | null;
  participantProfiles?: Array<{ id: string; name: string; username: string; avatarUrl: string | null }>;
  messagesCount?: number;
  media?: CloudMedia | null;
  status: "active" | "ended";
  href: string;
};

const CLOUD_SECTIONS = [
  { status: "live", label: "Ao vivo" },
  { status: "scheduled", label: "Agendadas" },
  { status: "ended", label: "Encerradas" },
] as const;

function profileCloudStatus(cloud: ProfileCloud, now: number) {
  if (cloud.status === "ended") return "ended";
  return cloud.scheduledAt && Date.parse(cloud.scheduledAt) > now ? "scheduled" : "live";
}

function endedLabel(endedAt: string | null, now: number) {
  if (!endedAt || !Number.isFinite(Date.parse(endedAt))) return "Encerrada";
  const ended = new Date(endedAt);
  const today = new Date(now);
  const localDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = (localDay(today) - localDay(ended)) / 86_400_000;
  if (days === 0) return "Encerrada hoje";
  if (days === 1) return "Encerrada ontem";
  if (days > 1 && days < 7) return `Encerrada há ${days} dias`;
  return `Encerrada em ${ended.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}`;
}

function formatProfileCountdown(seconds: number) {
  if (seconds < 3600) return formatCountdown(seconds);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${Math.floor(seconds / 3600)}h ${String(minutes).padStart(2, "0")}m`;
}

const CLOUD_REPORT_REASONS = ["Spam ou publicidade", "Discurso de ódio", "Assédio ou bullying", "Conteúdo violento ou perturbador", "Informação falsa", "Conteúdo sexual inapropriado", "Ameaças", "Outro"];

function ProfileCloudCard({ cloud, now, viewerId, authorHandle, authorAvatarUrl, onDelete, onReminderActivated }: { cloud: ProfileCloud; now: number; viewerId?: string; authorHandle: string; authorAvatarUrl?: string | null; onDelete?: (cloud: ProfileCloud) => void; onReminderActivated?: (cloud: ProfileCloud) => void }) {
  const start = Date.parse(cloud.startedAt || cloud.scheduledAt || cloud.createdAt);
  const remainingSeconds = Math.max(parseDurationSeconds(cloud.duration) - Math.max(0, Math.floor((now - start) / 1000)), 0);
  const status = profileCloudStatus(cloud, now);
  const isEnded = status === "ended";
  const scheduledDate = cloud.scheduledAt ? new Date(cloud.scheduledAt) : null;
  const isScheduled = status === "scheduled";
  const isLive = status === "live";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissMenu(menuOpen, () => setMenuOpen(false));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [description, setDescription] = useState(cloud.description ?? null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReasons, setReportReasons] = useState<string[]>([]);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState("");
  const isHost = Boolean(viewerId && cloud.authorId === viewerId);

  const sendReport = async () => {
    if (reportReasons.length === 0 || reporting) return;
    setReporting(true);
    setReportError("");
    try {
      const response = await fetch(`/api/clouds/${encodeURIComponent(cloud.id)}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reportedId: cloud.authorId, messageId: null, messageContent: cloud.title, reasons: reportReasons }),
      });
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? "Não foi possível enviar a denúncia.");
      setReportOpen(false);
      setReportReasons([]);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Não foi possível enviar a denúncia.");
    } finally {
      setReporting(false);
    }
  };

  const statusLabel = isScheduled ? "Agendada" : isLive ? "Ao vivo" : "Encerrada";
  const statusDetail = isScheduled && scheduledDate
    ? `Estreia em ${scheduledDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}`
    : isEnded
      ? cloud.endedAt ? `em ${new Date(cloud.endedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}` : ""
      : `Encerra em ${formatCountdown(remainingSeconds)}`;
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const participants = (cloud.participantProfiles ?? []).filter((participant) => participant.id !== cloud.authorId);
  const visibleParticipants = participants.slice(0, 3);
  return (
    <article className={`relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center md:flex md:min-h-[180px] md:flex-col md:rounded-2xl md:border md:p-4 md:shadow-[0_12px_32px_rgba(2,0,12,.22)] ${isLive ? "md:border-[#C084FC] md:bg-[#321066] md:ring-1 md:ring-[#A855F7]/50" : "md:border-[#8B5CF6]/35 md:bg-[#1a0e3d]/75"} ${menuOpen ? "z-30" : "z-0"}`}>
      <MobileCloudEntryLink
        href={isEnded ? `/cloud/${cloud.id}/conversation` : cloud.href}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left min-[360px]:gap-3 md:justify-center md:py-5 md:text-center"
      >
        {cloud.media?.kind === "IMAGE" ? (
          <img src={cloud.media.url} alt="" loading="lazy" decoding="async" className="size-[46px] shrink-0 rounded-[4px] object-cover min-[360px]:size-[50px] md:hidden" />
        ) : (
          <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#21112b] text-sm font-semibold md:hidden">
            {authorAvatarUrl ? (
              <img src={authorAvatarUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
            ) : (authorHandle[1] ?? cloud.title[0])?.toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1 md:flex-none">
          <h3 lang="pt-BR" className="break-words text-[15px] font-bold leading-snug text-white [overflow-wrap:anywhere] md:text-[24px]">
            {cloud.title}
          </h3>
          <p className={`mt-0.5 text-[13px] leading-snug text-white/75 ${isEnded ? "md:mt-2" : "md:hidden"}`}>
            {isEnded ? endedLabel(cloud.endedAt, now) : authorHandle}
          </p>
        </div>
        {isLive && (
          <span aria-label={statusDetail} className="shrink-0 whitespace-nowrap text-xs text-[#efafff] tabular-nums md:hidden">
            {formatProfileCountdown(remainingSeconds)}
          </span>
        )}
      </MobileCloudEntryLink>

      <div className="flex items-center justify-end md:order-first md:w-full md:justify-between">
        <span className="hidden size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] text-xs font-bold md:flex">
          {authorAvatarUrl ? <img src={authorAvatarUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : cloud.title.slice(0, 1).toUpperCase()}
        </span>
        <div className="flex items-center md:gap-2">
          <button type="button" className="hidden -space-x-2 md:flex" aria-label="Ver participantes da Cloud" onClick={() => setParticipantsOpen(true)} disabled={!participants.length}>
            {visibleParticipants.map((participant) => (
              <span key={participant.id} title={participant.name} className="grid size-7 place-items-center overflow-hidden rounded-full border-2 border-[#110825] bg-[#7C3AED] text-[10px] font-bold">
                {participant.avatarUrl ? <img src={participant.avatarUrl} alt={participant.name} loading="lazy" decoding="async" className="size-full object-cover" /> : participant.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
            {participants.length > visibleParticipants.length && (
              <span title={`${participants.length - visibleParticipants.length} participantes a mais`} className="grid size-7 place-items-center rounded-full border-2 border-[#110825] bg-[#28134e] text-[10px] font-bold">
                +{participants.length - visibleParticipants.length}
              </span>
            )}
          </button>
          <div ref={menuRef} className="relative">
            <button type="button" aria-label="Opções da Cloud" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="grid h-10 w-7 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white md:h-8">⋮</button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-50 w-56 overflow-hidden rounded-xl border border-white/15 bg-[#161616] py-1 shadow-2xl">
                <button type="button" onClick={() => { setDetailsOpen(true); setMenuOpen(false); }} className="block w-full px-4 py-2.5 text-left text-[13px] hover:bg-white/10">Informações da Cloud</button>
                {participants.length > 0 && (
                  <button type="button" onClick={() => { setParticipantsOpen(true); setMenuOpen(false); }} className="block w-full px-4 py-2.5 text-left text-[13px] hover:bg-white/10 md:hidden">Participantes da Cloud</button>
                )}
                {viewerId && !isHost && <button type="button" onClick={() => { setReportOpen(true); setMenuOpen(false); setReportError(""); }} className="w-full px-4 py-2.5 text-left text-[13px] text-red-300 hover:bg-red-500/10">Denunciar</button>}
                {isHost && onDelete && <button type="button" onClick={() => { onDelete(cloud); setMenuOpen(false); }} className="w-full px-4 py-2.5 text-left text-[13px] text-red-300 hover:bg-red-500/10">Excluir Cloud permanentemente</button>}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="hidden md:block"><CloudMediaPreview media={cloud.media} alt={cloud.title} variant="compact" /></div>
      {!isEnded && <p className={`hidden text-center text-xs font-semibold md:block ${isLive ? "text-[#e9d5ff]" : "text-white/60"}`}>{statusLabel} {statusDetail}</p>}
      {isScheduled && cloud.scheduledAt && (
        <div className="col-span-2 w-full">
          <ProfileScheduleActions cloudId={cloud.id} scheduledAt={cloud.scheduledAt} initiallyReminded={Boolean(viewerId && cloud.participantProfiles?.some((participant) => participant.id === viewerId))} onReminderActivated={() => onReminderActivated?.(cloud)} />
        </div>
      )}
      {participantsOpen && createPortal(<CloudParticipantsSheet title={cloud.title} participants={cloud.participantProfiles ?? []} onClose={() => setParticipantsOpen(false)} />, document.body)}
      {detailsOpen && <CloudDetailsDialog onClose={() => setDetailsOpen(false)}><div className="mt-4 min-w-0 space-y-2 text-[14px] text-white/70"><p><span className="text-white/40">Duração: </span>{cloud.duration}</p><p><span className="text-white/40">Participantes: </span>{cloud.participantProfiles?.length ?? 0}</p><p><span className="text-white/40">Comentários: </span>{cloud.messagesCount ?? 0}</p><p><span className="text-white/40">Status: </span>{statusLabel}</p><p className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]"><span className="text-white/40">Descrição: </span>{description?.trim() || "Sem descrição."}</p><CloudMediaPreview media={cloud.media} alt={cloud.title} variant="dialog" /></div>{isHost && <CloudDescriptionEditor cloudId={cloud.id} description={description} onSaved={setDescription} />}</CloudDetailsDialog>}
      {reportOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"><div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#15161C] p-5"><div className="flex items-center justify-between gap-4"><h2 className="text-[18px] font-bold">Denunciar Cloud</h2><button type="button" onClick={() => setReportOpen(false)} className="text-xl text-white/50">×</button></div><p className="mt-2 text-[13px] leading-relaxed text-white/60">Selecione os motivos. A denúncia será encaminhada para cloudscomunidade@gmail.com.</p><div className="mt-4 space-y-2">{CLOUD_REPORT_REASONS.map((reason) => <label key={reason} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[13px] text-white/80"><input type="checkbox" checked={reportReasons.includes(reason)} onChange={() => setReportReasons((current) => current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason])} className="h-4 w-4 accent-[#A855F7]" />{reason}</label>)}</div>{reportError && <p role="alert" className="mt-3 text-[13px] text-red-300">{reportError}</p>}<div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setReportOpen(false)} className="rounded-full px-4 py-2 text-[13px] text-white/70">Cancelar</button><button type="button" disabled={reportReasons.length === 0 || reporting} onClick={() => void sendReport()} className="rounded-full bg-red-500 px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">{reporting ? "Enviando..." : "Enviar denúncia"}</button></div></div></div>}
    </article>
  );
}

export default function ProfilePage() {
  const { user, status, refresh, applyUser, decrementCloudCount } = useSessionUser();
  const [editing, setEditing] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useDismissMenu(profileMenuOpen, () => setProfileMenuOpen(false));
  const [shareStatus, setShareStatus] = useState<"copied" | "failed" | null>(null);
  const [clouds, setClouds] = useState<ProfileCloud[]>([]);
  const [cloudFilter, setCloudFilter] = useState<"all" | "reclouds" | "invites">("all");
  const [publication, setPublication] = useState<"clouds" | "sparks" | "sequences">("clouds");
  const [profileSequence, setProfileSequence] = useState<string | null>(null);
  const [reclouds, setReclouds] = useState<Recloud[]>([]);
  const [recloudsLoading, setRecloudsLoading] = useState(false);
  const [cloudsLoading, setCloudsLoading] = useState(true);
  const [cloudToDelete, setCloudToDelete] = useState<ProfileCloud | null>(null);
  const [queueCloud, setQueueCloud] = useState<ProfileCloud | null>(null);
  const [deletingCloud, setDeletingCloud] = useState(false);
  const [deleteCloudError, setDeleteCloudError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState({
    name: "",
    bio: "",
    location: "",
    avatarUrl: "" as string | null,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [followersModalOpen, setFollowersModalOpen] = useState(false);
  const [followingModalOpen, setFollowingModalOpen] = useState(false);
  const [followersList, setFollowersList] = useState<FollowListUser[]>([]);
  const [followingList, setFollowingList] = useState<FollowListUser[]>([]);
  const [loadingFollowers, setLoadingFollowers] = useState(false);
  const [loadingFollowing, setLoadingFollowing] = useState(false);
  const [hypesModalOpen, setHypesModalOpen] = useState(false);
  const [hypesList, setHypesList] = useState<FollowListUser[]>([]);
  const [loadingHypes, setLoadingHypes] = useState(false);
  const [actioningUserId, setActioningUserId] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated" && user?.isGuest) {
      window.location.replace("/signup?from=interaction&returnTo=%2Fprofile");
    }
  }, [status, user?.isGuest]);

  useEffect(() => {
    if (!user || editing) {
      return;
    }

    setDraft({
      name: user.displayName || user.name || "",
      bio: user.bio ?? "",
      location: user.location ?? "",
      avatarUrl: user.avatarUrl,
    });
  }, [user, editing]);

  useEffect(() => {
    if (!user?.username) return;
    let cancelled = false;
    setRecloudsLoading(true);
    void fetch(`/api/users/${encodeURIComponent(user.username)}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload: { user?: { reclouds?: Recloud[] } } | null) => { if (!cancelled) setReclouds(payload?.user?.reclouds ?? []); })
      .catch(() => { if (!cancelled) setReclouds([]); })
      .finally(() => { if (!cancelled) setRecloudsLoading(false); });
    return () => { cancelled = true; };
  }, [user?.username]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    let cancelled = false;

    const loadClouds = async (showLoading = true) => {
      if (showLoading) setCloudsLoading(true);

      try {
        const response = await fetch("/api/clouds/mine", {
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null) as { ok?: boolean; clouds?: ProfileCloud[] } | null;

        if (!cancelled) {
          setClouds(response.ok && Array.isArray(payload?.clouds) ? payload.clouds.filter((cloud) => !(cloud.status === "ended" && cloud.visibility === "private")) : []);
        }
      } catch {
        if (!cancelled) {
          setClouds([]);
        }
      } finally {
        if (!cancelled && showLoading) {
          setCloudsLoading(false);
        }
      }
    };

    void loadClouds();
    const refreshMembership = () => void loadClouds(false);
    window.addEventListener("clouds:membership-changed", refreshMembership);
    return () => {
      cancelled = true;
      window.removeEventListener("clouds:membership-changed", refreshMembership);
    };
  }, [user?.id]);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const loadFollowList = async (
    kind: "followers" | "following",
  ) => {
    if (!user) {
      return;
    }

    const setLoading = kind === "followers" ? setLoadingFollowers : setLoadingFollowing;
    const setList = kind === "followers" ? setFollowersList : setFollowingList;

    setLoading(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(user.username)}/${kind}`, {
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; users?: FollowListUser[] } | null;

      if (response.ok && payload?.ok && Array.isArray(payload.users)) {
        setList(payload.users);
      } else {
        setList([]);
      }
    } catch {
      setList([]);
    } finally {
      setLoading(false);
    }
  };

  const openFollowersModal = () => {
    setFollowersModalOpen(true);
    void loadFollowList("followers");
  };

  const openFollowingModal = () => {
    setFollowingModalOpen(true);
    void loadFollowList("following");
  };

  const openHypesModal = async () => {
    if (!user) return;
    setHypesModalOpen(true);
    setLoadingHypes(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(user.username)}/hypes`, { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { ok?: boolean; users?: FollowListUser[] } | null;
      setHypesList(response.ok && payload?.ok && Array.isArray(payload.users) ? payload.users : []);
    } finally { setLoadingHypes(false); }
  };

  const deleteCloud = async () => {
    if (!cloudToDelete) return;
    setDeletingCloud(true);
    setDeleteCloudError("");
    try {
      const response = await fetch(`/api/clouds/${encodeURIComponent(cloudToDelete.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message ?? "Não foi possível excluir a cloud.");
      setClouds((current) => current.filter((cloud) => cloud.id !== cloudToDelete.id));
      decrementCloudCount();
      setCloudToDelete(null);
      void refresh();
    } catch (error) {
      setDeleteCloudError(error instanceof Error ? error.message : "Não foi possível excluir a cloud.");
    } finally {
      setDeletingCloud(false);
    }
  };

  const removeFollower = async (listedUser: FollowListUser) => {
    if (!user) return;
    setActioningUserId(listedUser.id);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(user.username)}/followers/${encodeURIComponent(listedUser.id)}`, { method: "DELETE" });
      if (!response.ok) return;
      setFollowersList((current) => current.filter((item) => item.id !== listedUser.id));
      await refresh();
    } finally { setActioningUserId(null); }
  };

  const unfollowUser = async (listedUser: FollowListUser) => {
    setActioningUserId(listedUser.id);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(listedUser.username)}/follow`, { method: "DELETE" });
      if (!response.ok) return;
      setFollowingList((current) => current.filter((item) => item.id !== listedUser.id));
      await refresh();
    } finally { setActioningUserId(null); }
  };

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProfileError("Escolha uma imagem para a foto de perfil.");
      return;
    }
    if (file.size > 10_000_000) {
      setProfileError("A foto deve ter no máximo 10 MB.");
      return;
    }
    if (cropSource) URL.revokeObjectURL(cropSource);
    setCropSource(URL.createObjectURL(file));
    setProfileError(null);
  };
  const closeCropper = () => {
    if (cropSource) URL.revokeObjectURL(cropSource);
    setCropSource(null);
  };
  const confirmCrop = (avatarUrl: string) => {
    setDraft((current) => ({ ...current, avatarUrl }));
    closeCropper();
  };

  const saveProfile = async () => {
    const location = draft.location.trim();
    const locationChanged = location !== (user?.location?.trim() ?? "");
    if (locationChanged && location && !hasCountryAndCity(location)) {
      setProfileError("Informe a região no formato País, cidade.");
      return;
    }
    setSavingProfile(true);
    setProfileError(null);

    try {
      const response = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: draft.name.trim(),
          bio: draft.bio.trim(),
          ...(locationChanged ? { location } : {}),
          avatarUrl: draft.avatarUrl,
        }),
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; message?: string; user?: SessionUser } | null;
      if (!response.ok || payload?.ok === false || !payload?.user) {
        setProfileError(payload?.message || "Não foi possível salvar o perfil.");
        return;
      }
      applyUser(payload.user);
      setEditing(false);
    } catch {
      setProfileError("Não foi possível salvar o perfil. Tente novamente.");
    } finally {
      setSavingProfile(false);
    }
  };

  const displayName = getSessionUserDisplayName(user);
  const handle = getSessionUserHandle(user);
  const followers = user?.followersCount ?? 0;
  const following = user?.followingCount ?? 0;
  const cloudsCount = user?.cloudsCount ?? 0;
  const hypesCount = user?.hypesCount ?? 0;
  const memberSince = formatMemberSince(user?.createdAt);
  const region = user?.location || "Sem região informada";
  const bio = user?.bio?.trim() || "Nenhuma bio cadastrada ainda.";
  const loading = status === "loading" || !user || user.isGuest;
  const publicProfilePath = user?.username ? `/users/${encodeURIComponent(user.username)}` : null;
  const profileMenuAction = "block w-full rounded-md px-3 py-2.5 text-left text-sm hover:bg-white/10";

  async function shareProfile() {
    if (!publicProfilePath) return;
    setShareStatus(null);
    const url = new URL(publicProfilePath, window.location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ title: displayName, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("copied");
    } catch {
      setShareStatus("failed");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen text-white"
        style={{ background: "#000" }}>
        <div className="sticky top-0 z-30 flex items-center justify-between bg-transparent px-5 py-4 md:hidden">
          <Link href="/" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10">
            <BackIcon s={20} />
          </Link>
          <div className="flex items-center gap-3">
            <NotificationsBell buttonClassName="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10" />
            <Link href="/settings" aria-label="Configurações" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10">
              <GearIcon s={20} />
            </Link>
          </div>
        </div>
        <div className="mx-auto max-w-[680px] px-5 pb-32 pt-10">
          <div className="rounded-2xl border border-white/[0.06] bg-[#120a2e] p-8 text-center text-white/55">
            Loading your profile...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="relative z-40 mx-auto flex max-w-[680px] items-center justify-between px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] md:hidden">
        <Link href="/" aria-label="Início" className="flex items-center gap-3 text-[23px] font-bold">
          <img src="/logo_clouds.png" alt="" className="size-9 object-contain" />
          Perfil
        </Link>
        <div ref={profileMenuRef} className="relative">
          <button
            type="button"
            aria-label="Opções do perfil"
            aria-expanded={profileMenuOpen}
            onClick={() => setProfileMenuOpen((open) => !open)}
            className="grid size-11 place-items-center rounded-xl transition hover:bg-white/10"
          >
            <GearIcon s={24} />
          </button>
          <div hidden={!profileMenuOpen} className="absolute right-0 top-full w-52 rounded-xl border border-white/15 bg-[#161616] p-1 shadow-xl">
            <Link href="/settings" className={profileMenuAction}>Configurações</Link>
            <NotificationsBell openFromUrl label="Notificações" buttonClassName={`${profileMenuAction} [&>svg]:hidden`} />
            <button type="button" className={profileMenuAction} onClick={() => { setPublication("clouds"); setCloudFilter("reclouds"); setProfileMenuOpen(false); }}>Reclouds</button>
            <button type="button" className={profileMenuAction} onClick={() => { setPublication("clouds"); setCloudFilter("invites"); setProfileMenuOpen(false); }}>Meus Convites</button>
            <Link href="/sparks?saved=1" className={profileMenuAction}>Sparks salvos</Link>
            <button type="button" className={profileMenuAction} onClick={() => { setProfileMenuOpen(false); openHypesModal(); }}>Hypes recebidos</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[680px] px-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-5 md:pb-32">
        <section aria-label="Sobre o perfil" className="mt-4 px-1 md:mt-10 md:text-center">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 md:flex md:flex-col md:items-center">
            <div className="row-span-2 self-center">
              <ProfileAvatarViewer avatarUrl={user.avatarUrl} name={displayName}>
                <span className="block rounded-full bg-gradient-to-br from-[#f04cff] via-[#bd00f2] to-[#8e35ff] p-[2.5px]">
                  <span className="block rounded-full bg-black p-[5px]">
                    <SessionUserAvatar user={user} size={88} className="max-[359px]:size-[72px]!" />
                  </span>
                </span>
              </ProfileAvatarViewer>
            </div>
            <div className="min-w-0 self-end md:mt-3 md:self-auto">
              <h1 className="break-words text-[23px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] md:text-3xl">{displayName}</h1>
              <p className="mt-0.5 break-words text-[14px] text-white/75 [overflow-wrap:anywhere]">{handle}</p>
              <p className="mt-1 max-w-[380px] break-words text-[14px] leading-snug text-white/85 [overflow-wrap:anywhere] md:mt-2">{bio}</p>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-white/85 md:mt-4 md:justify-center md:gap-6">
              <button type="button" onClick={openFollowersModal} className="text-[13px] transition hover:text-white md:text-sm">
                <strong className="mr-1 text-base text-white md:block md:text-xl">{followers}</strong> seguidores
              </button>
              <button type="button" onClick={openFollowingModal} className="text-[13px] transition hover:text-white md:text-sm">
                <strong className="mr-1 text-base text-white md:block md:text-xl">{following}</strong> seguindo
              </button>
              <div className="hidden text-sm md:block">
                <strong className="block text-xl text-white">{cloudsCount}</strong> Clouds
              </div>
              <div className="hidden md:block">
                <LongPressHint hint="Total de hypes recebidos em suas Clouds">
                  <button type="button" onClick={openHypesModal} className="text-sm transition hover:text-white">
                    <span className="block text-xl font-bold text-white"><HypeCount count={hypesCount} /></span> Hypes
                  </button>
                </LongPressHint>
              </div>
            </div>
          </div>
          <p className="mt-3 hidden text-sm text-white/75 md:block">{region} · Desde {memberSince}</p>

          <div className="mx-auto mt-3 flex max-w-[28rem] gap-2 md:mt-5">
            <button type="button" onClick={() => setEditing(true)} className="min-h-10 flex-1 rounded-[13px] bg-[#262626] px-4 text-[16px] font-semibold transition hover:bg-[#343434]">
              Editar perfil
            </button>
            <button type="button" aria-label="Compartilhar perfil" disabled={!publicProfilePath} onClick={() => void shareProfile()} className="grid w-11 shrink-0 place-items-center rounded-[13px] bg-[#262626] transition hover:bg-[#343434] disabled:opacity-50">
              <ShareIcon />
            </button>
          </div>
          {shareStatus && (
            <p role="status" className="mt-2 text-sm text-white/75">
              {shareStatus === "copied" ? "Link do perfil copiado." : publicProfilePath && <Link href={publicProfilePath} className="underline">Abrir link público do perfil</Link>}
            </p>
          )}
        </section>

        <div className="mt-4 md:mt-8">
          <nav aria-label="Publicações do perfil" className="grid grid-cols-3 border-b border-white/25 text-center text-[15px] md:mb-4">
            {([["clouds", "Cloudchats"], ["sparks", "Sparks"], ["sequences", "Sequências"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={publication === value} onClick={() => {
                setPublication(value);
                if (value === "clouds") setCloudFilter("all");
                if (value !== "sequences") setProfileSequence(null);
              }} className={`relative px-1 py-3 ${publication === value ? "font-bold after:absolute after:inset-x-[14%] after:bottom-[-1px] after:h-[3px] after:rounded-t after:bg-[#d889ff]" : "text-white/65 hover:text-white"}`}>{label}</button>
            ))}
          </nav>
          {publication === "sparks" ? <ProfileSparks key={user.id} /> : publication === "sequences" ? (
            <Sequences key={`${user.id}:${profileSequence ?? "list"}`} id={profileSequence} onlyMine onProfileSelection={setProfileSequence} />
          ) : <>
          <div className="hidden md:block">
            <Link href="/sparks?saved=1" className="mb-3 inline-block text-sm text-purple-200">Sparks salvos</Link>
            <div role="tablist" aria-label="Conteúdo do perfil" className="mb-6 flex justify-center gap-2">
              {([["all", "Minhas Clouds"], ["reclouds", "Reclouds"], ["invites", "Meus Convites"]] as const).map(([value, label]) => (
                <button key={value} type="button" role="tab" aria-selected={cloudFilter === value} onClick={() => setCloudFilter(value)} className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold hover:bg-white/10 aria-selected:border-purple-500 aria-selected:bg-purple-800">{label}</button>
              ))}
            </div>
          </div>
          {cloudFilter !== "all" && <h2 className="px-1.5 pt-4 text-base font-bold md:hidden">{cloudFilter === "invites" ? "Meus Convites" : "Reclouds"}</h2>}
          {cloudFilter === "invites" ? <ProfileInvitation /> : cloudFilter === "reclouds" ? (
            recloudsLoading ? <p className="py-5 text-center text-white/60">Carregando Reclouds...</p>
              : reclouds.length ? <div className="grid gap-3 pt-3">{reclouds.map((cloud) => <RecloudCard key={cloud.id} cloud={cloud} onRemoved={(id) => setReclouds((current) => current.filter((item) => item.id !== id))} />)}</div>
              : <p className="py-8 text-center text-white/60">Você ainda não republicou nenhuma Cloud.</p>
          ) : cloudsLoading ? (
            <p role="status" className="px-4 py-6 text-center text-sm text-white/65">Carregando suas Clouds...</p>
          ) : clouds.length > 0 ? (
            <div className="space-y-4 px-1.5 pt-4 min-[360px]:space-y-5 md:space-y-3 md:px-0 md:pt-0">
              {CLOUD_SECTIONS.map(({ status, label }) => {
                const entries = clouds.filter((cloud) => profileCloudStatus(cloud, now) === status);
                if (!entries.length) return null;
                return (
                  <section key={status} aria-labelledby={`profile-clouds-${status}`}>
                    <h2 id={`profile-clouds-${status}`} className="mb-2 text-base font-bold min-[360px]:mb-2.5 md:sr-only">{label}</h2>
                    <div className="grid divide-y divide-white/10">
                      {entries.map((cloud) => (
                        <div key={cloud.id} className="min-w-0 py-2 first:pt-0 last:pb-0 md:py-3">
                        <ProfileCloudCard
                          cloud={cloud}
                          now={now}
                          viewerId={user.id}
                          authorHandle={handle}
                          authorAvatarUrl={user.avatarUrl}
                          onReminderActivated={setQueueCloud}
                          onDelete={(endedCloud) => { setDeleteCloudError(""); setCloudToDelete(endedCloud); }}
                        />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="min-h-48 px-4 py-12 text-center"><p className="text-[15px] font-medium text-white">Você ainda não publicou nenhuma Cloud.</p>{user && <Link href="/?create=1" className="mt-5 inline-flex rounded-full bg-[#9333EA] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#7C3AED]">Crie uma cloud</Link>}</div>
          )}
          </>}
        </div>
      </main>

      {queueCloud && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-5" role="dialog" aria-modal="true" aria-labelledby="queue-cloud-title"><div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#171821] p-5 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><div className="mb-2 inline-flex rounded-full bg-[#9333EA]/20 p-2 text-[#D8B4FE]"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg></div><h2 id="queue-cloud-title" className="text-lg font-bold text-white">Você entrou na fila</h2><p className="mt-1 text-sm leading-relaxed text-white/65">Você será notificado quando “{queueCloud.title}” estrear.</p></div><button type="button" onClick={() => setQueueCloud(null)} aria-label="Fechar" className="text-xl text-white/50">×</button></div><div className="mt-5 border-t border-white/10 pt-4"><p className="text-xs font-semibold uppercase tracking-wider text-white/45">Participantes aguardando</p><div className="mt-3 max-h-48 space-y-2 overflow-y-auto">{[...(queueCloud.participantProfiles ?? []), ...(user?.id && !queueCloud.participantProfiles?.some((participant) => participant.id === user.id) ? [{ id: user.id, name: user.displayName, username: user.username, avatarUrl: user.avatarUrl }] : [])].map((participant) => <div key={participant.id} className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#9333EA] text-xs font-bold">{participant.avatarUrl ? <img src={participant.avatarUrl} alt="" className="h-full w-full object-cover" /> : participant.name.slice(0, 1)}</span><span className="text-sm font-medium text-white">{participant.name}</span></div>)}</div></div><button type="button" onClick={() => setQueueCloud(null)} className="mt-5 w-full rounded-full bg-[#9333EA] py-2.5 text-sm font-semibold text-white">Entendi</button></div></div>}

      {cloudToDelete && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="delete-cloud-title">
          <div className="box-border max-h-[calc(100dvh-3rem)] max-w-sm overflow-y-auto rounded-3xl border border-white/10 bg-[#15161C] p-5 shadow-2xl sm:p-6" style={{ width: "calc(100vw - 48px)" }}>
            <h2 id="delete-cloud-title" className="text-[18px] font-bold text-white">Excluir Cloud?</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-white/60">“{cloudToDelete.title}” será removida da plataforma, não ficará mais disponível em Leia e também será removida permanentemente do seu perfil.</p>
            {deleteCloudError && <p role="alert" className="mt-3 text-[13px] text-red-300">{deleteCloudError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={deletingCloud} onClick={() => setCloudToDelete(null)} className="rounded-full px-4 py-2 text-[13px] font-semibold text-white/65 transition hover:text-white">Cancelar</button>
              <button type="button" disabled={deletingCloud} onClick={() => void deleteCloud()} className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-500 disabled:opacity-50">{deletingCloud ? "Excluindo..." : "Excluir"}</button>
            </div>
          </div>
        </div>
      , document.body)}

      {followersModalOpen && (
        <FollowListModal
          title="Seguidores"
          emptyMessage="Nenhum seguidor ainda"
          loading={loadingFollowers}
          users={followersList}
          onClose={() => setFollowersModalOpen(false)}
          actionLabel="Remover seguidor"
          onAction={removeFollower}
          actioningId={actioningUserId}
        />
      )}

      {followingModalOpen && (
        <FollowListModal
          title="Seguindo"
          emptyMessage="Não seguindo ninguém ainda"
          loading={loadingFollowing}
          users={followingList}
          onClose={() => setFollowingModalOpen(false)}
          actionLabel="Deixar de seguir"
          onAction={unfollowUser}
          actioningId={actioningUserId}
        />
      )}

      {hypesModalOpen && <FollowListModal title="Hypes recebidos" hint="Total de hypes recebidos em suas Clouds. Você pode ocultar essa informação do seu perfil nas configurações" emptyMessage="Nenhum hype recebido ainda" loading={loadingHypes} users={hypesList} onClose={() => setHypesModalOpen(false)} showHypes />}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-[520px] rounded-t-3xl border border-white/[0.06] bg-[#1a0e3d] p-6 sm:rounded-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-[17px] font-bold">Edit profile</h3>
              <button onClick={() => { closeCropper(); setEditing(false); }} className="text-white/40 transition hover:text-white">
                <XIcon />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <Field label="Name" value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} placeholder="Your name" />
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Bio</label>
                <textarea
                  value={draft.bio}
                  onChange={(event) => setDraft({ ...draft, bio: event.target.value })}
                  rows={3}
                  className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#22124a] px-4 py-3 text-[14px] text-white outline-none transition focus:border-[#9333EA]"
                />
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Região</p>
                <p className="mt-1 text-[14px] text-white/75">{draft.location || "Não definida"}</p>
                <p className="mt-1 text-[12px] text-white/45">A cidade é definida pela localização nativa do dispositivo.</p>
                <Link href="/settings?section=perfil" className="mt-2 inline-block text-[12px] font-semibold text-[#C084FC] hover:text-white">Definir localização nas configurações</Link>
              </div>
              <input ref={photoInputRef} id="profile-avatar-input" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handlePhotoChange} />
              <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] text-lg font-bold text-white">
                  {draft.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={draft.avatarUrl} alt="Prévia da foto de perfil" className="h-full w-full object-cover" />
                  ) : (
                    draft.name.trim().charAt(0).toUpperCase() || "?"
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white">Foto de perfil</p>
                  <p className="mt-0.5 text-[12px] text-white/50">JPG, PNG ou WebP de até 10 MB.</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <label htmlFor="profile-avatar-input" className="cursor-pointer rounded-full border border-white/15 px-3 py-2 text-[12px] font-semibold text-white/80 transition hover:border-[#A855F7] hover:text-white">Alterar</label>
                  <button
                    type="button"
                    onClick={saveProfile}
                    disabled={savingProfile}
                    className="rounded-full bg-[#9333EA] px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingProfile ? "Salvando..." : "Salvar"}
                  </button>
                </div>
              </div>
              {profileError && <p className="text-[13px] text-red-300" role="alert">{profileError}</p>}
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => { closeCropper(); setEditing(false); }}
                className="flex-1 rounded-full border border-white/10 py-3 text-[14px] font-semibold text-white/70 transition hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveProfile}
                disabled={savingProfile}
                className="flex-1 rounded-full bg-[#9333EA] py-3 text-[14px] font-semibold text-white transition hover:bg-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingProfile ? "Salvando..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
      <ProfilePhotoCropper source={cropSource} onCancel={closeCropper} onConfirm={confirmCrop} />
      <MobileAppNav active="profile" minimal iconOnly />
    </div>
  );
}


