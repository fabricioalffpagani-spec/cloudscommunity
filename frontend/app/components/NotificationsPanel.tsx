"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BellIcon, XIcon } from "./ui-icons";
import { useSessionUser } from "./session-user";
import { subscribeToPushNotifications } from "../lib/push-subscription";

type NotificationFilter =
  | "all"
  | "follows"
  | "comments"
  | "clouds"
  | "messages";

const FILTER_OPTIONS: Array<{ id: NotificationFilter; label: string }> = [
  { id: "all", label: "Todas" },
  { id: "follows", label: "Seguidores" },
  { id: "comments", label: "Comentários" },
  { id: "clouds", label: "Clouds" },
  { id: "messages", label: "Mensagens" },
];

function matchesNotificationFilter(
  notification: AppNotification,
  filter: NotificationFilter,
) {
  if (filter === "all") return true;
  if (filter === "follows") {
    return (
      notification.type === "follow" || notification.type === "follow_request"
    );
  }
  if (filter === "comments") {
    return (
      notification.type === "cloud_comment" ||
      notification.type === "cloud_mention" ||
      notification.metadata?.sparkEvent === "sequence_comment"
    );
  }
  if (filter === "messages") {
    return (
      notification.type === "direct_message" ||
      notification.entityType === "conversation"
    );
  }
  if (filter === "clouds") {
    return (
      notification.entityType === "cloud" ||
      notification.type.startsWith("cloud_")
    );
  }
  return true;
}

function getNotificationTimeGroup(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Anteriores";
  const diffMs = Date.now() - date.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  if (diffMs < dayMs) return "Hoje";
  if (diffMs < 7 * dayMs) return "Esta semana";
  if (diffMs < 30 * dayMs) return "Este mês";
  return "Anteriores";
}

type NotificationActor = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string;
};

type AppNotification = {
  id: string;
  type: string;
  entityType: string;
  entityId: string;
  title: string;
  body: string;
  metadata?: Record<string, string> | null;
  isRead: boolean;
  createdAt: string;
  actor: NotificationActor | null;
  // local state after accept
  accepted?: boolean;
};

function formatRelativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `há ${days}d`;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
  }).format(date);
}

async function enableNativeNotifications() {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return;
  if ((await Notification.requestPermission()) !== "granted") return;
  await subscribeToPushNotifications();
}

async function markNotificationsRead() {
  try {
    const response = await fetch("/api/notifications/read", { method: "POST" });
    if (response.ok)
      window.dispatchEvent(new Event("clouds:notifications-read"));
  } catch {
    /* The next refresh will retain unread notifications. */
  }
}

export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [followingBack, setFollowingBack] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [activeFilter, setActiveFilter] = useState<NotificationFilter>("all");
  const { refresh } = useSessionUser();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const groupedNotifications = useMemo(() => {
    const filtered = notifications.filter((item) =>
      matchesNotificationFilter(item, activeFilter),
    );
    const order = ["Hoje", "Esta semana", "Este mês", "Anteriores"];
    const buckets = new Map<string, AppNotification[]>();
    for (const item of filtered) {
      const group = getNotificationTimeGroup(item.createdAt);
      const list = buckets.get(group) ?? [];
      list.push(item);
      buckets.set(group, list);
    }
    return order
      .map((label) => ({ label, items: buckets.get(label) ?? [] }))
      .filter((section) => section.items.length > 0);
  }, [activeFilter, notifications]);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `/api/notifications${showAll ? "?all=true" : ""}`,
        { cache: "no-store" },
      );
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        notifications?: AppNotification[];
      } | null;
      setNotifications(
        response.ok && Array.isArray(payload?.notifications)
          ? payload.notifications
          : [],
      );
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [showAll]);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), 5000);
    const handleFocus = () => void loadNotifications();
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadNotifications]);

  const respond = async (
    notification: AppNotification,
    action: "accept" | "decline",
  ) => {
    if (actingId) return;
    setActingId(notification.id);
    try {
      const response = await fetch(
        `/api/notifications/${encodeURIComponent(notification.id)}/${action}`,
        {
          method: "POST",
        },
      );
      if (response.ok) {
        if (action === "accept") {
          // Mark as accepted and refresh follower count
          setNotifications((current) =>
            current.map((item) =>
              item.id === notification.id ? { ...item, accepted: true } : item,
            ),
          );
          void refresh();
        } else {
          setNotifications((current) =>
            current.filter((item) => item.id !== notification.id),
          );
        }
      }
    } finally {
      setActingId(null);
    }
  };

  const followBack = async (notification: AppNotification) => {
    if (!notification.actor) return;
    setFollowingBack((prev) => new Set(prev).add(notification.id));
    try {
      const response = await fetch(
        `/api/follow/${encodeURIComponent(notification.actor.username)}`,
        { method: "POST" },
      );
      if (response.ok) void refresh();
    } finally {
      // keep the "Seguindo" state — don't remove from set
    }
  };

  const drawerContent = (
    <div
      className="fixed inset-0 z-[120]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Notificações"
    >
      <div className="notifications-backdrop-enter absolute inset-0 bg-black/50 backdrop-blur-[2px]" />
      <aside
        data-testid="notifications-drawer"
        className="notifications-drawer-enter absolute inset-y-0 left-0 flex w-full max-w-[400px] flex-col overflow-hidden rounded-r-2xl border-r border-white/10 bg-[#0d0720] shadow-[16px_0_48px_rgba(0,0,0,0.65)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shrink-0 px-5 pb-3 pt-5">
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-[24px] font-extrabold tracking-tight text-white"
              style={{
                fontFamily: "'Space Grotesk', 'DM Sans', system-ui, sans-serif",
              }}
            >
              Notificações
            </h2>
            <button
              type="button"
              aria-label="Fechar notificações"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 transition hover:bg-white/[0.08] hover:text-white"
            >
              <XIcon s={18} />
            </button>
          </div>

          <div
            className="notifications-filter-bar mt-4 flex items-center gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Filtrar notificações"
          >
            {FILTER_OPTIONS.map((option) => {
              const selected = activeFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveFilter(option.id)}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${
                    selected
                      ? "border-[#A855F7]/60 bg-[#A855F7]/20 text-white"
                      : "border-white/15 bg-white/[0.03] text-white/70 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-purple px-2 pb-4">
          {loading ? (
            <p className="px-5 py-12 text-center text-[13px] text-white/45">
              Carregando...
            </p>
          ) : groupedNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <BellIcon s={34} />
              <p className="mt-3 text-[15px] font-semibold text-white">
                Nenhuma notificação
              </p>
              <p className="mt-1 text-[13px] text-white/45">
                {activeFilter === "all"
                  ? "Você está em dia com tudo."
                  : "Nenhuma notificação nesta categoria."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-5 pt-2">
              {groupedNotifications.map((section) => (
                <section
                  key={section.label}
                  aria-label={section.label}
                  className="flex flex-col"
                >
                  <h3 className="px-3 pb-2 text-[14px] font-bold text-white/90">
                    {section.label}
                  </h3>
                  <div className="flex flex-col">
                    {section.items.map((notification) => {
                      const initials =
                        (notification.actor?.displayName ?? notification.title)
                          .trim()
                          .charAt(0)
                          .toUpperCase() || "C";
                      const messageCloudId = notification.metadata?.cloudId;
                      const messageId =
                        notification.metadata?.messageId ??
                        notification.entityId;
                      const cloudMessageHref =
                        messageCloudId &&
                        (notification.type === "cloud_mention" ||
                          notification.type === "cloud_comment")
                          ? `/cloud/${encodeURIComponent(messageCloudId)}/notification?message=${encodeURIComponent(messageId)}`
                          : null;
                      const cloudHref =
                        notification.entityType === "cloud"
                          ? `/cloud/${encodeURIComponent(notification.entityId)}/notification`
                          : null;
                      const conversationId =
                        notification.metadata?.conversationId ??
                        (notification.entityType === "conversation"
                          ? notification.entityId
                          : null);
                      const messageHref =
                        notification.type === "direct_message"
                          ? conversationId
                            ? `/messages?conversation=${encodeURIComponent(conversationId)}`
                            : notification.actor?.id
                              ? `/messages?id=${encodeURIComponent(notification.actor.id)}`
                              : "/messages"
                          : null;
                      const roomHref = notification.entityType === "spark_room"
                        ? notification.metadata?.sequenceId
                          ? "/sparks/sequencias?" + new URLSearchParams({
                              id: notification.metadata.sequenceId,
                              ...(notification.metadata.sparkId ? { spark: notification.metadata.sparkId } : {}),
                              ...(notification.metadata.commentId ? { comment: notification.metadata.commentId } : {}),
                            })
                          : `/sparks/juntos?room=${encodeURIComponent(notification.entityId)}`
                        : null;
                      const sparkHref = notification.entityType === "spark"
                        ? `/sparks?spark=${encodeURIComponent(notification.entityId)}`
                        : null;
                      const href =
                        roomHref ??
                        sparkHref ??
                        cloudMessageHref ??
                        cloudHref ??
                        messageHref ??
                        notification.actor?.profileUrl ??
                        null;
                      const alreadyFollowingBack = followingBack.has(
                        notification.id,
                      );
                      const continuation =
                        notification.type === "cloud_continuation"
                          ? notification.metadata
                          : null;

                      return (
                        <div
                          key={notification.id}
                          onClick={(event) => {
                            if (
                              !href ||
                              (event.target as HTMLElement).closest("a, button")
                            )
                              return;
                            onClose();
                            router.push(href);
                          }}
                          className={`rounded-xl px-3 py-2.5 transition hover:bg-white/[0.05] ${href ? "cursor-pointer" : ""}`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 shrink-0">
                              {href ? (
                                <Link
                                  href={href}
                                  onClick={onClose}
                                  aria-label={`Abrir ${notification.title}`}
                                >
                                  <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-[#7C3AED] text-[14px] font-bold text-white">
                                    {notification.actor?.avatarUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={notification.actor.avatarUrl}
                                        alt=""
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      initials
                                    )}
                                  </div>
                                </Link>
                              ) : (
                                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#7C3AED] text-[14px] font-bold text-white">
                                  {initials}
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                {href ? (
                                  <Link
                                    href={href}
                                    onClick={onClose}
                                    className="truncate text-[14px] font-semibold text-white hover:underline"
                                  >
                                    {notification.title}
                                  </Link>
                                ) : (
                                  <p className="truncate text-[14px] font-semibold text-white">
                                    {notification.title}
                                  </p>
                                )}
                                <span className="shrink-0 text-[12px] text-white/35">
                                  {formatRelativeTime(notification.createdAt)}
                                </span>
                              </div>
                              {continuation?.continuationCloudId &&
                              continuation?.originCloudId ? (
                                <p className="mt-0.5 text-[13px] leading-snug text-white/65">
                                  Criou a Cloud{" "}
                                  <Link
                                    href={`/cloud/${encodeURIComponent(continuation.continuationCloudId)}/notification`}
                                    onClick={onClose}
                                    className="font-semibold text-[#D8B4FE] hover:text-white hover:underline"
                                  >
                                    {continuation.continuationCloudTitle ??
                                      "continuação"}
                                  </Link>{" "}
                                  com base em{" "}
                                  <Link
                                    href={`/cloud/${encodeURIComponent(continuation.originCloudId)}/notification`}
                                    onClick={onClose}
                                    className="font-semibold text-[#D8B4FE] hover:text-white hover:underline"
                                  >
                                    {continuation.originCloudTitle ??
                                      "sua Cloud"}
                                  </Link>
                                  .
                                </p>
                              ) : href ? (
                                <Link
                                  href={href}
                                  onClick={onClose}
                                  className="mt-0.5 block text-[13px] leading-snug text-white/65 hover:text-white"
                                >
                                  {notification.body}
                                </Link>
                              ) : (
                                <p className="mt-0.5 text-[13px] leading-snug text-white/65">
                                  {notification.body}
                                </p>
                              )}

                              {notification.type === "follow_request" &&
                                !notification.accepted && (
                                  <div className="mt-2.5 flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={actingId === notification.id}
                                      onClick={() =>
                                        void respond(notification, "accept")
                                      }
                                      className="rounded-lg bg-[#9333EA] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#A855F7] disabled:opacity-60"
                                    >
                                      Aceitar
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actingId === notification.id}
                                      onClick={() =>
                                        void respond(notification, "decline")
                                      }
                                      className="rounded-lg border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-[12px] font-semibold text-white/75 transition hover:bg-white/10 disabled:opacity-60"
                                    >
                                      Recusar
                                    </button>
                                  </div>
                                )}

                              {notification.type === "follow_request" &&
                                notification.accepted && (
                                  <div className="mt-2.5 flex items-center gap-2">
                                    <span className="text-[12px] font-semibold text-[#22C55E]">
                                      ✓ Aceito
                                    </span>
                                    {notification.actor && (
                                      <button
                                        type="button"
                                        disabled={alreadyFollowingBack}
                                        onClick={() =>
                                          void followBack(notification)
                                        }
                                        className={`rounded-lg px-3.5 py-1.5 text-[12px] font-semibold transition ${
                                          alreadyFollowingBack
                                            ? "cursor-default border border-white/10 bg-white/[0.04] text-white/45"
                                            : "bg-[#9333EA] text-white hover:bg-[#A855F7]"
                                        }`}
                                      >
                                        {alreadyFollowingBack
                                          ? "Seguindo"
                                          : "Seguir de volta"}
                                      </button>
                                    )}
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
        {!loading && notifications.length > 0 && (
          <div className="shrink-0 border-t border-white/[0.08] px-4 py-3">
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              className="w-full rounded-xl py-2 text-[13px] font-semibold text-[#C084FC] transition hover:bg-white/[0.06] hover:text-white"
            >
              {showAll ? "Mostrar menos" : "Ver tudo"}
            </button>
          </div>
        )}
      </aside>
    </div>
  );

  if (typeof document === "undefined") return drawerContent;
  return createPortal(drawerContent, document.body);
}

export function NotificationsBell({
  buttonClassName,
  openFromUrl = false,
  label,
}: {
  buttonClassName?: string;
  openFromUrl?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const router = useRouter();
  const { user, status } = useSessionUser();

  useEffect(() => {
    if (status !== "authenticated" || !user || user.isGuest) return;
    if (!openFromUrl) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("notifications") !== "1") return;
    url.searchParams.delete("notifications");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    setOpen(true);
    setUnreadCount(0);
    void markNotificationsRead();
  }, [openFromUrl, status, user]);

  const loadUnread = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as {
        unreadCount?: number;
      } | null;
      if (response.ok) {
        const count =
          typeof payload?.unreadCount === "number" ? payload.unreadCount : 0;
        setUnreadCount(count);
        const badgeNavigator = navigator as Navigator & {
          setAppBadge?: (value?: number) => Promise<void>;
          clearAppBadge?: () => Promise<void>;
        };
        if (count > 0) void badgeNavigator.setAppBadge?.(count);
        else void badgeNavigator.clearAppBadge?.();
      }
    } catch {
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || !user || user.isGuest) return;
    void loadUnread();
    const timer = window.setInterval(() => void loadUnread(), 5000);
    const handleFocus = () => void loadUnread();
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadUnread, status, user]);

  return (
    <>
      <button
        type="button"
        aria-label="Notificações"
        title={label ?? "Notificações"}
        onClick={() => {
          if (status !== "authenticated" || !user || user.isGuest) {
            router.push(
              `/login?returnTo=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`,
            );
            return;
          }
          if (
            "Notification" in window &&
            Notification.permission !== "denied"
          ) {
            void enableNativeNotifications();
          }
          setUnreadCount(0);
          void (
            navigator as Navigator & { clearAppBadge?: () => Promise<void> }
          ).clearAppBadge?.();
          setOpen(true);
          void markNotificationsRead();
        }}
        className={`relative ${buttonClassName ?? "flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.07] text-white transition hover:bg-white/[0.13]"}`}
      >
        <BellIcon s={28} />
        {label && <span>{label}</span>}
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#9333EA] px-1 text-[11px] font-bold leading-none text-white ring-2 ring-black">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <NotificationsPanel
          onClose={() => {
            setOpen(false);
            void loadUnread();
          }}
        />
      )}
    </>
  );
}
