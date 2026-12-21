import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DesktopCoreNavigation,
  DesktopFeedHeader,
} from "../app/components/HomeSidePanels";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({
    user: {
      id: "1",
      username: "vicente",
      displayName: "Vicente",
      isGuest: false,
    },
  }),
  SessionUserAvatar: () => <span data-testid="session-avatar" />,
  UserAvatar: () => <span data-testid="recommended-avatar" />,
  getSessionUserDisplayName: () => "Vicente",
  getSessionUserHandle: () => "@vicente",
}));
vi.mock("../app/components/MessagesNavLink", () => ({
  MessagesNavLink: ({
    iconOnly,
    text = "Mensagens",
  }: {
    iconOnly?: boolean;
    text?: string;
  }) => (
    <a href="/messages" aria-label={text}>
      {!iconOnly && <span>{text}</span>}
    </a>
  ),
}));
vi.mock("../app/components/NotificationsPanel", () => ({
  NotificationsBell: ({ label }: { label?: string }) => (
    <button aria-label="Notificações">{label}</button>
  ),
}));

beforeEach(() => {
  window.localStorage.clear();
});

describe("shared desktop feed shell", () => {
  it("keeps recommendations and trending mounted between Ao Vivo and Ler", async () => {
    route.pathname = "/";
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("/api/users/meet")
          ? {
              ok: true,
              popularRecent: [
                {
                  id: "2",
                  username: "bia",
                  displayName: "Bia",
                  avatarUrl: null,
                  profileUrl: "/users/bia",
                },
              ],
            }
          : {
              ok: true,
              clouds: [
                {
                  id: "cloud-1",
                  title: "Assunto real da consulta",
                  rank: 1,
                  hypesCount: 3,
                },
              ],
            },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const view = render(
      <DesktopCoreNavigation>
        <p>Ao Vivo</p>
      </DesktopCoreNavigation>,
    );
    expect(await screen.findByText("Bia")).toBeInTheDocument();
    expect(
      await screen.findByText("Assunto real da consulta"),
    ).toBeInTheDocument();
    expect(screen.getByText("@vicente")).toBeInTheDocument();
    expect(screen.queryByText("@@vicente")).not.toBeInTheDocument();
    const sidebar = view.container.querySelector(".home-sidebar");
    const trending = view.container.querySelector(".home-trending");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    route.pathname = "/read";
    view.rerender(
      <DesktopCoreNavigation>
        <p>Ler</p>
      </DesktopCoreNavigation>,
    );
    expect(view.container.querySelector(".home-sidebar")).toBe(sidebar);
    expect(view.container.querySelector(".home-trending")).toBe(trending);
    expect(screen.getByText("Bia")).toBeInTheDocument();
    expect(screen.getByText("Assunto real da consulta")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    route.pathname = "/";
    view.rerender(
      <DesktopCoreNavigation>
        <p>Ao Vivo</p>
      </DesktopCoreNavigation>,
    );
    expect(view.container.querySelector(".home-sidebar")).toBe(sidebar);
    expect(view.container.querySelector(".home-trending")).toBe(trending);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses the same controls for both feed tabs", () => {
    const onScopeChange = vi.fn();
    const onSearch = vi.fn();
    const view = render(
      <DesktopFeedHeader
        active="live"
        scope="for-you"
        onScopeChange={onScopeChange}
        onSearch={onSearch}
      />,
    );
    expect(
      screen.getByRole("link", { name: "Converse ao vivo" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("tab", { name: "For You" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    view.rerender(
      <DesktopFeedHeader
        active="read"
        scope="for-you"
        onScopeChange={onScopeChange}
        onSearch={onSearch}
      />,
    );
    expect(
      screen.getByRole("link", { name: "Leia conversas" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("button", { name: "Buscar Clouds, pessoas ou temas" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "For You" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("toggles sidebar between expanded and icon-only collapsed states and persists preference", async () => {
    route.pathname = "/";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ ok: true, popularRecent: [], clouds: [] }),
      })),
    );

    const view = render(
      <DesktopCoreNavigation>
        <p>Home</p>
      </DesktopCoreNavigation>,
    );

    const frame = view.container.querySelector(".desktop-feed-frame");
    expect(frame).toHaveAttribute("data-sidebar-collapsed", "false");
    expect(screen.getByText("Mensagens")).toBeInTheDocument();

    const collapseBtn = screen.getByRole("button", {
      name: "Recolher menu lateral",
    });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(collapseBtn);

    expect(frame).toHaveAttribute("data-sidebar-collapsed", "true");
    expect(window.localStorage.getItem("clouds:sidebar-collapsed")).toBe("1");
    expect(screen.queryByText("Mensagens")).not.toBeInTheDocument();

    const expandBtn = screen.getByRole("button", {
      name: "Expandir menu lateral",
    });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(expandBtn);

    expect(frame).toHaveAttribute("data-sidebar-collapsed", "false");
    expect(window.localStorage.getItem("clouds:sidebar-collapsed")).toBe("0");
    expect(screen.getByText("Mensagens")).toBeInTheDocument();
  });

  it("replaces Em Alta with Sparks in the sidebar, uses the original publish icon, and falls back to meet lists for Conheça", async () => {
    route.pathname = "/";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          url.includes("/api/users/meet")
            ? {
                ok: true,
                popularRecent: [],
                popularAllTime: [
                  {
                    id: "u1",
                    username: "ana",
                    displayName: "Ana Paula",
                    avatarUrl: null,
                    profileUrl: "/users/ana",
                  },
                ],
                nearby: [
                  {
                    id: "u1",
                    username: "ana",
                    displayName: "Ana Paula",
                    avatarUrl: null,
                    profileUrl: "/users/ana",
                  },
                  {
                    id: "u2",
                    username: "lucas",
                    displayName: "Lucas Silva",
                    avatarUrl: null,
                    profileUrl: "/users/lucas",
                  },
                ],
                newUsers: [
                  {
                    id: "u3",
                    username: "marina",
                    displayName: "Marina Costa",
                    avatarUrl: null,
                    profileUrl: "/users/marina",
                  },
                ],
              }
            : { ok: true, clouds: [] },
      })),
    );

    const view = render(
      <DesktopCoreNavigation>
        <p>Home</p>
      </DesktopCoreNavigation>,
    );

    const sidebar = view.container.querySelector(".home-sidebar")!;
    expect(
      screen.getByRole("link", { name: "Sparks" }),
    ).toHaveAttribute("href", "/sparks");
    expect(screen.getByRole("link", { name: "Sequências" })).toHaveAttribute("href", "/sparks/sequencias");
    expect(screen.getByRole("link", { name: "Sticks" })).toHaveAttribute("href", "/sticks");
    expect(screen.queryByRole("link", { name: "Em Alta" })).toBeNull();
    expect(
      view.container.querySelector(".home-trending-more"),
    ).toHaveAttribute("href", "/trending");

    const publishIcon = sidebar.querySelector<HTMLImageElement>(
      ".home-sidebar-publish img",
    );
    expect(publishIcon).toBeTruthy();
    expect(publishIcon?.getAttribute("src")).toBe("/cloud-plus-compact.png");

    expect(await screen.findByText("Ana Paula")).toBeInTheDocument();
    expect(screen.getByText("Lucas Silva")).toBeInTheDocument();
    expect(screen.getByText("Marina Costa")).toBeInTheDocument();
    expect(screen.getAllByText("Ana Paula")).toHaveLength(1);
  });

  it.each([
    "/meet",
    "/sparks",
    "/sparks/sequencias",
    "/sticks",
    "/trending",
    "/trending/tech",
    "/messages",
    "/profile",
    "/settings",
    "/users/bia",
    "/cloud/123",
    "/cloud/123/conversation",
  ])(
    "renders collapsible sidebar without trending panel on %s",
    async (pathname) => {
      route.pathname = pathname;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          ok: true,
          json: async () => ({ ok: true, popularRecent: [], clouds: [] }),
        })),
      );

      const view = render(
        <DesktopCoreNavigation>
          <p>Page {pathname}</p>
        </DesktopCoreNavigation>,
      );

      expect(view.container.querySelector(".desktop-core-frame")).toBeTruthy();
      expect(view.container.querySelector(".home-sidebar")).toBeTruthy();
      expect(view.container.querySelector(".home-trending")).toBeNull();
      if (pathname === "/sticks" || pathname === "/sparks/sequencias") {
        const current = pathname === "/sticks" ? "Sticks" : "Sequências";
        expect(screen.getByRole("link", { name: current })).toHaveAttribute("aria-current", "page");
        expect(screen.getByRole("link", { name: "Sparks" })).not.toHaveAttribute("aria-current");
      }
      expect(
        screen.getByRole("button", { name: "Recolher menu lateral" }),
      ).toBeInTheDocument();
    },
  );

  it.each(["/login", "/signup", "/onboarding", "/mini-cloud", "/invite/abc"])(
    "omits sidebar and trending panel on standalone route %s",
    (pathname) => {
      route.pathname = pathname;
      const view = render(
        <DesktopCoreNavigation>
          <p>Standalone {pathname}</p>
        </DesktopCoreNavigation>,
      );

      expect(view.container.querySelector(".home-sidebar")).toBeNull();
      expect(view.container.querySelector(".home-trending")).toBeNull();
      expect(screen.getByText(`Standalone ${pathname}`)).toBeInTheDocument();
    },
  );
});
