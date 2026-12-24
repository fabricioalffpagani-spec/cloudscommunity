"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSessionUser } from "./session-user";

const unreadRequests = new Map<string, Promise<number | null>>();

function fetchUnreadContacts(userId: string) {
  const pending = unreadRequests.get(userId);
  if (pending) return pending;
  const request = fetch("/api/direct-messages/unread", { credentials: "include", cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return null;
      const result = await response.json() as { unreadContacts?: number };
      return typeof result.unreadContacts === "number" ? result.unreadContacts : null;
    })
    .catch(() => null)
    .finally(() => unreadRequests.delete(userId));
  unreadRequests.set(userId, request);
  return request;
}

export function MessagesNavLink({
  active = false,
  iconOnly = false,
  compact = false,
  href = "/messages",
  text = "Mensagens",
}: {
  active?: boolean;
  iconOnly?: boolean;
  compact?: boolean;
  href?: string;
  text?: string;
}) {
  const [unreadContacts, setUnreadContacts] = useState(0);
  const { user, status } = useSessionUser();

  const userId = user?.id;
  const isGuest = user?.isGuest;
  useEffect(() => {
    if (status !== "authenticated" || !userId || isGuest) {
      setUnreadContacts(0);
      return;
    }
    let active = true;
    const refresh = () => {
      void fetchUnreadContacts(userId).then((count) => {
        if (active && count !== null) setUnreadContacts(count);
      });
    };
    const initial = window.setTimeout(refresh, 250);
    window.addEventListener("focus", refresh);
    window.addEventListener("direct-message-received", refresh);
    window.addEventListener("direct-message-read", refresh);
    const intervalId = window.setInterval(refresh, 10_000);
    return () => {
      active = false;
      window.clearTimeout(initial);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("direct-message-received", refresh);
      window.removeEventListener("direct-message-read", refresh);
      window.clearInterval(intervalId);
    };
  }, [status, userId, isGuest]);

  const resolvedHref = status === "anonymous" || user?.isGuest
    ? `/login?returnTo=${encodeURIComponent(href)}`
    : href;

  const label = unreadContacts > 0
    ? `${text}, ${unreadContacts} contato${unreadContacts === 1 ? "" : "s"} com mensagens não lidas`
    : text;

  const iconSize = compact ? 22 : 32;

  return (
    <Link
      href={resolvedHref}
      prefetch={false}
      aria-label={label}
      title={text}
      className={`flex flex-col items-center ${compact ? "gap-1" : "gap-2"} transition hover:text-[#A855F7] ${active ? "text-[#A855F7]" : "text-white"}`}
    >
      <span className="relative inline-flex" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        {unreadContacts > 0 && (
          <span className={`absolute flex items-center justify-center rounded-full bg-[#9333EA] px-1 font-bold leading-none text-white ring-2 ring-black ${compact ? "-right-2 -top-1.5 h-4 min-w-4 text-[10px]" : "-right-2 -top-2 h-5 min-w-5 text-[11px]"}`}>
            {unreadContacts > 99 ? "99+" : unreadContacts}
          </span>
        )}
      </span>
      {!iconOnly && <span className={compact ? "text-[11px] font-semibold leading-none" : "text-[13px] font-semibold"}>{text}</span>}
    </Link>
  );
}
