import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import WatchTogetherPage from "../app/sparks/juntos/page";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../app/components/MobileAppChrome", () => ({ MobileAppNav: () => null }));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: "member", isGuest: false } }), UserAvatar: () => null,
}));
const dialogMethods = {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
};
const stubbedMethods: string[] = [];
beforeAll(() => {
  for (const [name, method] of Object.entries(dialogMethods)) {
    if (name in HTMLDialogElement.prototype) continue;
    Object.defineProperty(HTMLDialogElement.prototype, name, { configurable: true, value: method });
    stubbedMethods.push(name);
  }
});
afterAll(() => {
  for (const name of stubbedMethods) Reflect.deleteProperty(HTMLDialogElement.prototype, name);
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each([["colaborador", "collaborator"], ["espectador", "spectator"]])(
  "mostra o perfil e a descrição do cartão e confirma a entrada como %s", async (label, role) => {
    const room = { id: "room", hostId: "host", title: "Cinema", hostName: "Ana", description: "Curtas de domingo",
      opensAt: "2099-01-01T00:00:00Z", memberCount: 1, perMember: 3 };
    const api = vi.fn(async (url: string) => Response.json(url.endsWith("/join") ? { ok: true } : [room]));
    vi.stubGlobal("fetch", api);
    render(<WatchTogetherPage />);
    const card = await screen.findByRole("article");
    expect(within(card).getByRole("link", { name: "Perfil de Ana" })).toHaveAttribute("href", "/users/host");
    expect(within(card).getByText("Curtas de domingo")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Participar" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: new RegExp("Participar como " + label) }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(
      "/sparks/juntos?room=room" + (role === "collaborator" ? "&prepare=1" : ""),
    ));
    expect(api).toHaveBeenCalledWith("/api/spark-rooms/room/join", expect.objectContaining({ method: "POST", body: JSON.stringify({ role }) }));
  },
);
