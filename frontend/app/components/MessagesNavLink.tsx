"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSessionUser } from "./session-user";

type Conversation = { id: string; unreadCount: number };
type ConversationsResponse = { conversations?: Conversation[] };

export function MessagesNavLink({
  active = false,
  iconOnly = false,
  compact = false,
  href = "/messages",
  text = "Messages",
}: {
  active?: boolean;
  iconOnly?: boolean;
  compact?: boolean;
  href?: string;
  text?: string;
}) {
  const [unreadContacts, setUnreadContacts] = useState(0);
  const { user, status } = useSessionUser();

  const loadUnreadContacts = useCallback(async () => {
    try {
      const response = await fetch("/api/direct-messages/conversations", { credentials: "include" });
      if (!response.ok) return;

      const payload = (await response.json()) as ConversationsResponse;
      const conversations = Array.isArray(payload.conversations) ? payload.conversations : [];
      setUnreadContacts(new Set(
        conversations
          .filter((conversation) => conversation.unreadCount > 0)
          .map((conversation) => conversation.id),
      ).size);
    } catch {
      // A navegação continua utilizável mesmo se as conversas não puderem ser carregadas.
    }
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || !user || user.isGuest) return;
    void loadUnreadContacts();
    const refresh = () => void loadUnreadContacts();
    window.addEventListener("focus", refresh);
    window.addEventListener("direct-message-received", refresh);
    window.addEventListener("direct-message-read", refresh);
    const intervalId = window.setInterval(refresh, 10_000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("direct-message-received", refresh);
      window.removeEventListener("direct-message-read", refresh);
      window.clearInterval(intervalId);
    };
  }, [loadUnreadContacts, status, user]);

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
      aria-label={label}
      title={text}
      className={`flex flex-col items-center ${compact ? "gap-1" : "gap-2"} transition hover:text-[#A855F7] ${active ? "text-[#A855F7]" : "text-white"}`}
    >
      <span className="relative inline-flex" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        {unreadContacts > 0 && (
          <span className={`absolute flex items-center justify-center rounded-full bg-[#9333EA] px-1 font-bold leading-none text-white ring-2 ring-[#060410] ${compact ? "-right-2 -top-1.5 h-4 min-w-4 text-[10px]" : "-right-2 -top-2 h-5 min-w-5 text-[11px]"}`}>
            {unreadContacts > 99 ? "99+" : unreadContacts}
          </span>
        )}
      </span>
      {!iconOnly && <span className={compact ? "text-[11px] font-semibold leading-none" : "text-[13px] font-semibold"}>{text}</span>}
    </Link>
  );
}
