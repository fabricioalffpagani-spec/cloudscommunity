"use client";

import { RecloudCard, type Recloud } from "../../components/RecloudCard";
import { MutualFollowers } from "../../components/MutualFollowers";

import Link from "next/link";
import { ProfileSparks } from "../../profile/ProfileSparks";
import { Sequences } from "../../sparks/sequencias/Sequences";
import { createPortal } from "react-dom";
import { CloudParticipantsSheet } from "../../components/CloudParticipantsSheet";
import { useEffect, useMemo, useState } from "react";
import { CLOUD_SECTIONS, formatCountdown, ProfileAvatar, ProfileCloudEntry, ShareIcon } from "../../profile/ProfilePresentation";
import { BookmarkIcon } from "../../components/ui-icons";
import { useActiveProfileSequence } from "../../lib/use-active-profile-sequence";
import { MobileAppNav } from "../../components/MobileAppChrome";
import { useParams, useRouter } from "next/navigation";
import { UserAvatar, useSessionUser } from "../../components/session-user";
import { FlameIcon } from "../../components/FlameIcon";
import { HypeCount } from "../../components/HypeCount";
import { ProfileInvitation } from "../../components/ProfileInvitation";
import { CloudDetailsDialog } from "../../components/CloudDetailsDialog";
import { CloudMediaPreview } from "../../components/CloudMediaPreview";
import type { CloudMedia } from "../../lib/cloud-media";
import { ProfileScheduleActions } from "../../components/ProfileScheduleActions";
import { LongPressHint } from "../../components/LongPressHint";
import { NotificationsBell } from "../../components/NotificationsPanel";
import { GuestCloudSignupModal } from "../../components/GuestCloudSignupModal";
import { ForwardToContactModal, type ForwardContact } from "../../components/ForwardToContactModal";
import { useDismissMenu } from "../../lib/use-dismiss-menu";
import { filterPeople } from "../../lib/filter-people";

type FollowListUser = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isFollowing: boolean;
  hypesCount?: number;
};

type PublicUserProfile = {
  reclouds?: Recloud[];
  id: string;
  username: string;
  name: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  location: string | null;
  website: string | null;
  isPrivate: boolean;
  showHypesCount: boolean;
  showArchivedClouds: boolean;
  showParticipatingNow: boolean;
  createdAt: string;
  updatedAt: string;
  followersCount: number;
  followingCount: number;
  cloudsCount: number;
  hypesCount: number;
  isFollowing: boolean;
  isFollowRequested?: boolean;
  isBlockedByMe: boolean;
  isBlockedByUser: boolean;
  isSelf: boolean;
  profileUrl: string;
  activeClouds: Array<{
    id: string;
    title: string;
    description: string | null;
    duration: string;
    createdAt: string;
    scheduledAt: string | null;
    authorId: string;
    participantProfiles: Array<{ id: string; name: string; username: string; avatarUrl: string | null }>;
    visibility: "public" | "private";
    media?: CloudMedia | null;
    href: string;
  }>;
  participatingNow: {
    id: string;
    title: string;
    duration: string;
    href: string;
  } | null;
  endedClouds: Array<{
    id: string;
    title: string;
    description: string | null;
    duration: string;
    createdAt: string;
    endedAt: string | null;
    authorId: string;
    participantProfiles: Array<{ id: string; name: string; username: string; avatarUrl: string | null }>;
    visibility: "public" | "private";
    media?: CloudMedia | null;
    href: string;
  }>;
};

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18 8 12l7-6" />
    </svg>
  );
}

function ContextualBackButton({ label = "Voltar" }: { label?: string }) {
  const router = useRouter();
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/meet");
  };

  if (label !== "Voltar") {
    return <button type="button" onClick={goBack} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#7C3AED] px-4 py-2 text-[13px] font-semibold text-white"><BackIcon />{label}</button>;
  }

  return <button type="button" aria-label="Voltar para a página anterior" onClick={goBack} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10"><BackIcon /></button>;
}

function FireIcon({ s = 20 }: { s?: number }) {
  return <FlameIcon s={s} />;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function MessageIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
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

function ProfileListRow({ user, actionLabel, onAction, actioning, showHypes = true }: { user: FollowListUser; actionLabel?: string; onAction?: () => void; actioning?: boolean; showHypes?: boolean }) {
  return <div className="flex items-center gap-3 rounded-xl p-3 transition hover:bg-white/5">
    <Link href={`/users/${user.username}`} className="flex min-w-0 flex-1 items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] font-bold text-white">{user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" /> : user.displayName.charAt(0).toUpperCase()}</div>
      <div className="min-w-0"><p className="truncate font-semibold text-white">{user.displayName}</p><p className="truncate text-sm text-white/50">@{user.username}</p></div>
    </Link>
    {showHypes && user.hypesCount !== undefined && <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center text-[#FF7A18]"><FlameIcon s={22} filled /><span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#7C3AED] px-1 text-[9px] font-extrabold leading-none text-white">{user.hypesCount}</span></span>}
    {actionLabel && onAction && <button type="button" disabled={actioning} onClick={onAction} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-[12px] font-semibold text-white/80 transition hover:border-red-400/60 hover:text-red-300 disabled:opacity-50">{actioning ? "..." : actionLabel}</button>}
  </div>;
}

function parseDurationSeconds(duration: string) {
  const map: Record<string, number> = {
    "10min": 10 * 60,
    "30min": 30 * 60,
    "2h": 2 * 60 * 60,
    "5h": 5 * 60 * 60,
    "24h": 86400, "48h": 172800,
  };

  return map[duration] ?? 30 * 60;
}

function VisitedCloudCard({ cloud, now, authorAvatarUrl, authorHandle, viewerId }: { cloud: PublicUserProfile["activeClouds"][number] | PublicUserProfile["endedClouds"][number]; now: number; authorAvatarUrl: string | null; authorHandle: string; viewerId?: string }) {
  const remainingSeconds = Math.max(parseDurationSeconds(cloud.duration) - Math.floor((now - new Date(("scheduledAt" in cloud && cloud.scheduledAt) || cloud.createdAt).getTime()) / 1000), 0);
  const ended = "endedAt" in cloud;
  const scheduledAt = "scheduledAt" in cloud ? cloud.scheduledAt : null;
  const scheduled = Boolean(!ended && scheduledAt && new Date(scheduledAt).getTime() > now);
  const live = !ended && !scheduled;
  const isHost = cloud.authorId === viewerId;

  const participants = (cloud.participantProfiles ?? []).filter((participant) => participant.id !== cloud.authorId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Spam ou publicidade");
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState("");
  const menuRef = useDismissMenu(menuOpen, () => setMenuOpen(false));
  const submitReport = async () => {
    setReporting(true); setReportError("");
    try {
      const response = await fetch(`/api/clouds/${encodeURIComponent(cloud.id)}/reports`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportedId: cloud.authorId, messageContent: cloud.title, reasons: [reportReason] }) });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "Não foi possível enviar a denúncia.");
      setReportOpen(false);
    } catch (error) { setReportError(error instanceof Error ? error.message : "Não foi possível enviar a denúncia."); }
    finally { setReporting(false); }
  };
  return (
    <article className={`relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center md:flex md:min-h-[180px] md:flex-col md:rounded-2xl md:border md:p-4 md:shadow-[0_12px_32px_rgba(2,0,12,.22)] ${live ? "md:border-[#C084FC] md:bg-[#321066] md:ring-1 md:ring-[#A855F7]/50" : "md:border-[#8B5CF6]/35 md:bg-[#1a0e3d]/75"} ${menuOpen ? "z-30" : "z-0"}`}>
      <ProfileCloudEntry href={cloud.href} title={cloud.title} media={cloud.media} authorHandle={authorHandle}
        authorAvatarUrl={authorAvatarUrl} now={now} endedAt={ended ? cloud.endedAt : undefined}
        remainingSeconds={live ? remainingSeconds : undefined} />
      <div className="flex items-center justify-end md:order-first md:w-full md:justify-between">
        <span className="hidden size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] text-xs font-bold md:flex">
          {authorAvatarUrl ? <img src={authorAvatarUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : authorHandle.slice(1, 2).toUpperCase()}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" className="hidden -space-x-2 md:flex" aria-label="Ver participantes da Cloud" onClick={() => setParticipantsOpen(true)} disabled={!participants.length}>
            {participants.slice(0, 3).map((person) => (
              <span key={person.id} className="grid size-7 place-items-center overflow-hidden rounded-full border-2 border-[#110825] bg-[#7C3AED] text-[10px] font-bold">
                {person.avatarUrl ? <img src={person.avatarUrl} alt={person.name} loading="lazy" decoding="async" className="size-full object-cover" /> : person.name.slice(0, 1)}
              </span>
            ))}
            {participants.length > 3 && <span className="grid size-7 place-items-center rounded-full border-2 border-[#110825] bg-[#28134e] text-[10px] font-bold">+{participants.length - 3}</span>}
          </button>
          <div ref={menuRef} className="relative">
            <button type="button" aria-label="Opções da Cloud" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)} className="grid h-10 w-7 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white md:h-8">⋮</button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-50 w-56 rounded-xl border border-white/15 bg-[#161616] py-1 shadow-xl">
                <button type="button" onClick={() => { setDetailsOpen(true); setMenuOpen(false); }} className="block w-full px-4 py-2.5 text-left text-[13px] hover:bg-white/10">Informações da Cloud</button>
                {participants.length > 0 && (
                  <button type="button" onClick={() => { setParticipantsOpen(true); setMenuOpen(false); }} className="block w-full px-4 py-2.5 text-left text-[13px] hover:bg-white/10 md:hidden">Participantes da Cloud</button>
                )}
                {viewerId && !isHost && (
                  <button type="button" onClick={() => { setReportOpen(true); setMenuOpen(false); }} className="block w-full px-4 py-2.5 text-left text-[13px] text-red-300 hover:bg-red-500/10">Denunciar</button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="hidden md:block"><CloudMediaPreview media={cloud.media} alt={cloud.title} variant="compact" /></div>
      {live && <p className="hidden text-center text-xs font-semibold text-[#e9d5ff] md:block">Ao vivo · Encerra em {formatCountdown(remainingSeconds)}</p>}
      {scheduled && scheduledAt && (
        <div className="col-span-2 w-full">
          <p className="text-center text-xs font-semibold text-white/60">Agendada</p>
          <ProfileScheduleActions cloudId={cloud.id} scheduledAt={scheduledAt} initiallyReminded={Boolean(viewerId && cloud.participantProfiles?.some((participant) => participant.id === viewerId))} />
        </div>
      )}
      {participantsOpen && createPortal(<CloudParticipantsSheet title={cloud.title} participants={cloud.participantProfiles ?? []} onClose={() => setParticipantsOpen(false)} />, document.body)}
      {detailsOpen && <CloudDetailsDialog onClose={() => setDetailsOpen(false)}><p className="mt-3 min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-white/70">Duração: {cloud.duration}<br/>Participantes: {participants.length}<br/>{cloud.description || "Sem descrição."}</p><CloudMediaPreview media={cloud.media} alt={cloud.title} variant="dialog" /></CloudDetailsDialog>}
      {reportOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"><div className="w-full max-w-sm rounded-2xl bg-[#15161C] p-5"><h2 className="text-lg font-bold">Denunciar Cloud</h2><select value={reportReason} onChange={(event) => setReportReason(event.target.value)} className="mt-4 w-full rounded-xl bg-white/10 p-3 text-sm">{["Spam ou publicidade", "Discurso de ódio", "Assédio ou bullying", "Conteúdo violento ou perturbador", "Informação falsa", "Outro"].map((reason) => <option key={reason}>{reason}</option>)}</select>{reportError && <p className="mt-3 text-sm text-red-300">{reportError}</p>}<div className="mt-5 flex justify-end gap-3"><button onClick={() => setReportOpen(false)}>Cancelar</button><button disabled={reporting} onClick={() => void submitReport()} className="rounded-full bg-red-500 px-4 py-2 text-sm font-semibold">{reporting ? "Enviando..." : "Enviar denúncia"}</button></div></div></div>}
    </article>
  );
}

export default function UserProfilePage() {
  const params = useParams();
  const { user: sessionUser, refresh: refreshSessionUser } = useSessionUser();
  const rawIdentifier = params?.id ?? "";
  const identifier = Array.isArray(rawIdentifier) ? rawIdentifier[0] : rawIdentifier;

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useDismissMenu(profileMenuOpen, () => setProfileMenuOpen(false));
  const [forwardOpen, setForwardOpen] = useState(false);
  const [contacts, setContacts] = useState<ForwardContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [followersModalOpen, setFollowersModalOpen] = useState(false);
  const [followingModalOpen, setFollowingModalOpen] = useState(false);
  const [followersList, setFollowersList] = useState<FollowListUser[]>([]);
  const [followingList, setFollowingList] = useState<FollowListUser[]>([]);
  const [followersQuery, setFollowersQuery] = useState("");
  const [followingQuery, setFollowingQuery] = useState("");
  const [loadingFollowers, setLoadingFollowers] = useState(false);
  const [loadingFollowing, setLoadingFollowing] = useState(false);
  const [hypesModalOpen, setHypesModalOpen] = useState(false);
  const [hypesList, setHypesList] = useState<FollowListUser[]>([]);
  const [loadingHypes, setLoadingHypes] = useState(false);
  const [actioningUserId, setActioningUserId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cloudTab, setCloudTab] = useState<"all" | "reclouds" | "invites">("all");
  const [publication, setPublication] = useState<{ profileId: string; type: "clouds" | "sparks" | "sequences" | "reposts"; sequenceId?: string }>({ profileId: "", type: "clouds" });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const loadProfile = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch(`/api/users/${encodeURIComponent(identifier)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as { ok?: boolean; user?: PublicUserProfile; message?: string } | null;

        if (!cancelled) {
          if (response.ok && payload?.user) {
            setProfile(payload.user);
          } else {
            setProfile(null);
            setError(payload?.message ?? "Perfil não encontrado.");
          }
        }
      } catch {
        if (!cancelled) {
          setProfile(null);
          setError("Não foi possível carregar o perfil.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [identifier]);

  useEffect(() => {
    const refreshStats = () => {
      void fetch(`/api/users/${encodeURIComponent(identifier)}`, { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .then((payload: { user?: PublicUserProfile } | null) => {
          if (payload?.user) setProfile((current) => current ? { ...current, ...payload.user } : current);
        })
        .catch(() => {});
    };
    window.addEventListener("profile:stats-updated", refreshStats);
    return () => window.removeEventListener("profile:stats-updated", refreshStats);
  }, [identifier]);

  useEffect(() => {
    if (!forwardOpen) return;
    const controller = new AbortController();
    fetch("/api/users/following", { cache: "no-store", signal: controller.signal })
      .then((response) => response.json())
      .then((payload: { users?: ForwardContact[] }) => setContacts((payload.users ?? []).filter((contact) => contact.id !== sessionUser?.id)))
      .catch(() => setContacts([]))
      .finally(() => setLoadingContacts(false));
    return () => controller.abort();
  }, [forwardOpen, sessionUser?.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const profileUrl = useMemo(() => {
    if (!profile) {
      return "";
    }

    if (typeof window === "undefined") {
      return `/users/${profile.username}`;
    }

    return `${window.location.origin}/users/${profile.username}`;
  }, [profile]);

  const toggleFollow = async () => {
    if (!profile || profile.isSelf || profile.isBlockedByMe || profile.isBlockedByUser || mutating) {
      return;
    }
    if (!sessionUser || sessionUser.isGuest) {
      setAuthPromptOpen(true);
      return;
    }

    setMutating(true);

    try {
      const response = await fetch(`/api/follow/${encodeURIComponent(profile.username)}`, {
        method: profile.isFollowing || profile.isFollowRequested ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; user?: PublicUserProfile; message?: string } | null;

      if (!response.ok || !payload?.user) {
        throw new Error(payload?.message ?? "Não foi possível atualizar o follow.");
      }

      setProfile(payload.user);
      void refreshSessionUser();
      window.dispatchEvent(new Event("profile:stats-updated"));
    } catch {
      // keep current state
    } finally {
      setMutating(false);
    }
  };

  const loadFollowers = async () => {
    if (!profile) return;
    
    setLoadingFollowers(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(profile.username)}/followers`);
      const payload = await response.json();
      if (payload.ok && payload.users) {
        setFollowersList(payload.users);
      }
    } catch (error) {
      console.error("Failed to load followers:", error);
    } finally {
      setLoadingFollowers(false);
    }
  };

  const loadFollowing = async () => {
    if (!profile) return;
    
    setLoadingFollowing(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(profile.username)}/following`);
      const payload = await response.json();
      if (payload.ok && payload.users) {
        setFollowingList(payload.users);
      }
    } catch (error) {
      console.error("Failed to load following:", error);
    } finally {
      setLoadingFollowing(false);
    }
  };

  const openFollowersModal = () => {
    setFollowersModalOpen(true);
    loadFollowers();
  };

  const openFollowingModal = () => {
    setFollowingModalOpen(true);
    loadFollowing();
  };

  const toggleBlock = async () => {
    if (!profile || profile.isSelf || mutating) return;
    setMutating(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(profile.username)}/block`, {
        method: profile.isBlockedByMe ? "DELETE" : "POST",
      });
      const payload = await response.json().catch(() => null) as { ok?: boolean; message?: string } | null;
      if (!response.ok || !payload?.ok) throw new Error(payload?.message ?? "Não foi possível atualizar o bloqueio.");
      setProfile((current) => current ? {
        ...current,
        isBlockedByMe: !current.isBlockedByMe,
        isFollowing: current.isBlockedByMe ? current.isFollowing : false,
        isFollowRequested: current.isBlockedByMe ? current.isFollowRequested : false,
        activeClouds: current.isBlockedByMe ? current.activeClouds : [],
        endedClouds: current.isBlockedByMe ? current.endedClouds : [],
        reclouds: current.isBlockedByMe ? current.reclouds : [],
        participatingNow: current.isBlockedByMe ? current.participatingNow : null,
      } : current);
    } catch (blockError) {
      setError(blockError instanceof Error ? blockError.message : "Não foi possível atualizar o bloqueio.");
    } finally {
      setMutating(false);
    }
  };

  const openHypesModal = async () => {
    if (!profile) return;
    setHypesModalOpen(true);
    setLoadingHypes(true);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(profile.username)}/hypes`, { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { ok?: boolean; users?: FollowListUser[] } | null;
      setHypesList(response.ok && payload?.ok && Array.isArray(payload.users) ? payload.users : []);
    } finally { setLoadingHypes(false); }
  };

  const removeFollower = async (listedUser: FollowListUser) => {
    if (!profile) return;
    setActioningUserId(listedUser.id);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(profile.username)}/followers/${encodeURIComponent(listedUser.id)}`, { method: "DELETE" });
      if (!response.ok) return;
      setFollowersList((current) => current.filter((item) => item.id !== listedUser.id));
      setProfile((current) => current ? { ...current, followersCount: Math.max(0, current.followersCount - 1) } : current);
    } finally { setActioningUserId(null); }
  };

  const unfollowListedUser = async (listedUser: FollowListUser) => {
    setActioningUserId(listedUser.id);
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(listedUser.username)}/follow`, { method: "DELETE" });
      if (!response.ok) return;
      setFollowingList((current) => current.filter((item) => item.id !== listedUser.id));
      setProfile((current) => current ? { ...current, followingCount: Math.max(0, current.followingCount - 1) } : current);
    } finally { setActioningUserId(null); }
  };

  const displayName = profile?.displayName ?? profile?.name ?? "Perfil";
  const handle = profile ? `@${profile.username}` : "@perfil";
  const followers = profile?.followersCount ?? 0;
  const following = profile?.followingCount ?? 0;
  const cloudsCount = profile?.cloudsCount ?? 0;
  const hypesCount = profile?.hypesCount ?? 0;
  const memberSince = formatMemberSince(profile?.createdAt);
  const bio = profile?.bio?.trim() || "Nenhuma bio cadastrada ainda.";
  const isOwnProfile = Boolean(profile?.isSelf || sessionUser?.id === profile?.id);
  const canViewInvitations = Boolean(sessionUser?.id && profile?.id === sessionUser.id);
  const canViewPublications = Boolean(profile && !profile.isBlockedByMe && !profile.isBlockedByUser && (isOwnProfile || !profile.isPrivate || profile.isFollowing));
  const hasActiveSequence = useActiveProfileSequence(
    !loading && !error && canViewPublications ? profile?.id : undefined,
    (sessionUser?.id ?? "guest") + ":" + Boolean(profile?.isFollowing),
  );
  const activeCloudTab = publication.profileId === profile?.id ? cloudTab : "all";
  const activePublication = canViewPublications && publication.profileId === profile?.id ? publication.type : "clouds";
  const publicationKey = `${profile?.id}:${sessionUser?.id ?? "guest"}`;
  const activeClouds = profile?.activeClouds ?? [];
  const endedClouds = profile?.endedClouds ?? [];
  const scheduledClouds = activeClouds.filter((cloud) => Boolean(cloud.scheduledAt && new Date(cloud.scheduledAt).getTime() > now));
  const liveClouds = activeClouds.filter((cloud) => !cloud.scheduledAt || new Date(cloud.scheduledAt).getTime() <= now);
  const cloudGroups = { live: liveClouds, scheduled: scheduledClouds, ended: endedClouds };
  const participatingNow = canViewPublications ? profile?.participatingNow : null;

  const selectCloudTab = (tab: typeof cloudTab) => {
    if (!profile) return;
    setPublication({ profileId: profile.id, type: "clouds" });
    setCloudTab(tab);
  };

  const waText = profile
    ? encodeURIComponent(`Veja o perfil de ${displayName} no Clouds Community: ${profileUrl}`)
    : "";

  if (loading) {
    return (
      <div className="min-h-screen text-white"
        style={{ background: "#000" }}>
        <div className="sticky top-0 z-30 flex items-center justify-between bg-transparent px-5 py-3">
          <ContextualBackButton />
          <span className="text-[14px] font-semibold text-white">Profile</span>
          <NotificationsBell buttonClassName="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10 md:hidden" />
        </div>
        <div className="mx-auto max-w-[680px] px-5 pb-32 pt-10">
          <div className="rounded-2xl border border-white/[0.06] bg-[#111116] p-8 text-center text-white/55">
            Loading profile...
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="min-h-screen text-white"
        style={{ background: "#000" }}>
        <div className="sticky top-0 z-30 flex items-center justify-between bg-transparent px-5 py-3">
          <ContextualBackButton />
          <span className="text-[14px] font-semibold text-white">Profile</span>
        </div>
        <div className="mx-auto max-w-[680px] px-5 py-10">
          <div className="rounded-2xl border border-white/[0.06] bg-[#111116] p-8 text-center">
            <p className="text-[18px] font-semibold text-white">Profile unavailable</p>
            <p className="mt-2 text-[13px] text-white/45">{error ?? "Could not load profile."}</p>
            <ContextualBackButton label="Voltar para a página anterior" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-white"
      style={{ background: "#000" }}>
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 bg-black px-4 py-3">
        <ContextualBackButton />
        <div className="flex min-w-0 flex-1 items-center gap-2 font-bold">
          <img src="/logo_clouds.png" alt="" width={34} height={34} className="shrink-0 object-contain" />
          <span>Perfil</span>
        </div>
        <div className="flex items-center gap-2">
          <NotificationsBell buttonClassName="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/10 md:hidden" />
          {sessionUser && !sessionUser.isGuest && <Link href="/saved" aria-label="Conteúdo salvo" className="grid size-9 place-items-center rounded-full bg-white/[0.06] text-white/80 transition hover:bg-white/10"><BookmarkIcon s={21} /></Link>}
          {(!isOwnProfile || canViewPublications) && <div ref={profileMenuRef} className={isOwnProfile ? "relative md:hidden" : "relative"}>
            <button type="button" aria-label={isOwnProfile ? "Opções do perfil" : "Mais opções do perfil"} aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-xl text-white/70 transition hover:bg-white/10">⋮</button>
            {profileMenuOpen && <div className="absolute right-0 top-11 z-40 w-48 overflow-hidden rounded-xl border border-white/15 bg-[#161616] py-1 shadow-xl">
              {canViewPublications && <button type="button" onClick={() => { setProfileMenuOpen(false); selectCloudTab("reclouds"); }} className="block w-full px-4 py-3 text-left text-[13px] hover:bg-white/10 md:hidden">Reclouds</button>}
              {canViewInvitations && <button type="button" onClick={() => { setProfileMenuOpen(false); selectCloudTab("invites"); }} className="block w-full px-4 py-3 text-left text-[13px] hover:bg-white/10 md:hidden">Meus Convites</button>}
              {!isOwnProfile && <button type="button" onClick={() => { setProfileMenuOpen(false); void toggleBlock(); }} disabled={mutating || profile.isBlockedByUser} className="w-full px-4 py-3 text-left text-[13px] text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50">{profile.isBlockedByUser ? "Você foi bloqueado" : profile.isBlockedByMe ? "Desbloquear usuário" : "Bloquear usuário"}</button>}
            </div>}
          </div>}
        </div>
      </header>

      {shareOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShareOpen(false)}>
          <div className="w-full max-w-[480px] rounded-t-3xl border border-white/[0.08] bg-[#1C1F2E] p-5 pb-8" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
            <p className="mb-4 text-[13px] font-semibold text-white/50">Compartilhar perfil de {displayName}</p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => { setShareOpen(false); setLoadingContacts(true); setForwardOpen(true); }}
                className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#111116] px-4 py-3.5 text-[14px] font-medium text-white transition hover:bg-white/[0.06]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7C3AED]/20 text-[#A78BFA]"><MessageIcon /></span>
                Enviar pelo Messages
              </button>
              <a
                href={`https://wa.me/?text=${waText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#111116] px-4 py-3.5 text-[14px] font-medium text-white transition hover:bg-white/[0.06]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#22C55E]/20 text-[#22C55E]">
                  <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor" aria-hidden="true">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
                  </svg>
                </span>
                Compartilhar via WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {forwardOpen && profile && (
        <ForwardToContactModal title="Encaminhar perfil" preview={`Perfil de ${displayName}`} url={profileUrl} label={JSON.stringify({ type: "profile_share", name: displayName, avatarUrl: profile.avatarUrl })} contacts={contacts} loading={loadingContacts} onClose={() => setForwardOpen(false)} />
      )}

      <main className="mx-auto max-w-[680px] px-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-5 md:pb-32">
        <section aria-label="Sobre o perfil" className="mt-4 px-1 md:mt-10 md:text-center">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 md:flex md:flex-col md:items-center">
            <div className="relative row-span-2 self-center">
              <ProfileAvatar avatarUrl={profile.avatarUrl} name={displayName} hasActiveSequence={hasActiveSequence}>
                <UserAvatar user={{ id: profile.id, username: profile.username, displayName, avatarUrl: profile.avatarUrl }} size={88} className="max-[359px]:size-[72px]!" />
              </ProfileAvatar>
            </div>
            <div className="min-w-0 self-end md:mt-3 md:self-auto">
              <h1 className="break-words text-[23px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] md:text-3xl">{displayName}</h1>
              <p className="mt-0.5 break-words text-[14px] text-white/75 [overflow-wrap:anywhere]">{handle}</p>
              <p className="mt-1 max-w-[380px] break-words text-[14px] leading-snug text-white/85 [overflow-wrap:anywhere] md:mt-2">{bio}</p>
              {sessionUser?.id && !isOwnProfile && !profile.isBlockedByMe && !profile.isBlockedByUser && <MutualFollowers key={profile.username} username={profile.username} displayName={displayName} />}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-white/85 md:mt-4 md:justify-center md:gap-6">
              <button type="button" onClick={openFollowersModal} className="text-[13px] transition hover:text-white md:text-sm">
                <strong className="mr-1 text-base text-white md:block md:text-xl">{followers}</strong> seguidores
              </button>
              <button type="button" onClick={openFollowingModal} className="text-[13px] transition hover:text-white md:text-sm">
                <strong className="mr-1 text-base text-white md:block md:text-xl">{following}</strong> seguindo
              </button>
              <div className="hidden text-sm md:block"><strong className="block text-xl text-white">{cloudsCount}</strong> Clouds</div>
              {profile.showHypesCount && (
                <div className="hidden md:block">
                  <LongPressHint hint="Total de hypes recebidos em Clouds">
                    <button type="button" onClick={openHypesModal} className="text-sm transition hover:text-white">
                      <span className="block text-xl font-bold text-white"><HypeCount count={hypesCount} /></span> Hypes
                    </button>
                  </LongPressHint>
                </div>
              )}
            </div>
          </div>
          <p className="mt-3 hidden text-sm text-white/75 md:block">{profile.location && profile.location + " · "}Desde {memberSince}</p>
          <div className="mx-auto mt-3 flex max-w-[28rem] flex-wrap gap-2 md:mt-5 md:justify-center">
            {isOwnProfile ? (
              <Link href="/settings?section=perfil" className="grid min-h-10 flex-1 place-items-center rounded-[13px] bg-[#262626] px-4 font-semibold transition hover:bg-[#343434]">Editar perfil</Link>
            ) : (<>
                <button
                  type="button"
                  onClick={toggleFollow}
                  disabled={mutating}
                  className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-[13px] px-3 py-2 text-[14px] font-semibold transition ${
                    profile.isFollowing || profile.isFollowRequested
                      ? "border border-white/10 bg-white/[0.06] text-white/70 hover:bg-white/10"
                      : "bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                  } ${mutating ? "opacity-60" : ""}`}
                >
                  {profile.isFollowing && <CheckIcon />}
                  {mutating ? "..." : profile.isFollowing ? "Following" : profile.isFollowRequested ? "Solicitado" : "Follow"}
                </button>
                {!profile.isBlockedByMe && !profile.isBlockedByUser && (!profile.isPrivate || profile.isFollowing) && (
                  <Link
                    href={`/messages?id=${encodeURIComponent(profile.id)}`}
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-[13px] bg-[#262626] px-3 py-2 text-[14px] font-semibold text-white transition hover:bg-white/10"
                  >
                    <MessageIcon />
                    Mensagem
                  </Link>
                )}
            </>)}
            <button type="button" aria-label="Compartilhar perfil" onClick={() => setShareOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-[#262626] transition hover:bg-[#343434]">
              <ShareIcon />
            </button>
          </div>
        </section>

          {participatingNow && (
            <section className="mt-8 w-full rounded-2xl border border-[#A855F7]/30 bg-[#1a0a3d] p-5 text-left shadow-[0_14px_40px_rgba(0,0,0,0.16)]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2.5 w-2.5" aria-label="Ao vivo">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </span>
                    <h2 className="text-[14px] font-bold uppercase tracking-[0.16em] text-[#D8B4FE]">Participando agora</h2>
                  </div>
                  <p className="mt-3 break-words text-[17px] font-semibold leading-snug text-white">{participatingNow.title}</p>
                  <p className="mt-1 text-[12px] text-white/45">Cloud ao vivo · {participatingNow.duration}</p>
                  {isOwnProfile && <p className="mt-3 text-[12px] leading-relaxed text-white/50">Você pode ocultar essa informação nas configurações.</p>}
                </div>
                <Link href={participatingNow.href} className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#7C3AED] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#6D28D9]">
                  Acessar Cloud
                </Link>
              </div>
            </section>
          )}

        <div className="mt-4 md:mt-8">
          {canViewPublications && <nav aria-label="Publicações do perfil" className="grid grid-cols-4 border-b border-white/25 text-center text-[13px] sm:text-[15px] md:mb-4">
            {([["clouds", "Cloudchats"], ["sparks", "Sparks"], ["sequences", "Sequências"], ["reposts", "Republicados"]] as const).map(([type, label]) => (
              <button key={type} type="button" aria-pressed={activePublication === type} onClick={() => { setPublication({ profileId: profile.id, type }); if (type === "clouds") setCloudTab("all"); }}
                className={`relative px-1 py-3 ${activePublication === type ? "font-bold after:absolute after:inset-x-[14%] after:bottom-[-1px] after:h-[3px] after:rounded-t after:bg-[#d889ff]" : "text-white/65 hover:text-white"}`}>{label}</button>
            ))}
          </nav>}
          {(activePublication === "sparks" || activePublication === "reposts") ? <ProfileSparks key={publicationKey + ":" + activePublication} authorId={profile.id} reposted={activePublication === "reposts"} /> : activePublication === "sequences" ? (
            <Sequences key={`${publicationKey}:${publication.sequenceId ?? "list"}`} id={publication.sequenceId ?? null} onlyMine={isOwnProfile}
              profileAuthorId={profile.id} profileHref={`/users/${encodeURIComponent(profile.username)}`}
              onProfileSelection={(sequenceId) => setPublication({ profileId: profile.id, type: "sequences", sequenceId: sequenceId ?? undefined })} />
          ) : canViewPublications ? <section className="pt-4 text-left md:pt-2" aria-label="Clouds do perfil">
            <div role="tablist" aria-label="Conteúdo do perfil" className="mb-6 hidden justify-center gap-3 md:flex">
              <button type="button" role="tab" aria-selected={activeCloudTab === "all"} onClick={() => selectCloudTab("all")} className={`min-w-0 flex-1 rounded-full border px-1 py-2 text-center text-[12px] font-semibold leading-tight transition sm:flex-none sm:whitespace-nowrap sm:px-4 ${activeCloudTab === "all" ? "border-[#A855F7] bg-[#7C3AED] text-white" : "border-[#8B5CF6]/35 bg-transparent text-white/55 hover:text-white"}`}>{isOwnProfile ? "Minhas Clouds" : "Clouds"}</button>
              <button type="button" role="tab" aria-selected={activeCloudTab === "reclouds"} onClick={() => selectCloudTab("reclouds")} className={`min-w-0 flex-1 rounded-full border px-1 py-2 text-center text-[12px] font-semibold leading-tight transition sm:flex-none sm:whitespace-nowrap sm:px-4 ${activeCloudTab === "reclouds" ? "border-[#A855F7] bg-[#7C3AED] text-white" : "border-[#8B5CF6]/35 bg-transparent text-white/55 hover:text-white"}`}>Reclouds</button>
              {canViewInvitations && <button type="button" role="tab" aria-selected={activeCloudTab === "invites"} onClick={() => selectCloudTab("invites")} className={`min-w-0 flex-1 rounded-full border px-1 py-2 text-center text-[12px] font-semibold leading-tight transition sm:flex-none sm:whitespace-nowrap sm:px-4 ${activeCloudTab === "invites" ? "border-[#A855F7] bg-[#7C3AED] text-white" : "border-[#8B5CF6]/35 bg-transparent text-white/55 hover:text-white"}`}>Meus Convites</button>}
            </div>
            {activeCloudTab !== "all" && <h2 className="px-1.5 pb-3 text-base font-bold md:hidden">{activeCloudTab === "reclouds" ? "Reclouds" : "Meus Convites"}</h2>}
            {activeCloudTab === "invites" && canViewInvitations ? <ProfileInvitation /> : activeCloudTab === "reclouds" ? ((profile?.reclouds ?? []).length ? <div className="grid gap-3">{profile?.reclouds?.map((cloud) => <RecloudCard key={cloud.id} cloud={cloud} onRemoved={isOwnProfile ? (id) => setProfile((current) => current ? { ...current, reclouds: current.reclouds?.filter((item) => item.id !== id) } : current) : undefined} />)}</div> : <p className="py-8 text-center text-white/60">Nenhum Recloud publicado.</p>) : Object.values(cloudGroups).some((entries) => entries.length) ? (
              <div className="space-y-4 px-1.5 min-[360px]:space-y-5 md:space-y-3 md:px-0">
                {CLOUD_SECTIONS.map(({ status, label }) => {
                  const entries = cloudGroups[status];
                  if (!entries.length) return null;
                  return (
                    <section key={status} aria-labelledby={`visited-clouds-${status}`}>
                      <h2 id={`visited-clouds-${status}`} className="mb-2 text-base font-bold min-[360px]:mb-2.5 md:sr-only">{label}</h2>
                      <div className="grid divide-y divide-white/10">
                        {entries.map((cloud) => (
                          <div key={cloud.id} className="min-w-0 py-2 first:pt-0 last:pb-0 md:py-3">
                            <VisitedCloudCard cloud={cloud} now={now} authorAvatarUrl={profile.avatarUrl} authorHandle={handle} viewerId={sessionUser?.id} />
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <p className="py-8 text-center text-[14px] text-white/60">{isOwnProfile ? "As clouds que criar aparecerão aqui. Você pode ocultá-las de seu perfil nas configurações." : "Sem Clouds publicadas no momento"}</p>
            )}
          </section> : <p className="py-8 text-center text-sm text-white/65">{profile.isBlockedByMe || profile.isBlockedByUser ? "Publicações indisponíveis." : "Este perfil é privado."}</p>}
        </div>
      </main>
      <MobileAppNav active={isOwnProfile ? "profile" : undefined} minimal iconOnly />

      {/* Followers Modal */}
      {followersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setFollowersModalOpen(false)}>
          <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#15161C] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[18px] font-bold">Seguidores</h3>
              <button onClick={() => setFollowersModalOpen(false)} className="text-white/50 hover:text-white">×</button>
            </div>
            <input type="search" aria-label="Pesquisar seguidores" placeholder="Buscar por nome ou @username" value={followersQuery} onChange={(event) => setFollowersQuery(event.target.value)} className="mb-3 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-[#A855F7]" />
            <div className="min-h-0 flex-1 overflow-y-auto scrollbar-purple pr-1">
              {loadingFollowers ? (
                <p className="text-center text-white/50 py-4">Carregando...</p>
              ) : followersList.length === 0 ? (
                <p className="text-center text-white/50 py-4">Nenhum seguidor ainda</p>
              ) : filterPeople(followersList, followersQuery).length === 0 ? (
                <p className="text-center text-white/50 py-4">Nenhum resultado encontrado.</p>
              ) : (
                <div className="space-y-3">
                  {filterPeople(followersList, followersQuery).map((user) => <ProfileListRow key={user.id} user={user} showHypes={false} actionLabel={isOwnProfile ? "Remover seguidor" : undefined} onAction={isOwnProfile ? () => removeFollower(user) : undefined} actioning={actioningUserId === user.id} />)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Following Modal */}
      {followingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setFollowingModalOpen(false)}>
          <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#15161C] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[18px] font-bold">Seguindo</h3>
              <button onClick={() => setFollowingModalOpen(false)} className="text-white/50 hover:text-white">×</button>
            </div>
            <input type="search" aria-label="Pesquisar seguindo" placeholder="Buscar por nome ou @username" value={followingQuery} onChange={(event) => setFollowingQuery(event.target.value)} className="mb-3 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-[#A855F7]" />
            <div className="min-h-0 flex-1 overflow-y-auto scrollbar-purple pr-1">
              {loadingFollowing ? (
                <p className="text-center text-white/50 py-4">Carregando...</p>
              ) : followingList.length === 0 ? (
                <p className="text-center text-white/50 py-4">Não seguindo ninguém ainda</p>
              ) : filterPeople(followingList, followingQuery).length === 0 ? (
                <p className="text-center text-white/50 py-4">Nenhum resultado encontrado.</p>
              ) : (
                <div className="space-y-3">
                  {filterPeople(followingList, followingQuery).map((user) => <ProfileListRow key={user.id} user={user} actionLabel={isOwnProfile ? "Deixar de seguir" : undefined} onAction={isOwnProfile ? () => unfollowListedUser(user) : undefined} actioning={actioningUserId === user.id} />)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {hypesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setHypesModalOpen(false)}>
          <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#15161C] p-6" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><h3 className="text-[18px] font-bold">Hypes recebidos</h3><button type="button" onClick={() => setHypesModalOpen(false)} className="text-white/50 hover:text-white">×</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto scrollbar-purple pr-1">{loadingHypes ? <p className="py-4 text-center text-white/50">Carregando...</p> : hypesList.length === 0 ? <p className="py-4 text-center text-white/50">Nenhum hype recebido ainda</p> : <div className="space-y-3">{hypesList.map((user) => <ProfileListRow key={user.id} user={user} />)}</div>}</div>
          </div>
        </div>
      )}
      {authPromptOpen && <GuestCloudSignupModal returnTo={`/users/${encodeURIComponent(profile?.username ?? identifier)}`} onClose={() => setAuthPromptOpen(false)} />}
    </div>
  );
}
