import Link from "next/link";
import type { ReactNode } from "react";
import type { CloudParticipant } from "./CloudParticipantsSheet";
import { UserAvatar } from "./session-user";

export type CloudFeedPreview = {
  id: string;
  text: string;
  author: CloudParticipant;
};

function PersonAvatar({ person, size }: { person: CloudParticipant; size: number }) {
  return <UserAvatar user={{ ...person, displayName: person.name }} size={size} loading="lazy" />;
}

export function MobileCloudchatCard({ title, host, members, count, countdown, previews, options, onParticipants, onEnter }: {
  title: string;
  host: CloudParticipant;
  members: CloudParticipant[];
  count?: number;
  countdown: string;
  previews?: CloudFeedPreview[];
  options: ReactNode;
  onParticipants: () => void;
  onEnter: () => void;
}) {
  const label = typeof count === "number" ? `${count} ${count === 1 ? "pessoa" : "pessoas"}` : "Participantes";

  return (
    <>
      <header className="flex min-w-0 items-center justify-between gap-2">
        <Link href={`/users/${encodeURIComponent(host.id)}`} aria-label={`Ver perfil de ${host.name}`} className="flex min-w-0 items-center gap-2.5 rounded focus-visible:outline-2 focus-visible:outline-violet-300">
          <PersonAvatar person={host} size={44} />
          <span className="min-w-0">
            <strong className="block truncate text-[15px] leading-tight">{host.name}</strong>
            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
              <span aria-hidden="true" className="size-2 rounded-full bg-[#5fed43]" /> Ao vivo
            </span>
          </span>
        </Link>
        {options}
      </header>

      <h2 className="mt-2.5 text-lg font-bold leading-tight tracking-tight">
        <button type="button" onClick={onEnter} className="block w-full overflow-hidden rounded text-left focus-visible:outline-2 focus-visible:outline-violet-300">
          {title.length >= 40 ? (
            <span className="cloudchat-title-marquee">
              <span>{title}</span>
              <span aria-hidden="true">{title}</span>
            </span>
          ) : <span className="block [overflow-wrap:anywhere]">{title}</span>}
        </button>
      </h2>

      {Boolean(previews?.length) && (
        <ul aria-label="Mensagens recentes" className="mobile-cloudchat-thread mt-3 space-y-2.5">
          {previews?.slice(0, 2).map(({ id, author, text }) => (
            <li key={id} className="flex min-w-0 items-start gap-2">
              <PersonAvatar person={author} size={30} />
              <div className="min-w-0 leading-snug">
                <strong className="block truncate text-sm text-purple-300">{author.name}</strong>
                <p className="line-clamp-2 text-sm text-white/85 [overflow-wrap:anywhere]">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <footer className="mt-3.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          {members.length ? (
            <button type="button" onClick={onParticipants} aria-label={`Ver participantes de ${title}. ${label}`} className="flex min-h-9 items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-violet-300">
              <span aria-hidden="true" className="flex -space-x-2">
                {members.slice(0, 3).map((person) => (
                  <span key={person.id} className="rounded-full ring-1 ring-black">
                    <PersonAvatar person={person} size={23} />
                  </span>
                ))}
              </span>
              <span>{label}</span>
            </button>
          ) : typeof count === "number" && <span>{label}</span>}
          <span className="border-l border-white/25 pl-2 font-medium tabular-nums text-purple-300" aria-label={`${countdown} restantes`}>{countdown}</span>
        </div>
        <button type="button" aria-label={`Entrar em ${title}`} onClick={onEnter} className="min-h-9 shrink-0 rounded-full bg-violet-700 px-4 text-sm font-semibold hover:bg-violet-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300">
          Entrar
        </button>
      </footer>
    </>
  );
}
