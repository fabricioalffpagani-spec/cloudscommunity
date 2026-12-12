import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SequencesPage from "../app/sparks/sequencias/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../app/components/MobileAppChrome", () => ({ MobileAppNav: () => null }));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: "viewer", isGuest: false } }),
  UserAvatar: ({ user }: { user: { displayName: string } }) => <span>{user.displayName}</span>,
}));

afterEach(() => vi.unstubAllGlobals());

it("mostra avatares, identifica recomendações e esconde sequências encerradas", async () => {
  const item = { hostName: "Ana", hostUsername: "ana", expiresAt: "2099-12-12T21:00:00Z" };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { ...item, id: "personal", title: "Amigos", recommended: false },
    { ...item, id: "recommended", title: "Cinema", recommended: true },
    { ...item, id: "expired", title: "Encerrada", expiresAt: "2000-12-12T21:00:00Z" },
  ])));
  expect(await screenAfterRender()).toHaveAttribute("href", "/sparks/sequencias?id=recommended");
  expect(screen.getByRole("link", { name: "Amigos" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Encerrada" })).not.toBeInTheDocument();
  expect(screen.getAllByText("@ana")).toHaveLength(2);
});

function screenAfterRender() {
  render(<SequencesPage />);
  return screen.findByRole("link", { name: "Cinema, recomendada" });
}
