import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CloudSaveButton } from "../app/components/CloudSaveButton";
import SavedPage from "../app/saved/page";

const state = vi.hoisted(() => ({ tab: "", viewerId: "viewer" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.tab) }));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: state.viewerId }, status: "authenticated" }),
}));
vi.mock("../app/components/MobileAppChrome", () => ({ MobileAppNav: () => null }));

afterEach(() => { localStorage.clear(); state.tab = ""; state.viewerId = "viewer"; });

it("exibe Sparks já salvos no feed e os de sequências ainda ativas", async () => {
  localStorage.setItem("clouds:saved-sparks:viewer", JSON.stringify(["spark-1"]));
  localStorage.setItem("clouds:saved-sequence-sparks:viewer", JSON.stringify([
    { sequenceId: "seq", sparkId: "spark-2", title: "Spark de uma sequência", expiresAt: "2099-01-01" },
    { sequenceId: "expired", sparkId: "spark-3", title: "Spark expirado", expiresAt: "2000-01-01" },
  ]));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ spark: { caption: "Vídeo salvo", author: { username: "ana" } } })));
  render(<SavedPage />);
  expect(await screen.findByRole("link", { name: /Vídeo salvo/ })).toHaveAttribute("href", "/sparks?spark=spark-1");
  expect(screen.getByRole("link", { name: "Spark de uma sequência" })).toHaveAttribute("href", "/sparks/sequencias?id=seq&spark=spark-2");
  expect(screen.queryByText("Spark expirado")).not.toBeInTheDocument();
});

it("salva um Cloudchat por conta, abre o histórico e permite removê-lo", async () => {
  const entry = render(<CloudSaveButton cloudId="cloud-1" viewerId="viewer" compact />);
  fireEvent.click(screen.getByRole("button", { name: "Salvar Cloud" }));
  expect(screen.getByRole("button", { name: "Remover Cloud dos salvos" })).toHaveAttribute("aria-pressed", "true");
  entry.unmount();
  localStorage.setItem("clouds:saved-clouds:other-user", JSON.stringify(["private-id"]));
  const fetchMock = vi.fn(async () => Response.json({ cloud: { title: "Cloud encerrada", status: "ended" } }));
  vi.stubGlobal("fetch", fetchMock);
  state.tab = "tab=clouds";
  render(<SavedPage />);
  expect(await screen.findByRole("link", { name: /Cloud encerrada/ })).toHaveAttribute("href", "/cloud/cloud-1/conversation?from=saved");
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/clouds/cloud-1", expect.any(Object));
  fireEvent.click(screen.getByRole("button", { name: "Remover Cloud encerrada dos salvos" }));
  expect(screen.getByText("Nenhum Cloudchat salvo.")).toBeInTheDocument();
  expect(localStorage.getItem("clouds:saved-clouds:viewer")).toBe("[]");
});

it("omite dados e links de Cloudchats aos quais o usuário perdeu acesso", async () => {
  state.tab = "tab=clouds";
  localStorage.setItem("clouds:saved-clouds:viewer", JSON.stringify(["private-id"]));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ title: "Privado" }, { status: 403 })));
  render(<SavedPage />);
  expect(await screen.findByText("Cloudchat indisponível")).toBeInTheDocument();
  expect(screen.queryByText("Privado")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /indisponível/ })).not.toBeInTheDocument();
});
