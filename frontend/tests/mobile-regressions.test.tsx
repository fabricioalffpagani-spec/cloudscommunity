import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessagesNavLink } from "../app/components/MessagesNavLink";
import { MobileAppNav, useMobileFeedTabSwipe } from "../app/components/MobileAppChrome";
import { PwaInstallPrompt } from "../app/components/PwaInstallPrompt";
import { installComposerPanLock } from "../app/lib/composer-pan-lock";

const navigation = vi.hoisted(() => ({ pathname: "/", push: vi.fn(), prefetch: vi.fn() }));
const session = vi.hoisted(() => ({ authenticated: true }));
const originalUserAgent = window.navigator.userAgent;
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, prefetch: navigation.prefetch }),
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => session.authenticated ? ({ status: "authenticated", user: { id: "u", username: "tester", createdAt: "2026-10-14T00:00:00.000Z" } }) : ({ status: "unauthenticated", user: null }),
  SessionUserAvatar: () => null,
}));

function SwipeProbe() {
  return <div data-testid="swipe" {...useMobileFeedTabSwipe()} />;
}

beforeEach(() => {
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Linux; Android 14)" });
  window.localStorage.removeItem("clouds:pwa-install-recorded");
  window.__cloudsInstallPrompt = null;
  window.localStorage.removeItem("clouds:pwa-install-reminder:u");
  window.localStorage.removeItem("clouds:pwa-install-manual-complete:u");
  window.localStorage.removeItem("clouds:pwa-install-signup-reminder:tester");
  window.localStorage.removeItem("clouds:pwa-install-signup-start:tester");
  window.localStorage.removeItem("clouds:pwa-install-signup-complete:tester");
});

afterEach(() => {
  navigation.pathname = "/";
  session.authenticated = true;
  navigation.push.mockClear();
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: originalUserAgent });
  if (originalLocalStorageDescriptor) Object.defineProperty(window, "localStorage", originalLocalStorageDescriptor);
  else delete (window as { localStorage?: Storage }).localStorage;
  vi.useRealTimers();
});

describe("mobile regressions", () => {
  it("blocks dragging the composer while preserving picker scrolling", () => {
    const footer = document.createElement("div");
    const input = document.createElement("textarea");
    const picker = document.createElement("div");
    picker.dataset.emojiPicker = "true";
    footer.append(input, picker);
    const cleanup = installComposerPanLock(footer);

    const composerDrag = new Event("touchmove", { bubbles: true, cancelable: true });
    input.dispatchEvent(composerDrag);
    expect(composerDrag.defaultPrevented).toBe(true);

    const pickerScroll = new Event("touchmove", { bubbles: true, cancelable: true });
    picker.dispatchEvent(pickerScroll);
    expect(pickerScroll.defaultPrevented).toBe(false);

    cleanup();
    const afterUnmount = new Event("touchmove", { bubbles: true, cancelable: true });
    input.dispatchEvent(afterUnmount);
    expect(afterUnmount.defaultPrevented).toBe(false);
  });

  it("shows unread conversations on the mobile Messages icon", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ conversations: [{ id: "a", unreadCount: 2 }] }) }));
    render(<MobileAppNav force />);
    expect(await screen.findByRole("link", { name: /Mensagens, 1 contato/ })).toHaveTextContent("1");
  });

  it("renders bottom navigation labels in order with purple highlight on Publicar", () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ conversations: [], unreadCount: 0 }) }));
    render(<MobileAppNav force active="home" />);
    const nav = screen.getByRole("navigation", { name: "Navegação móvel" });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Início",
      "Mensagens",
      "Publicar",
      "Sparks",
      "Perfil",
    ]);
    expect(links[2]).toHaveAttribute("href", "/?create=1");
    expect(links[2]).toHaveClass("bg-[#9333EA]");
    expect(links[3]).toHaveAttribute("href", "/sparks");
  });

  it("refreshes the Messages badge when a message arrives", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ conversations: [] }) })
      .mockResolvedValue({ ok: true, json: async () => ({ conversations: [{ id: "a", unreadCount: 1 }] }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<MessagesNavLink />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    act(() => window.dispatchEvent(new Event("direct-message-received")));
    expect(await screen.findByRole("link", { name: /1 contato/ })).toBeVisible();
  });

  it("shows the install reminder two minutes and thirty seconds after registration", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:02:29.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    render(<PwaInstallPrompt />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("dialog")).toHaveTextContent("Adicione um atalho para o Clouds na tela inicial para economizar tempo!");
  });

  it("does not show the mobile install reminder on desktop", () => {
    Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" });
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:10:00.000Z"));
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
    render(<PwaInstallPrompt />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not mistake a narrow desktop window for a phone", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:10:00.000Z"));
    Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" });
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    render(<PwaInstallPrompt />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows an actionable error if the native installation prompt fails", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:00:10.000Z"));
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn().mockRejectedValue(new Error("failed")), userChoice: Promise.resolve({ outcome: "dismissed" }) });
    render(<PwaInstallPrompt />);
    act(() => { window.dispatchEvent(event); window.dispatchEvent(new CustomEvent("clouds:signup-complete", { detail: { username: "tester" } })); });
    act(() => vi.advanceTimersByTime(150_000));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Instalar agora" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível abrir a instalação");
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("does not remind an iPhone user again after they confirm adding the shortcut", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:06:00.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    const stored = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) },
    });
    Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
    const first = render(<PwaInstallPrompt />);

    fireEvent.click(screen.getByRole("button", { name: "Instalar agora" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Adicione o Clouds à Tela de Início");
    fireEvent.click(screen.getByRole("button", { name: "Já adicionei o atalho" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    first.unmount();
    render(<PwaInstallPrompt />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the installation popup two minutes and thirty seconds after signup and invokes the native prompt", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:00:10.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "accepted" }) });
    render(<PwaInstallPrompt />);
    act(() => { window.dispatchEvent(event); window.dispatchEvent(new CustomEvent("clouds:signup-complete", { detail: { username: "tester" } })); });
    act(() => vi.advanceTimersByTime(150_000));
    expect(screen.getByRole("dialog")).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Instalar agora" })); });
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("remembers an iPhone installation confirmed during signup after the user signs in", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:03:00.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    Object.defineProperty(window.navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
    session.authenticated = false;
    const view = render(<PwaInstallPrompt />);
    act(() => window.dispatchEvent(new CustomEvent("clouds:signup-complete", { detail: { username: "tester" } })));
    act(() => vi.advanceTimersByTime(150_000));
    fireEvent.click(screen.getByRole("button", { name: "Instalar agora" }));
    fireEvent.click(screen.getByRole("button", { name: "Já adicionei o atalho" }));
    session.authenticated = true;
    view.rerender(<PwaInstallPrompt />);
    act(() => vi.advanceTimersByTime(25 * 60 * 60_000));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits a day after the signup popup is dismissed before reminding the same user", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:03:00.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    session.authenticated = false;
    const view = render(<PwaInstallPrompt />);
    act(() => window.dispatchEvent(new CustomEvent("clouds:signup-complete", { detail: { username: "tester" } })));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(150_000));
    fireEvent.click(screen.getByRole("button", { name: "Não" }));
    session.authenticated = true;
    view.rerender(<PwaInstallPrompt />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(24 * 60 * 60_000));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("waits until a hidden mobile page becomes visible before showing the reminder", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:02:29.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    render(<PwaInstallPrompt />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("dialog")).toBeNull();
    visibility.mockReturnValue("visible");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("dialog")).toBeVisible();
    visibility.mockRestore();
  });

  it("does not immediately reopen when browser storage is unavailable", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:02:30.000Z"));
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width") })));
    Object.defineProperty(window, "localStorage", { configurable: true, get: () => { throw new Error("storage denied"); } });
    render(<PwaInstallPrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Não" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(24 * 60 * 60_000));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("swipes left from Talk to Trending and then Read", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
    const { getByTestId, rerender } = render(<SwipeProbe />);
    const swipe = getByTestId("swipe");
    fireEvent.touchStart(swipe, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(swipe, { changedTouches: [{ clientX: 80, clientY: 104 }] });
    expect(navigation.push).toHaveBeenCalledWith("/trending");
    navigation.pathname = "/trending";
    rerender(<SwipeProbe />);
    // The navigation lock expires after its transition.
    act(() => vi.advanceTimersByTime(400));
    fireEvent.touchStart(swipe, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(swipe, { changedTouches: [{ clientX: 80, clientY: 104 }] });
    expect(navigation.push).toHaveBeenCalledWith("/read");
  });

});
