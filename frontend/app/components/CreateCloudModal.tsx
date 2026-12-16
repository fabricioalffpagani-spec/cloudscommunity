"use client";

import { useEffect, useRef, useState } from "react";
import { TrendingTopicSuggestions } from "./TrendingTopicSuggestions";
import { ArrowLeftIcon } from "./ui-icons";
import styles from "./CreateCloudModal.module.css";

function CloudsCalendar({
  value,
  onChange,
  onDaySelect,
  onTimeComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  onDaySelect: () => void;
  onTimeComplete: () => void;
}) {
  const initial = value ? new Date(value) : new Date(Date.now() + 3_600_000);
  const [month, setMonth] = useState(
    new Date(initial.getFullYear(), initial.getMonth(), 1),
  );
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const [selectedDay, setSelectedDay] = useState<number | null>(
    value ? new Date(value).getDate() : null,
  );
  const days = Array.from(
    {
      length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(),
    },
    (_, i) => i + 1,
  );
  const start = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const latest = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
  const earliest = new Date();
  const emit = (day: number, nextHour = hour, nextMinute = minute) =>
    onChange(
      `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${nextHour || "00"}:${nextMinute || "00"}`,
    );
  const choose = (day: number) => {
    setSelectedDay(day);
    onDaySelect();
    emit(day);
  };
  const updateHour = (nextHour: string) => {
    setHour(nextHour);
    if (selectedDay !== null) emit(selectedDay, nextHour, minute);
    if (minute) onTimeComplete();
  };
  const updateMinute = (nextMinute: string) => {
    setMinute(nextMinute);
    if (selectedDay !== null) emit(selectedDay, hour, nextMinute);
    if (hour) onTimeComplete();
  };
  const canAdvance =
    month.getFullYear() < latest.getFullYear() ||
    month.getMonth() < latest.getMonth();
  return (
    <div className="rounded-xl border border-white/20 bg-black p-2">
      <div className="relative mb-3 flex items-center justify-center">
        <strong className="text-sm capitalize">
          {month.toLocaleDateString("pt-BR", {
            month: "long",
            year: "numeric",
          })}
        </strong>
        {canAdvance && (
          <button
            type="button"
            onClick={() =>
              setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
            }
            className="absolute right-0"
          >
            ›
          </button>
        )}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-white/45">
        {"DSTQQSS".split("").map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        {Array.from({ length: start }, (_, index) => (
          <span key={`offset-${index}`} />
        ))}
        {days.map((day) => {
          const date = new Date(month.getFullYear(), month.getMonth(), day);
          return date <
            new Date(
              earliest.getFullYear(),
              earliest.getMonth(),
              earliest.getDate(),
            ) || date > latest ? (
            <span key={day} />
          ) : (
            <button
              key={day}
              type="button"
              onClick={() => choose(day)}
              className={`h-8 rounded-full ${selectedDay === day ? "bg-[#9333EA] text-white shadow-[0_0_0_2px_rgba(216,180,254,.35)]" : "hover:bg-white/10"}`}
            >
              {day}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span>Horário</span>
        <div className="flex items-center gap-2">
          <CloudsTimeWheel value={hour} max={23} onChange={updateHour} />
          <span>:</span>
          <CloudsTimeWheel value={minute} max={59} onChange={updateMinute} />
        </div>
      </div>
    </div>
  );
}

function toLocalDateTimeValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toScheduledInstant(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

function CloudsTimeWheel({
  value,
  max,
  onChange,
}: {
  value: string;
  max: number;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const values = Array.from({ length: max + 1 }, (_, index) =>
    String(index).padStart(2, "0"),
  );
  if (!open && !value)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-12 w-14 items-center justify-center rounded-xl border border-white/10 bg-[#252840] text-sm text-white/50"
      >
        {max === 23 ? "Hr" : "Mn"}
      </button>
    );
  return (
    <div className="h-24 w-14 snap-y snap-mandatory overflow-y-auto rounded-xl border border-white/10 bg-[#252840] text-center scrollbar-none">
      {values.map((item) => (
        <button
          key={item}
          type="button"
          onClick={() => {
            onChange(item);
            setOpen(false);
          }}
          className={`block h-8 w-full snap-center text-sm transition ${item === value ? "bg-[#9333EA] font-bold text-white" : "text-white/50 hover:bg-white/10"}`}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

async function sendCloudInvitations(
  cloudData: { title: string; duration: string; visibility: string },
  cloudId: string,
  followerIds: string[],
) {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://clouds.community";
  // Invited users are already Cloud members. Open the Cloud directly so a
  // stale or unavailable invite token cannot block their entry.
  const shareUrl = `${origin}/cloud/${cloudId}?join=1`;

  for (const followerId of followerIds) {
    try {
      // Create conversation with follower
      const conversationResponse = await fetch(
        "/api/direct-messages/conversations",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peerUserId: followerId }),
        },
      );

      if (!conversationResponse.ok) {
        const errorText = await conversationResponse.text();
        console.error(
          `Failed to create conversation with ${followerId}:`,
          conversationResponse.statusText,
          errorText,
        );
        continue;
      }

      const conversationData = await conversationResponse.json();

      // Handle different response formats
      const conversationId =
        conversationData.id || conversationData.conversation?.id;

      if (!conversationId) {
        console.error(
          `No conversation ID found in response for ${followerId}:`,
          conversationData,
        );
        continue;
      }

      const invitationContent = JSON.stringify({
        type: "cloud_invitation",
        cloudId: cloudId,
        cloudTitle: cloudData.title,
        cloudDuration: cloudData.duration,
        cloudVisibility: cloudData.visibility,
      });

      const messageResponse = await fetch(
        `/api/direct-messages/conversations/${encodeURIComponent(conversationId)}/link`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: shareUrl,
            label: invitationContent,
            clientMessageId: `invitation-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          }),
        },
      );

      if (!messageResponse.ok) {
        const errorText = await messageResponse.text();
        console.error(
          `Failed to send invitation to ${followerId}:`,
          messageResponse.statusText,
          errorText,
        );
      }
    } catch (error) {
      console.error(`Error sending invitation to ${followerId}:`, error);
    }
  }
}

const DURATIONS = [
  ["10min", "10 min"],
  ["30min", "30 min"],
  ["2h", "2 h"],
  ["5h", "5 h"],
  ["24h", "24 h"],
] as const;

type CloudDraft = {
  title: string;
  category: string;
  description?: string;
  duration: string;
  visibility: "public" | "private";
  scheduledAt?: string;
  invitedUserIds?: string[];
};

type Follower = { id: string; username: string; displayName: string };

export function CreateCloudModal({
  onClose,
  onPublish,
  initialDescription = "",
}: {
  initialDescription?: string;
  onClose: () => void;
  onPublish: (draft: CloudDraft) => Promise<{ id: string }>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState(initialDescription);
  const [duration, setDuration] = useState<CloudDraft["duration"]>("30min");
  const [visibility, setVisibility] = useState<CloudDraft["visibility"]>("public");
  const [scheduledAt, setScheduledAt] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [scheduleTimeComplete, setScheduleTimeComplete] = useState(false);
  const [followers, setFollowers] = useState<Follower[]>([]);
  const [selectedFollowers, setSelectedFollowers] = useState<string[]>([]);
  const [loadingFollowers, setLoadingFollowers] = useState(false);
  const [followersError, setFollowersError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    headingRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  async function loadFollowers() {
    setLoadingFollowers(true);
    setFollowersError("");
    try {
      const response = await fetch("/api/users/following", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setFollowers(data.users ?? []);
    } catch {
      setFollowersError("Não foi possível carregar seus seguidores.");
    } finally {
      setLoadingFollowers(false);
    }
  }

  function goToStep(nextStep: number) {
    setError("");
    headingRef.current?.focus({ preventScroll: true });
    setStep(nextStep);
  }

  async function publish() {
    if (step !== 2 || submitting || !title.trim()) return;
    if (scheduledAt && !scheduleTimeComplete) {
      setError("Escolha a hora e os minutos para agendar a Cloud.");
      return;
    }
    if (visibility === "private" && selectedFollowers.length === 0) {
      setError("Selecione ao menos um contato para a Cloud privada.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const invitedUserIds = visibility === "private" ? selectedFollowers : undefined;
      const draft = {
        title: title.trim(),
        category: "general",
        description: description.trim() || undefined,
        duration,
        visibility,
        scheduledAt: toScheduledInstant(scheduledAt),
        invitedUserIds,
      };
      const cloud = await onPublish(draft);
      if (invitedUserIds) await sendCloudInvitations(draft, cloud.id, invitedUserIds);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a Cloud.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="create-cloud-heading"
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div className={styles.content}>
        <header className="flex items-center gap-2 px-4 pt-3 sm:px-5">
          {step === 2 && (
            <button type="button" aria-label="Voltar" disabled={submitting} className={styles.iconButton} onClick={() => goToStep(1)}>
              <ArrowLeftIcon />
            </button>
          )}
          <h2 ref={headingRef} id="create-cloud-heading" tabIndex={-1} className="flex-1 text-[22px] font-bold leading-tight outline-none">
            Criar uma Cloud
          </h2>
          <button type="button" aria-label="Fechar" disabled={submitting} onClick={onClose} className={styles.iconButton}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div className="flex items-center gap-3 px-4 text-xs text-white/65 sm:px-5" role="status">
          <span>{step} de 2</span>
          <span aria-hidden="true" className="h-1 w-12 rounded-full bg-[#A43DF0]" />
          <span aria-hidden="true" className={`-ml-1.5 h-1 w-12 rounded-full ${step === 2 ? "bg-[#A43DF0]" : "bg-white/20"}`} />
        </div>

        <div className={styles.viewport}>
          <div className={styles.steps} data-step={step}>
            <form
              className={styles.step}
              inert={step !== 1}
              aria-hidden={step !== 1}
              onSubmit={(event) => {
                event.preventDefault();
                if (step === 1 && title.trim()) goToStep(2);
              }}
            >
              <div className={styles.fields}>
                <label className="mb-2 block text-sm font-semibold" htmlFor="new-cloud-title">Título</label>
                <input
                  id="new-cloud-title"
                  name="new-cloud-topic-title"
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="sentences"
                  aria-describedby="new-cloud-title-length"
                  className={styles.field}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Sobre o que vamos conversar?"
                />
                <p id="new-cloud-title-length" className="mt-1 text-right text-xs text-white/65">{title.length}/40</p>
                <div className="mt-2">
                  <TrendingTopicSuggestions
                    selectedTitle={title}
                    onSelect={(topic) => setTitle(topic.name.replace(/[\r\n]/g, "").slice(0, 40))}
                  />
                </div>
              </div>
              <footer className={styles.footer}>
                <button type="submit" className={styles.primaryButton} disabled={!title.trim()}>Continuar</button>
              </footer>
            </form>

            <form
              className={styles.step}
              inert={step !== 2}
              aria-hidden={step !== 2}
              onSubmit={(event) => {
                event.preventDefault();
                void publish();
              }}
            >
              <div className={styles.fields}>
                <fieldset disabled={submitting} className="space-y-3">
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">Duração</legend>
                    <div className="grid grid-cols-5 gap-1.5">
                      {DURATIONS.map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={duration === value} onClick={() => setDuration(value)} className={styles.choice}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  <div>
                    <details className={styles.disclosure} open={initialDescription ? true : undefined}>
                      <summary>{initialDescription ? "Descrição" : "Adicionar descrição"}</summary>
                      <textarea
                        name="cloud-description"
                        aria-label="Descrição da Cloud"
                        className={`${styles.field} mt-2 block resize-y`}
                        rows={3}
                        maxLength={2000}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                      />
                    </details>
                    <p className="mt-1 px-1 text-xs text-white/65">Opcional</p>
                  </div>

                  <details className={styles.disclosure}>
                    <summary>Agendamento e privacidade</summary>
                    <div className="mt-3 space-y-3">
                      <fieldset>
                        <legend className="mb-1 text-sm font-semibold">Lançamento</legend>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={styles.choice} aria-pressed={!scheduledAt} onClick={() => {
                            setScheduledAt("");
                            setCalendarOpen(false);
                          }}>Abrir agora</button>
                          <button type="button" className={styles.choice} aria-pressed={Boolean(scheduledAt)} onClick={() => {
                            if (!scheduledAt) {
                              setScheduledAt(toLocalDateTimeValue(new Date(Date.now() + 3_600_000)));
                              setScheduleTimeComplete(false);
                            }
                            setCalendarOpen((open) => !open);
                          }}>Agendar</button>
                        </div>
                        {scheduledAt && (
                          <p className="mt-2 text-xs text-white/70">
                            {new Date(scheduledAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                          </p>
                        )}
                        {calendarOpen && (
                          <div className="mt-2">
                            <CloudsCalendar
                              value={scheduledAt}
                              onChange={setScheduledAt}
                              onDaySelect={() => setScheduleTimeComplete(false)}
                              onTimeComplete={() => {
                                setScheduleTimeComplete(true);
                                setCalendarOpen(false);
                              }}
                            />
                          </div>
                        )}
                      </fieldset>

                      <fieldset>
                        <legend className="mb-1 text-sm font-semibold">Visibilidade</legend>
                        <div className="flex gap-2">
                          <button type="button" className={styles.choice} aria-pressed={visibility === "public"} onClick={() => {
                            setVisibility("public");
                            setSelectedFollowers([]);
                            setError("");
                          }}>Público</button>
                          <button type="button" className={styles.choice} aria-pressed={visibility === "private"} onClick={() => {
                            setVisibility("private");
                            setError("");
                            if (visibility === "public") void loadFollowers();
                          }}>Privado</button>
                        </div>
                        {visibility === "private" && (
                          <fieldset className="mt-3 space-y-1.5">
                            <legend className="text-sm font-semibold">Convidar seguidores</legend>
                            {loadingFollowers ? (
                              <p role="status" className="text-xs text-white/65">Carregando seguidores...</p>
                            ) : followersError ? (
                              <div className="text-xs text-red-300">
                                <p role="alert">{followersError}</p>
                                <button type="button" className="mt-1 underline" onClick={() => void loadFollowers()}>Tentar novamente</button>
                              </div>
                            ) : followers.length === 0 ? (
                              <p className="text-xs text-white/65">Você ainda não segue ninguém.</p>
                            ) : followers.map((follower) => (
                              <label key={follower.id} className="flex items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  className="accent-[#9333EA]"
                                  checked={selectedFollowers.includes(follower.id)}
                                  onChange={(event) => {
                                    const checked = event.target.checked;
                                    setSelectedFollowers((previous) => checked
                                      ? [...previous, follower.id]
                                      : previous.filter((id) => id !== follower.id));
                                    setError("");
                                  }}
                                />
                                <span>{follower.displayName} <span className="text-white/65">@{follower.username}</span></span>
                              </label>
                            ))}
                          </fieldset>
                        )}
                      </fieldset>
                    </div>
                  </details>
                </fieldset>
              </div>
              <footer className={styles.footer}>
                {error && <p role="alert" className="mb-2 text-xs text-red-300">{error}</p>}
                <button type="submit" className={styles.primaryButton} disabled={submitting}>
                  {submitting ? "Publicando..." : "Publicar Cloud"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      </div>
    </dialog>
  );
}
