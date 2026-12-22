import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileNavigationTutorial } from "../app/components/MobileNavigationTutorial";

const state = vi.hoisted(() => ({ pathname: "/", onboarding: false }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname, useSearchParams: () => new URLSearchParams("welcome=1") }));
vi.mock("../app/components/session-user", () => ({ useSessionUser: () => ({ user: { id: "new-user", interestsOnboardingRequired: state.onboarding } }) }));

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
});
afterEach(() => { state.pathname = "/"; state.onboarding = false; vi.unstubAllGlobals(); });

describe("mobile welcome tutorial", () => {
  it("shows the Ao Vivo instructions on the live page and does not repeat after dismissal", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const first = render(<MobileNavigationTutorial />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Conheça a aba Ao Vivo");
    expect(screen.getByRole("dialog")).toHaveTextContent("Para abrir o chat ao vivo, toque duas vezes rapidamente no título da conversa.");
    expect(screen.getByRole("dialog")).toHaveTextContent("Boas-vindas ao Clouds!");
    expect(screen.queryByRole("button", { name: "Próximo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    first.unmount();
    render(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([true, false])("opens Ler without a first-visit dialog (mobile: %s)", (mobile) => {
    vi.stubGlobal("matchMedia", () => ({ matches: mobile }));
    state.pathname = "/read";
    const view = render(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
    state.pathname = "/";
    view.rerender(<MobileNavigationTutorial />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Conheça a aba Ao Vivo");
    state.pathname = "/read";
    view.rerender(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("waits for onboarding and a supported page", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    state.onboarding = true;
    const view = render(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
    state.onboarding = false;
    state.pathname = "/cloud/1";
    view.rerender(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the desktop Ao Vivo instructions only once", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const view = render(<MobileNavigationTutorial />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Conheça a aba Ao Vivo");
    expect(screen.getByRole("dialog")).toHaveTextContent("Para abrir o chat ao vivo, clique duas vezes no título da conversa.");
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    view.unmount();
    render(<MobileNavigationTutorial />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
