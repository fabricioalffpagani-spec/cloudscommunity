"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { cloudDurationSeconds, cloudRemainingSeconds, type CloudTiming } from "../lib/cloud-countdown";
import { cloudFeedTime, serverCloudFeedTime, subscribeToCloudFeedClock } from "../lib/cloud-feed-clock";
import type { CloudParticipant } from "./CloudParticipantsSheet";
import { UserAvatar } from "./session-user";

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const padded = (value: number) => String(value).padStart(2, "0");
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${padded(minutes % 60)}:${padded(seconds % 60)}`
    : `${padded(minutes)}:${padded(seconds % 60)}`;
}

function CloudTime({ cloud, progress = false }: { cloud: CloudTiming; progress?: boolean }) {
  const time = useSyncExternalStore(subscribeToCloudFeedClock, cloudFeedTime, serverCloudFeedTime);
  const remaining = cloudRemainingSeconds(cloud, time || Date.now());
  const label = formatTime(remaining);
  return progress
    ? <progress className="desktop-cloudchat-progress" data-urgent={remaining > 0 && remaining <= 60}
        aria-label="Tempo restante da Cloud" aria-valuetext={`${label} restantes${remaining > 0 && remaining <= 60 ? ". Encerramento próximo" : ""}`}
        value={remaining} max={cloudDurationSeconds(cloud.duration)} />
    : <time className="desktop-cloudchat-timer" dateTime={`PT${remaining}S`} aria-label={`${label} restantes`}>{label}</time>;
}

export function DesktopCloudchatCard({ cloud, host, participants, count, scheduled, options, scheduledActions, onParticipants, onEnter }: {
  cloud: CloudTiming & { title: string };
  host: CloudParticipant | null;
  participants: CloudParticipant[];
  count?: number;
  scheduled: boolean;
  options: ReactNode;
  scheduledActions?: ReactNode;
  onParticipants: () => void;
  onEnter: () => void;
}) {
  const visibleParticipants = participants.filter(({ id }) => id !== host?.id).slice(0, 3);
  const participantCount = typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : undefined;
  const participantLabel = participantCount === undefined ? "Participantes" : `${participantCount} ${participantCount === 1 ? "participante" : "participantes"}`;
  return (
    <>
      {scheduled ? <span className="desktop-cloudchat-progress-placeholder" aria-hidden="true" /> : <CloudTime cloud={cloud} progress />}
      <header className="desktop-cloudchat-card-header">
        {host ? (
          <Link href={`/users/${encodeURIComponent(host.id)}`} aria-label={`Ver perfil de ${host.name}`} className="desktop-cloudchat-host">
            <span aria-hidden="true"><UserAvatar user={{ ...host, displayName: host.name }} size={36} loading="lazy" /></span>
            <span className="desktop-cloudchat-host-copy">
              <strong>{host.name}</strong>
              <span className={scheduled ? "desktop-cloudchat-muted" : "desktop-cloudchat-live"}>{scheduled ? "Agendada" : "Ao vivo"}</span>
            </span>
          </Link>
        ) : <span className={scheduled ? "desktop-cloudchat-muted" : "desktop-cloudchat-live"}>{scheduled ? "Agendada" : "Ao vivo"}</span>}
        {options}
      </header>
      <h2 lang="pt-BR" className="desktop-cloudchat-card-title" data-long-title={cloud.title.length > 85}>{cloud.title}</h2>
      <footer className="desktop-cloudchat-card-footer">
        {scheduled ? scheduledActions : <>
          {participants.length ? (
            <button type="button" className="desktop-cloudchat-people"
              aria-label={`Ver participantes de ${cloud.title}${participantCount === undefined ? "" : `. ${participantLabel}`}`}
              onClick={onParticipants}>
              {visibleParticipants.length > 0 && <span className="desktop-cloudchat-avatars" aria-hidden="true">
                {visibleParticipants.map((person) => (
                  <UserAvatar key={person.id} user={{ ...person, displayName: person.name }} size={24} loading="lazy" />
                ))}
              </span>}
              <span>{participantLabel}</span>
            </button>
          ) : participantCount !== undefined ? <span className="desktop-cloudchat-muted">{participantLabel}</span> : <span />}
          <span className="desktop-cloudchat-entry">
            <CloudTime cloud={cloud} />
            <button type="button" className="desktop-cloudchat-enter" aria-label={`Entrar em ${cloud.title}`} onClick={onEnter}>Entrar</button>
          </span>
        </>}
      </footer>
    </>
  );
}

export function DesktopCloudchatSkeleton() {
  return (
    <div role="status" aria-label="Carregando Cloudchats" className="desktop-cloudchat-grid">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="desktop-cloudchat-card desktop-cloudchat-skeleton" aria-hidden="true">
          <span /><span /><span />
        </div>
      ))}
    </div>
  );
}
