import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Page from "../app/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams("mobilePreview=1"),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: "local-viewer", isGuest: false, location: "Chapecó" } }),
  UserAvatar: () => <span data-testid="creator-avatar" />,
  SessionUserAvatar: () => null,
}));
vi.mock("../app/components/MobileAppChrome", () => ({
  MobileAppNav: () => null, useMobileFeedTabSwipe: () => ({}),
}));
vi.mock("../app/components/NotificationsPanel", () => ({ NotificationsBell: () => null }));
vi.mock("../app/components/InviteCloudsButton", () => ({ InviteCloudsButton: () => null }));

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

it("exibe Cloudchats com miniatura ou avatar e filtra por localização e popularidade", async () => {
  const base = {
    createdAt: new Date().toISOString(), startedAt: new Date().toISOString(),
    duration: "12h", editCount: 0, membersCount: 1, visibility: "public",
    participantProfiles: [], status: "active",
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url === "/api/clouds" ? {
    ok: true, clouds: [
      { ...base, id: "local", title: "Café em Chapecó", authorId: "ana", hypesCount: 1,
        author: { id: "ana", name: "Ana", username: "ana", location: "Chapecó" } },
      { ...base, id: "popular", title: "Cinema", authorId: "beto", hypesCount: 32,
        author: { id: "beto", name: "Beto", username: "beto", location: "Recife" },
        media: { id: "m", kind: "IMAGE", url: "/cinema.jpg", mimeType: "image/jpeg", sizeBytes: 100 } },
    ],
  } : { ok: true })));
  render(<Page />);
  expect((await screen.findByRole("button", { name: "Criar Cloudchat" })).querySelector("img"))
    .toHaveAttribute("src", expect.stringContaining("cloud-plus-compact.png"));
  const local = await screen.findByRole("button", { name: /Café em Chapecó @ana/ });
  expect(within(local).getByTestId("creator-avatar")).toBeInTheDocument();
  const popular = screen.getByRole("button", { name: /Cinema @beto/ });
  expect(popular.querySelector("img")).toHaveAttribute("src", "/cinema.jpg");
  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  expect(screen.queryByText("Tópicos")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Recolher tópicos" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Para você" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByRole("button", { name: /Café em Chapecó @ana|Cinema @beto/ })[0]).toHaveTextContent("Café em Chapecó");
  fireEvent.click(screen.getByRole("button", { name: "Recentes" }));
  expect(screen.getByRole("button", { name: "Recentes" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Locais" }));
  expect(screen.queryByRole("button", { name: /Cinema @beto/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Em alta" }));
  const rows = screen.getAllByRole("button", { name: /Café em Chapecó @ana|Cinema @beto/ });
  expect(rows[0]).toHaveTextContent("Cinema");
  fireEvent.click(screen.getByRole("button", { name: "Recolher tópicos" }));
  expect(screen.getByRole("button", { name: "Tópicos" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("group", { name: "Filtrar Cloudchats" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  expect(screen.getByRole("button", { name: "Em alta" })).toHaveAttribute("aria-pressed", "true");
});
