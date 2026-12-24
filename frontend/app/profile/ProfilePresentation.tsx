import { MobileCloudchatCard } from "../components/MobileCloudchatCard";
import type { CloudParticipant } from "../components/CloudParticipantsSheet";
import { useDesktopViewport } from "../lib/use-desktop-viewport";
import type { ReactNode } from "react";
import { MobileCloudEntryLink } from "../components/MobileAppChrome";
import { ProfileAvatarViewer } from "../components/ProfileAvatarViewer";
import type { CloudMedia } from "../lib/cloud-media";

export const CLOUD_SECTIONS = [
  { status: "live", label: "Ao vivo" },
  { status: "scheduled", label: "Agendadas" },
  { status: "ended", label: "Encerradas" },
] as const;

export function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15V3m-4 4 4-4 4 4M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" />
    </svg>
  );
}

export function ProfileAvatar({ avatarUrl, name, hasActiveSequence, children }: { avatarUrl?: string | null; name: string; hasActiveSequence: boolean; children: ReactNode }) {
  return (
    <ProfileAvatarViewer avatarUrl={avatarUrl} name={name}>
      <span data-active-sequence={hasActiveSequence} className={"block rounded-full p-[2.5px] " + (hasActiveSequence ? "bg-gradient-to-br from-[#f04cff] via-[#bd00f2] to-[#8e35ff]" : "bg-black")}>
        <span className="block rounded-full bg-black p-[5px]">{children}</span>
      </span>
    </ProfileAvatarViewer>
  );
}

export function formatCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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

export function ProfileCloudEntry({ href, title, media, authorHandle, authorAvatarUrl, now, endedAt, remainingSeconds, authorId, members, onParticipants, scheduled }: {
  href: string;
  title: string;
  media?: CloudMedia | null;
  authorHandle: string;
  authorAvatarUrl?: string | null;
  now: number;
  endedAt?: string | null;
  remainingSeconds?: number;
  authorId: string;
  members?: CloudParticipant[];
  onParticipants?: () => void;
  scheduled?: boolean;
}) {
  const isEnded = endedAt !== undefined;
  const desktop = useDesktopViewport();
  if (desktop !== true) {
    return (
      <div className="min-w-0 pb-3">
        <MobileCloudchatCard
          host={{ id: authorId, name: authorHandle, username: authorHandle.replace(/^@/, ""), avatarUrl: authorAvatarUrl ?? null }}
          title={title} status={scheduled ? "Agendada" : isEnded ? "Encerrada" : "Ao vivo"}
          href={scheduled ? undefined : href} imageUrl={media?.kind === "IMAGE" ? media.url : undefined}
          members={members} count={members?.length} onParticipants={onParticipants}
          detail={isEnded ? endedLabel(endedAt ?? null, now).replace(/^Encerrada\s*/, "") : undefined}
          countdown={remainingSeconds === undefined ? undefined : formatProfileCountdown(remainingSeconds)}
        />
      </div>
    );
  }
  return (
    <MobileCloudEntryLink
      href={href}
      className="flex min-w-0 flex-1 items-center gap-2.5 text-left min-[360px]:gap-3 md:w-full md:justify-center md:py-5 md:text-center"
    >
      {media?.kind === "IMAGE" ? (
        <img src={media.url} alt="" loading="lazy" decoding="async" className="size-[46px] shrink-0 rounded-[4px] object-cover min-[360px]:size-[50px] md:hidden" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#21112b] text-sm font-semibold md:hidden">
          {authorAvatarUrl ? (
            <img src={authorAvatarUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (authorHandle[1] ?? title[0])?.toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1 md:flex-none">
        <h3 lang="pt-BR" className="break-words text-[15px] font-bold leading-snug text-white [overflow-wrap:anywhere] md:text-[24px]">
          {title}
        </h3>
        <p className={`mt-0.5 text-[13px] leading-snug text-white/75 ${isEnded ? "md:mt-2" : "md:hidden"}`}>
          {isEnded ? endedLabel(endedAt ?? null, now) : authorHandle}
        </p>
      </div>
      {remainingSeconds !== undefined && (
        <span aria-label={"Encerra em " + formatCountdown(remainingSeconds)} className="shrink-0 whitespace-nowrap text-xs text-[#efafff] tabular-nums md:hidden">
          {formatProfileCountdown(remainingSeconds)}
        </span>
      )}
    </MobileCloudEntryLink>
  );
}
