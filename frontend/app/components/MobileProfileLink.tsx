"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { SessionUserAvatar, useSessionUser } from "./session-user";

export function MobileProfileLink({ force = false }: { force?: boolean }) {
  return <Suspense fallback={null}><ProfileShortcut force={force} /></Suspense>;
}

function ProfileShortcut({ force }: { force: boolean }) {
  const { user, status } = useSessionUser();
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (force || !window.matchMedia) return;
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [force]);
  const searchParams = useSearchParams();
  const previewSuffix = searchParams.get("mobilePreview") === "1" ? "?mobilePreview=1" : "";
  const [unreadNotifications, setUnreadNotifications] = useState(false);
  useEffect(() => {
    setUnreadNotifications(false);
    if ((!force && !mobile) || status !== "authenticated" || !user?.id || user.isGuest) return;
    let active = true;
    let requestId = 0;
    const load = async () => {
      const currentRequest = ++requestId;
      try {
        const response = await fetch("/api/notifications", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { unreadCount?: number };
        if (active && currentRequest === requestId)
          setUnreadNotifications((payload.unreadCount ?? 0) > 0);
      } catch {
        /* Keep the previous state until the next refresh. */
      }
    };
    const refresh = () => void load();
    refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    window.addEventListener("clouds:notifications-read", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("clouds:notifications-read", refresh);
    };
  }, [user?.id, user?.isGuest, status, force, mobile]);
  if (!force && !mobile) return null;

  return (
      <Link
        href={`/profile${previewSuffix}`}
        prefetch={false}
        data-feed-swipe-ignore
        aria-label={
          unreadNotifications
            ? "Meu perfil, notificações não visualizadas"
            : "Meu perfil"
        }
        className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full hover:bg-white/10"
      >
        <span className="relative inline-flex rounded-full">
          <SessionUserAvatar user={user} size={27} className="rounded-full" />
          {unreadNotifications && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#A855F7] ring-2 ring-black"
            />
          )}
        </span>
      </Link>
  );
}
