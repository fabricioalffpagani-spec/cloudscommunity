"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SessionUserAvatar, useSessionUser } from "./session-user";
import { LongPressHint } from "./LongPressHint";
import { MessagesNavLink } from "./MessagesNavLink";

type FeedTab = "for-you" | "trending" | "following" | "meet";

const MOBILE_FEED_PAGES = ["/", "/sparks", "/sparks/sequencias"];

function blocksFeedSwipe(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(target.closest('input, textarea, select, dialog, [role="dialog"], [data-feed-swipe-ignore]'))
  );
}

/** Horizontal mobile navigation that leaves vertical scrolling and controls alone. */
export function useMobileFeedTabSwipe(enabled = true) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const start = useRef<{ x: number; y: number } | null>(null);
  const swipeHandled = useRef(false);
  const pageIndex = MOBILE_FEED_PAGES.indexOf(pathname);
  const previousPage = pageIndex > 0 ? MOBILE_FEED_PAGES[pageIndex - 1] : undefined;
  const nextPage = pageIndex >= 0 ? MOBILE_FEED_PAGES[pageIndex + 1] : undefined;
  // Links and buttons deliberately participate: a confirmed swipe cancels their click below.

  useEffect(() => {
    if (!enabled) return;
    if (previousPage) router.prefetch(previousPage);
    if (nextPage) router.prefetch(nextPage);
  }, [enabled, previousPage, nextPage, router]);

  const completeSwipe = useCallback(
    (target: EventTarget | null, x: number, y: number) => {
      const initial = start.current;
      start.current = null;
      if (
        swipeHandled.current ||
        !initial ||
        blocksFeedSwipe(target) ||
        !window.matchMedia("(max-width: 767px)").matches
      )
        return;
      const deltaX = x - initial.x;
      const deltaY = y - initial.y;
      if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      const destination = deltaX < 0 ? nextPage : previousPage;
      if (!destination) return;
      swipeHandled.current = true;
      document.documentElement.dataset.mobileTabTransition =
        deltaX < 0 ? "forward" : "back";
      router.push(
        `${destination}${searchParams.get("mobilePreview") === "1" ? "?mobilePreview=1" : ""}`,
      );
      window.setTimeout(() => {
        swipeHandled.current = false;
        delete document.documentElement.dataset.mobileTabTransition;
      }, 360);
    },
    [nextPage, previousPage, router, searchParams],
  );

  useEffect(() => {
    if (!enabled) return;
    // Capture native touch events so a feed scroller cannot swallow the swipe.
    const onStart = (event: TouchEvent) => {
      const touch = event.touches.length === 1 && !blocksFeedSwipe(event.target) ? event.touches[0] : null;
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (touch) completeSwipe(event.target, touch.clientX, touch.clientY);
    };
    document.addEventListener("touchstart", onStart, {
      capture: true,
      passive: true,
    });
    document.addEventListener("touchend", onEnd, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("touchstart", onStart, true);
      document.removeEventListener("touchend", onEnd, true);
    };
  }, [enabled, completeSwipe]);

  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse" || blocksFeedSwipe(event.target)) return;
      start.current = { x: event.clientX, y: event.clientY };
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse") return;
      completeSwipe(event.target, event.clientX, event.clientY);
    },
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") start.current = null;
    },
    onTouchCancel: () => {
      start.current = null;
    },
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (!swipeHandled.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/** Desktop links remain immediate; the generous mobile title area opens after a double tap. */
export function MobileCloudEntryLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const lastTap = useRef(0);

  return (
    <Link
      href={href}
      className={className}
      onClick={(event) => {
        if (!window.matchMedia("(max-width: 767px)").matches) return;
        const now = Date.now();
        if (now - lastTap.current < 350) {
          lastTap.current = 0;
          event.preventDefault();
          router.push(href);
          return;
        }
        lastTap.current = now;
        event.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="27"
      height="27"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M9 22V12h6v10" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg
      viewBox="0 0 24 22"
      width="24"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 19h12a4.7 4.7 0 0 0 .3-9.4 6.4 6.4 0 0 0-12.6 0A4.7 4.7 0 0 0 6 19Z" />
      <path d="m10.25 9.75 5.25 3.05-5.25 3.05Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MobileFeedHeader(
  props: Parameters<typeof MobileFeedHeaderContent>[0],
) {
  return (
    <Suspense fallback={null}>
      <MobileFeedHeaderContent {...props} />
    </Suspense>
  );
}

function MobileFeedHeaderContent({
  active,
  onSearch,
}: {
  active?: FeedTab;
  onSearch?: () => void;
}) {
  const searchParams = useSearchParams();
  const previewSuffix =
    searchParams.get("mobilePreview") === "1" ? "?mobilePreview=1" : "";
  const tabs: Array<{
    id: FeedTab;
    label: string;
    href: string;
    hint: string;
  }> = [
    {
      id: "for-you",
      label: "Converse ao vivo",
      href: "/",
      hint: "Converse ao vivo: Clouds para conversar agora.",
    },
    {
      id: "trending",
      label: "Em alta",
      href: "/trending",
      hint: "Em alta: Clouds mais hypadas na plataforma.",
    },
    {
      id: "following",
      label: "Leia Conversas",
      href: "/read",
      hint: "Leia Conversas: conversas encerradas disponíveis para leitura.",
    },
  ];

  return (
    <header className="grid h-[72px] grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-1 px-3.5 pt-[max(.5rem,env(safe-area-inset-top))] md:hidden">
      <Link
        href={`/${previewSuffix}`}
        aria-label="Ir para a página inicial"
        className="flex h-[38px] w-[38px] items-center justify-center"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo_clouds.png"
          alt="Clouds Community"
          className="h-[38px] w-[38px] object-contain"
        />
      </Link>
      <nav
        aria-label="Categorias do feed"
        className="flex min-w-0 items-center justify-center gap-3.5 whitespace-nowrap sm:gap-5"
      >
        {tabs.map((tab) => (
          <LongPressHint key={tab.id} hint={tab.hint}>
            <Link
              href={`${tab.href}${previewSuffix}`}
              className={`relative text-[12px] font-semibold sm:text-[13px] ${active === tab.id ? "text-[#B44DFF]" : "text-white/60"}`}
            >
              {tab.label}
              {active === tab.id && (
                <span className="absolute -bottom-3 left-1 right-1 h-1 rounded-full bg-[#A855F7]" />
              )}
            </Link>
          </LongPressHint>
        ))}
      </nav>
      {onSearch ? (
        <button
          type="button"
          aria-label="Buscar"
          onClick={onSearch}
          className="justify-self-center text-white"
        >
          <SearchIcon />
        </button>
      ) : (
        <span />
      )}
    </header>
  );
}

export function MobileAppNav(props: Parameters<typeof MobileAppNavContent>[0]) {
  return (
    <Suspense fallback={null}>
      <MobileAppNavContent {...props} />
    </Suspense>
  );
}

function MobileAppNavContent({
  active,
  force = false,
  minimal = false,
  iconOnly = false,
  profileHasActiveSequence = false,
}: {
  active?: "home" | "messages" | "sparks" | "trending" | "profile";
  force?: boolean;
  minimal?: boolean;
  iconOnly?: boolean;
  profileHasActiveSequence?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useSessionUser();
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    if (force || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [force]);
  const [unreadNotifications, setUnreadNotifications] = useState(false);
  useEffect(() => {
    setUnreadNotifications(false);
    if (!force && !isMobile) return;
    if (!user?.id) {
      setUnreadNotifications(false);
      return;
    }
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
  }, [user?.id, force, isMobile]);
  const previewSuffix =
    searchParams.get("mobilePreview") === "1" ? "?mobilePreview=1" : "";
  const isActive = (id: NonNullable<typeof active>) =>
    active === id ||
    (id === "profile" && pathname.startsWith("/profile")) ||
    (id === "sparks" && pathname.startsWith("/sparks"));
  const color = (id: NonNullable<typeof active>) =>
    isActive(id) ? "text-[#C084FC]" : "text-white/80";

  if (!force && !isMobile) return null;

  return (
    <nav
      className={`mobile-app-nav fixed inset-x-0 z-50 grid ${minimal ? "grid-cols-4" : "grid-cols-5"} items-center border-t border-white/[.12] bg-black pb-2 pt-2 ${iconOnly ? "min-h-16" : ""} ${force ? "" : "md:hidden"}`}
      aria-label="Navegação móvel"
    >
      <Link
        href={`/${previewSuffix}`}
        aria-label="Início"
        className={`flex flex-col items-center justify-center gap-1 py-1 transition hover:text-[#C084FC] ${color("home")}`}
      >
        <HomeIcon />
        {!iconOnly && <span className="text-[11px] font-semibold leading-none">Início</span>}
      </Link>
      <div className={`flex justify-center py-1 ${minimal ? "order-3" : ""} ${color("messages")}`}>
        <MessagesNavLink
          compact
          iconOnly={iconOnly}
          active={isActive("messages")}
          href={`/messages${previewSuffix}`}
          text="Mensagens"
        />
      </div>
      {!minimal && <Link
        href={`/?create=1${previewSuffix ? "&mobilePreview=1" : ""}`}
        aria-label="Publicar"
        className="mx-auto flex flex-col items-center justify-center gap-1 rounded-2xl bg-[#9333EA] px-3 py-1.5 text-white shadow-[0_4px_16px_rgba(147,51,234,0.45)] transition hover:bg-[#A855F7]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/cloud-plus-compact.png"
          alt=""
          aria-hidden="true"
          className="h-6 w-6 object-contain drop-shadow-[0_0_0.2px_white]"
        />
        <span className="text-[11px] font-bold leading-none text-white">
          Publicar
        </span>
      </Link>}
      <Link
        href={`/sparks${previewSuffix}`}
        aria-label="Sparks"
        className={`flex flex-col items-center justify-center gap-1 py-1 transition hover:text-[#C084FC] ${minimal ? "order-2" : ""} ${color("sparks")}`}
      >
        <SparkIcon />
        {!iconOnly && <span className="text-[11px] font-semibold leading-none">Sparks</span>}
      </Link>
      <Link
        href={`/profile${previewSuffix}`}
        aria-label={
          unreadNotifications
            ? "Meu perfil, notificações não visualizadas"
            : "Meu perfil"
        }
        aria-current={isActive("profile") ? "page" : undefined}
        className={`flex flex-col items-center justify-center gap-1 py-1 transition hover:text-[#C084FC] ${minimal ? "order-4" : ""} ${color("profile")}`}
      >
        <span className={`relative inline-flex rounded-full ${iconOnly && profileHasActiveSequence ? "p-0.5 ring-1 ring-[#e497ff]" : ""}`}>
          <SessionUserAvatar user={user} size={24} className="rounded-full" />
          {unreadNotifications && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#A855F7] ring-2 ring-black"
            />
          )}
        </span>
        {!iconOnly && <span className="text-[11px] font-semibold leading-none">Perfil</span>}
      </Link>
    </nav>
  );
}
