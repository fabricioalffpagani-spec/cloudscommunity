"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HeaderBrand } from "./HeaderBrand";
import { MessagesNavLink } from "./MessagesNavLink";
import { NotificationsBell } from "./NotificationsPanel";
import { CloudScopeTabs, type CloudScope } from "./CloudScopeTabs";
import { GearIcon } from "./ui-icons";
import {
  SessionUserAvatar,
  UserAvatar,
  getSessionUserDisplayName,
  getSessionUserHandle,
  useSessionUser,
} from "./session-user";

type RecommendedUser = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string;
  isSelf?: boolean;
};
type TrendingCloud = {
  id: string;
  title: string;
  rank: number;
  hypesCount: number;
};

function NavIcon({ name }: { name: "home" | "people" | "sparks" | "sequences" | "sticks" }) {
  const path = {
    home: (
      <>
        <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z" />
        <path d="M9 21v-8h6v8" />
      </>
    ),
    people: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    sparks: <path d="M6 19h12a4.7 4.7 0 0 0 .3-9.4 6.4 6.4 0 0 0-12.6 0A4.7 4.7 0 0 0 6 19Z M10.5 10.5l4.5 2.8-4.5 2.7Z" />,
    sequences: <path d="M6 4h12 M4 7h16 M5 10h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z M10 12.5l4 2.5-4 2.5Z" />,
    sticks: <path d="M14 19H6a4.7 4.7 0 0 1-.3-9.4 6.4 6.4 0 0 1 12.6 0 4.7 4.7 0 0 1 3.7 5.2L17 19Z M14 19v-2.2a2 2 0 0 1 2-2h6" />,
  }[name];
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

const SIDEBAR_STORAGE_KEY = "clouds:sidebar-collapsed";

const STANDALONE_ROUTE_PREFIXES = [
  "/login",
  "/signup",
  "/reset-password",
  "/verify-email",
  "/onboarding",
  "/google-onboarding",
  "/mini-cloud",
  "/invite",
  "/entrenoclouds",
  "/cloudscommunity",
];

export function isStandaloneDesktopRoute(pathname: string) {
  return STANDALONE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "1" || saved === "0") {
        setCollapsed(saved === "1");
        return;
      }
      if (window.innerWidth >= 768 && window.innerWidth <= 940) {
        setCollapsed(true);
      }
    } catch {
      /* Ignore storage access errors in restricted environments. */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* Ignore storage access errors in restricted environments. */
      }
      return next;
    });
  }, []);

  return { collapsed, toggleCollapsed };
}

function SidebarToggleIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export function HomeSidebar({
  onPublish,
  collapsed = false,
  onToggleCollapsed,
}: {
  onPublish?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const { user } = useSessionUser();
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [people, setPeople] = useState<RecommendedUser[]>([]);
  const isHomeActive = pathname === "/" || pathname === "/read";
  const isMessagesActive = pathname.startsWith("/messages");
  const isMeetActive = pathname === "/meet";
  const isSequencesActive = pathname === "/sparks/sequencias" || pathname.startsWith("/sparks/sequencias/");
  const isSparksActive = !isSequencesActive && (pathname === "/sparks" || pathname.startsWith("/sparks/"));
  const isSticksActive = pathname === "/sticks" || pathname.startsWith("/sticks/");
  const isProfileActive = pathname === "/profile";
  const isSettingsActive = pathname.startsWith("/settings");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/users/meet", { cache: "no-store" });
        const data = (await response.json()) as {
          ok?: boolean;
          popularRecent?: RecommendedUser[];
          popularAllTime?: RecommendedUser[];
          nearby?: RecommendedUser[];
          newUsers?: RecommendedUser[];
        };
        if (!cancelled && response.ok && data.ok) {
          const seen = new Set<string>();
          const merged = [
            ...(data.popularRecent ?? []),
            ...(data.popularAllTime ?? []),
            ...(data.nearby ?? []),
            ...(data.newUsers ?? []),
          ].filter((person) => {
            if (!person?.id || person.isSelf || seen.has(person.id))
              return false;
            seen.add(person.id);
            return true;
          });
          setPeople(merged);
        }
      } catch {
        /* Keep the latest successful recommendations. */
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user?.id]);
  return (
    <aside
      className={`home-sidebar ${collapsed ? "home-sidebar-collapsed" : ""}`}
      data-collapsed={collapsed ? "true" : "false"}
      aria-label="Menu principal"
    >
      {onToggleCollapsed && (
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={
            collapsed ? "Expandir menu lateral" : "Recolher menu lateral"
          }
          aria-expanded={!collapsed}
          title={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
          className="home-sidebar-toggle"
        >
          <SidebarToggleIcon />
        </button>
      )}
      <div className="home-sidebar-inner">
        <div className="home-sidebar-header">
          <Link href="/" className="home-sidebar-brand" title="Clouds Community">
            <HeaderBrand />
          </Link>
        </div>
        <nav className="home-sidebar-nav" aria-label="Navegação principal">
          <Link
            href="/"
            aria-label="Início"
            title="Início"
            aria-current={isHomeActive ? "page" : undefined}
            className={`home-sidebar-link ${isHomeActive ? "home-sidebar-link-active" : ""}`}
          >
            <NavIcon name="home" />
            <span className="home-sidebar-label">Início</span>
          </Link>
          <div
            className={`home-sidebar-message ${isMessagesActive ? "home-sidebar-message-active" : ""}`}
          >
            <MessagesNavLink
              text="Mensagens"
              active={isMessagesActive}
              iconOnly={collapsed}
            />
          </div>
          <div className="home-sidebar-notifications">
            <NotificationsBell
              buttonClassName="home-sidebar-link"
              label={collapsed ? undefined : "Notificações"}
            />
          </div>
          <Link
            href="/meet"
            aria-label="Conheça"
            title="Conheça"
            aria-current={isMeetActive ? "page" : undefined}
            className={`home-sidebar-link ${isMeetActive ? "home-sidebar-link-active" : ""}`}
          >
            <NavIcon name="people" />
            <span className="home-sidebar-label">Conheça</span>
          </Link>
          <Link
            href="/sparks"
            aria-label="Sparks"
            title="Sparks"
            aria-current={isSparksActive ? "page" : undefined}
            className={`home-sidebar-link ${isSparksActive ? "home-sidebar-link-active" : ""}`}
          >
            <NavIcon name="sparks" />
            <span className="home-sidebar-label">Sparks</span>
          </Link>
          <Link
            href="/sparks/sequencias"
            aria-label="Sequências"
            title="Sequências"
            aria-current={isSequencesActive ? "page" : undefined}
            className={`home-sidebar-link ${isSequencesActive ? "home-sidebar-link-active" : ""}`}
          >
            <NavIcon name="sequences" />
            <span className="home-sidebar-label">Sequências</span>
          </Link>
          <Link
            href="/sticks"
            aria-label="Sticks"
            title="Sticks"
            aria-current={isSticksActive ? "page" : undefined}
            className={`home-sidebar-link ${isSticksActive ? "home-sidebar-link-active" : ""}`}
          >
            <NavIcon name="sticks" />
            <span className="home-sidebar-label">Sticks</span>
          </Link>
          <button
            type="button"
            aria-label="Publicar"
            title="Publicar"
            className="home-sidebar-publish"
            onClick={onPublish ?? (() => router.push("/?create=1"))}
          >
            <span className="home-sidebar-publish-icon-wrap" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/cloud-plus-compact.png"
                alt=""
                className="home-sidebar-publish-icon"
              />
            </span>
            <span className="home-sidebar-label">Publicar</span>
          </button>
        </nav>
        <section className="home-sidebar-people" aria-label="Conheça">
          <h2>Conheça</h2>
          {people.length ? (
            people.slice(0, 5).map((person) => (
              <Link
                key={person.id}
                href={
                  person.profileUrl || `/users/${encodeURIComponent(person.id)}`
                }
                className="home-sidebar-person"
              >
                <UserAvatar
                  user={{
                    id: person.id,
                    username: person.username,
                    displayName: person.displayName,
                    avatarUrl: person.avatarUrl,
                  }}
                  size={34}
                  className="rounded-full"
                />
                <span className="truncate">{person.displayName}</span>
              </Link>
            ))
          ) : (
            <p className="text-sm text-white/45">
              Nenhuma sugestão no momento.
            </p>
          )}
          {people.length > 5 && (
            <Link href="/meet" className="home-sidebar-more">
              Ver mais
            </Link>
          )}
        </section>
        <div className="home-sidebar-account">
          <Link
            href="/profile"
            aria-label="Meu perfil"
            title="Meu perfil"
            aria-current={isProfileActive ? "page" : undefined}
            className={`home-sidebar-profile flex min-w-0 items-center gap-3 rounded-xl transition ${isProfileActive ? "text-[#c084fc]" : ""}`}
          >
            <SessionUserAvatar
              user={user}
              size={42}
              className="rounded-full"
            />
            <span className="home-sidebar-account-meta min-w-0">
              <strong className="block truncate text-sm">
                {user && !user.isGuest
                  ? getSessionUserDisplayName(user)
                  : "Visitante"}
              </strong>
              {user && !user.isGuest && (
                <small className="block truncate text-white/50">
                  {getSessionUserHandle(user)}
                </small>
              )}
            </span>
          </Link>
          <Link
            href="/settings"
            aria-label="Configurações"
            title="Configurações"
            aria-current={isSettingsActive ? "page" : undefined}
            className={`home-sidebar-settings ml-auto shrink-0 transition ${isSettingsActive ? "text-[#c084fc]" : "text-white/60 hover:text-white"}`}
          >
            <GearIcon s={22} />
          </Link>
        </div>
      </div>
    </aside>
  );
}

export function DesktopCoreNavigation({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const { collapsed, toggleCollapsed } = useSidebarCollapsed();
  const isStandalone = isStandaloneDesktopRoute(pathname);
  const feedRoute = pathname === "/" || pathname === "/read";

  if (isStandalone) {
    return <div className="desktop-core-content">{children}</div>;
  }

  return (
    <div
      className={feedRoute ? "desktop-feed-frame" : "desktop-core-frame"}
      data-sidebar-collapsed={collapsed ? "true" : "false"}
    >
      <div
        className={
          feedRoute ? "desktop-feed-sidebar" : "desktop-core-sidebar"
        }
      >
        <HomeSidebar
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
        />
      </div>
      <div
        className={
          feedRoute ? "desktop-feed-content" : "desktop-core-content"
        }
      >
        {children}
      </div>
      {feedRoute && (
        <div className="desktop-feed-trending">
          <HomeTrendingPanel />
        </div>
      )}
    </div>
  );
}

function FeedSearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function DesktopFeedHeader({
  active,
  scope,
  onScopeChange,
  onSearch,
}: {
  active: "live" | "read";
  scope: CloudScope;
  onScopeChange: (scope: CloudScope) => void;
  onSearch: () => void;
}) {
  return (
    <div className="desktop-feed-header">
      <button type="button" onClick={onSearch} className="home-desktop-search">
        <FeedSearchIcon />
        <span>Buscar Clouds, pessoas ou temas</span>
      </button>
      <div className="home-desktop-tabs">
        <nav aria-label="Áreas de conteúdo">
          <Link href="/" aria-current={active === "live" ? "page" : undefined}>
            Converse ao vivo
          </Link>
          <Link
            href="/read"
            aria-current={active === "read" ? "page" : undefined}
          >
            Leia conversas
          </Link>
        </nav>
        <CloudScopeTabs value={scope} onChange={onScopeChange} />
      </div>
    </div>
  );
}

export function DesktopFeedComposer({
  onPublish,
}: {
  onPublish?: () => void;
}) {
  const { user } = useSessionUser();
  const router = useRouter();
  const publish = onPublish ?? (() => router.push("/?create=1"));
  return (
    <div className="home-composer">
      <SessionUserAvatar user={user} size={42} className="rounded-full" />
      <button type="button" onClick={publish} className="home-composer-prompt">
        Sobre o que vamos conversar?
      </button>
      <button type="button" onClick={publish} className="home-composer-publish">
        Publicar
      </button>
    </div>
  );
}

export function HomeTrendingPanel() {
  const [clouds, setClouds] = useState<TrendingCloud[]>([]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/trending?scope=world", {
          cache: "no-store",
        });
        const data = (await response.json()) as {
          ok?: boolean;
          clouds?: TrendingCloud[];
        };
        if (!cancelled && response.ok && data.ok) setClouds(data.clouds ?? []);
      } catch {
        /* Keep the latest successful ranking. */
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  return (
    <aside className="home-trending" aria-label="Em Alta">
      <div className="home-trending-card">
        <h2>Em Alta</h2>
        <p>Clouds mais hypadas na plataforma</p>
        {clouds.length ? (
          <ol>
            {clouds.slice(0, 8).map((cloud) => (
              <li key={cloud.id}>
                <Link href={`/cloud/${encodeURIComponent(cloud.id)}?join=1`}>
                  <span className="home-trending-rank">{cloud.rank}</span>
                  <span className="min-w-0">
                    <strong className="block break-words">{cloud.title}</strong>
                    <small className="text-white/50">
                      {cloud.hypesCount}{" "}
                      {cloud.hypesCount === 1 ? "hype" : "hypes"}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-sm text-white/45">
            Nenhuma Cloud em alta no momento.
          </p>
        )}
        <Link href="/trending" className="home-trending-more">
          Ver mais
        </Link>
      </div>
    </aside>
  );
}
