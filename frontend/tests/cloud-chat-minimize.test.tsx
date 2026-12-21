import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import CloudChat from "../app/cloud/[id]/CloudChat";
import { MiniCloudDock } from "../app/components/MiniCloudDock";

const { push, back } = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back, replace: vi.fn() }) }));
vi.mock("../app/components/session-user", () => {
  const user = { id: "viewer", username: "viewer", displayName: "Pessoa" };
  return {
  useSessionUser: () => ({ user, status: "authenticated" }),
  getSessionUserDisplayName: () => "Pessoa",
  UserAvatar: () => null,
}; });
vi.mock("socket.io-client", () => ({ io: () => ({ on: vi.fn(), emit: vi.fn(), removeAllListeners: vi.fn(), disconnect: vi.fn() }) }));

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn();
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key), clear: () => values.clear() } });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  push.mockClear(); back.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/messages?")) return { ok: true, json: async () => ({ messages: [], pinnedMessage: null }) };
    if (url.endsWith("/reports")) return { ok: true, json: async () => ({ reports: [] }) };
    if (url === "/api/users/following?compact=1") return { ok: true, json: async () => ({ users: [] }) };
    return { ok: true, json: async () => ({ cloud: { id: "cloud-1", title: "Conversa", duration: "30min", createdAt: new Date().toISOString(), status: "active", authorId: "viewer", author: { id: "viewer", name: "Pessoa", username: "viewer", avatarUrl: null }, membersCount: 1, members: [], visibility: "public" } }) };
  }));
});

it("opens the MiniCloud when the mobile back arrow returns to the feed", async () => {
  localStorage.setItem("clouds:mini-cloud-popout", "cloud-1");
  render(<><MiniCloudDock /><CloudChat cloudId="cloud-1" /></>);
  fireEvent.click(await screen.findByRole("button", { name: "Minimizar Cloud" }));
  expect(push).toHaveBeenCalledWith("/");
  expect(back).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem("clouds:minimized-cloud") ?? "null")).toMatchObject({ id: "cloud-1", title: "Conversa", ownerUserId: "viewer", isAuthor: true, duration: "30min" });
  expect(localStorage.getItem("clouds:mini-cloud-popout")).toBeNull();
  await waitFor(() => expect(screen.getByRole("button", { name: "Expandir Cloud" })).toBeVisible());
});

it("shows the shared login modal instead of a red error at the sixth visitor Cloud", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/clouds/cloud-6") return new Response(JSON.stringify({ code: "GUEST_CLOUD_LIMIT_REACHED", message: "O modo visitante permite acompanhar até cinco Clouds." }), { status: 401, headers: { "Content-Type": "application/json" } });
    if (url.includes("/messages?")) return new Response(JSON.stringify({ messages: [], pinnedMessage: null }), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ users: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  render(<CloudChat cloudId="cloud-6" />);
  expect(await screen.findByRole("heading", { name: "Limite de visualização atingido" })).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/login?returnTo=%2Fcloud%2Fcloud-6");
  fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
  expect(screen.queryByRole("heading", { name: "Limite de visualização atingido" })).not.toBeInTheDocument();
});

it("leaves from CloudChat, clears the Mini Cloud and returns to the feed", async () => {
  localStorage.setItem("clouds:minimized-cloud", JSON.stringify({ id: "cloud-1" }));
  const changed = vi.fn();
  window.addEventListener("clouds:membership-changed", changed);
  const original = vi.mocked(fetch).getMockImplementation()!;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => String(input).endsWith("/exit") ? { ok: true } : original(input, init));
  vi.stubGlobal("fetch", fetchMock);
  render(<CloudChat cloudId="cloud-1" />);
  fireEvent.click(await screen.findByRole("button", { name: "Mais opções" }));
  fireEvent.click(screen.getByRole("button", { name: "Sair da Cloud" }));
  fireEvent.click(screen.getByRole("dialog", { name: "Sair da Cloud?" }).querySelector("button:last-child")!);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  expect(localStorage.getItem("clouds:minimized-cloud")).toBeNull();
  expect(changed).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledWith("/api/clouds/cloud-1/exit", expect.objectContaining({ method: "POST" }));
  window.removeEventListener("clouds:membership-changed", changed);
});

it("continues to minimize on desktop before returning through browser history", async () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.spyOn(window.history, "length", "get").mockReturnValue(2);
  render(<><MiniCloudDock /><CloudChat cloudId="cloud-1" /></>);
  fireEvent.click(await screen.findByRole("button", { name: "Minimizar Cloud" }));
  expect(back).toHaveBeenCalledOnce();
  expect(JSON.parse(localStorage.getItem("clouds:minimized-cloud") ?? "null")).toMatchObject({ id: "cloud-1", ownerUserId: "viewer" });
  expect(await screen.findByRole("button", { name: "Expandir Cloud" })).toBeVisible();
  vi.restoreAllMocks();
});

it.each([true, false])("keeps Recloud in the Talk menu and forwarding in the header (mobile: %s)", async (mobile) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: mobile, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/recloud")) return { ok: true, json: async () => init?.method ? { ok: true } : { canRecloud: true, reclouded: false } };
    if (url.includes("/messages?")) return { ok: true, json: async () => ({ messages: [], pinnedMessage: null }) };
    if (url.endsWith("/reports")) return { ok: true, json: async () => ({ reports: [] }) };
    if (url === "/api/users/following?compact=1") return { ok: true, json: async () => ({ users: [] }) };
    return { ok: true, json: async () => ({ cloud: { id: "cloud-1", title: "Conversa", description: "Descrição", duration: "30min", createdAt: new Date().toISOString(), status: "active", authorId: "author", author: { id: "author", name: "Autora", username: "autora", avatarUrl: null }, membersCount: 2, members: [{ id: "member-1", userId: "viewer", role: "member", user: { id: "viewer", profile: { displayName: "Pessoa", username: "viewer", avatarUrl: null } } }], visibility: "public" } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<CloudChat cloudId="cloud-1" />);
  await screen.findByRole("heading", { name: "Conversa" });
  expect(await screen.findByRole("button", { name: "Encaminhar" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Republicar Cloud" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
  expect(screen.getAllByRole("button", { name: "Encaminhar" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Salvar Cloud" }));
  const saved = screen.getByRole("button", { name: "Remover Cloud dos salvos" });
  expect(saved).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(saved);
  expect(screen.getByRole("button", { name: /Ver descrição/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Denunciar Cloud/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sair da Cloud" }).querySelector("svg")).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Republicar Cloud" }));
  expect(await screen.findByRole("button", { name: "Desfazer Recloud" })).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/clouds/cloud-1/recloud", { method: "POST" });
});

it.each([true, false])("permite ao host remover comentário no Talk (mobile: %s)", async (mobile) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: mobile, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const original = vi.mocked(fetch).getMockImplementation()!;
  const now = new Date().toISOString();
  const message = { id: "m1", cloudId: "cloud-1", senderId: "other", type: "text", content: "Comentário da Ana", mentions: [], mediaUrl: null, isSticker: false, isPinned: false, clientMessageId: null, replyToMessageId: null, createdAt: now, updatedAt: now, deletedAt: null, sender: { id: "other", username: "ana", displayName: "Ana", avatarUrl: null }, replyTo: null, reactions: [] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") return { ok: true, json: async () => ({ ok: true, moderationNotice: "A mensagem de Ana foi removida pelo/a host da Cloud." }) };
    if (String(input).includes("/messages?")) return { ok: true, json: async () => ({ messages: [message], pinnedMessage: null }) };
    return original(input, init);
  }));
  render(<CloudChat cloudId="cloud-1" />);
  await screen.findByRole("button", { name: "Gerenciar membros" });
  fireEvent.contextMenu(await screen.findByText("Comentário da Ana"));
  fireEvent.click(await screen.findByRole("button", { name: "Remover mensagem" }));
  expect(await screen.findByText("A mensagem de Ana foi removida pelo/a host da Cloud.")).toBeVisible();
  expect(screen.queryByText("Comentário da Ana")).not.toBeInTheDocument();
});

it("traduz uma mensagem em inglês para português pelo menu do Cloudchat", async () => {
  const original = vi.mocked(fetch).getMockImplementation()!;
  const now = new Date().toISOString();
  const message = { id: "m1", cloudId: "cloud-1", senderId: "other", type: "text", content: "What a great Spark!", mentions: [], mediaUrl: null, isSticker: false, isPinned: false, createdAt: now, updatedAt: now, sender: { id: "other", username: "ana", displayName: "Ana", avatarUrl: null }, reactions: [] };
  const translate = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json([[["Que Spark incrível!", message.content]]]));
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://translate.googleapis.com/")) return translate();
    if (url.includes("/messages?")) return Response.json({ messages: [message], pinnedMessage: null });
    return original(input, init);
  });
  vi.stubGlobal("fetch", request);
  render(<CloudChat cloudId="cloud-1" />);
  fireEvent.contextMenu(await screen.findByText(message.content));
  fireEvent.click(await screen.findByRole("button", { name: "Traduzir" }));
  expect(await screen.findByText("Tradução indisponível agora. Tente novamente.")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Traduzir" }));
  expect(await screen.findByText("Que Spark incrível!")).toBeVisible();
  const providerCall = request.mock.calls.find(([url]) => String(url).startsWith("https://translate.googleapis.com/"));
  expect(new URL(String(providerCall?.[0])).searchParams.get("q")).toBe(message.content);
});

it("mostra Editada em uma mensagem de Cloud agrupada e não confunde fixação com edição", async () => {
  const original = vi.mocked(fetch).getMockImplementation()!;
  const now = new Date().toISOString();
  const base = { cloudId: "cloud-1", senderId: "other", type: "text", mentions: [], mediaUrl: null, isSticker: false, isPinned: false, clientMessageId: null, replyToMessageId: null, createdAt: now, updatedAt: now, deletedAt: null, sender: { id: "other", username: "ana", displayName: "Ana", avatarUrl: null }, replyTo: null, reactions: [] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => String(input).includes("/messages?")
    ? { ok: true, json: async () => ({ messages: [{ ...base, id: "m1", content: "Texto editado", editedAt: now }, { ...base, id: "m2", content: "Texto seguinte", editedAt: null, isPinned: true, updatedAt: new Date(Date.now() + 1000).toISOString() }], pinnedMessage: null }) }
    : original(input, init)));
  render(<CloudChat cloudId="cloud-1" />);
  await screen.findByText("Texto editado");
  expect(screen.getAllByText("Editada")).toHaveLength(1);
  expect(screen.getByText("Editada")).toBeVisible();
});

it("allows the host to close and reopen admission from member management", async () => {
  const originalFetch = vi.mocked(fetch);
  originalFetch.mockImplementation(async (input, init) => {
    if (String(input).endsWith('/admission')) return { ok: true, json: async () => ({ acceptingMembers: JSON.parse(String(init?.body)).acceptingMembers }) } as Response;
    return original(input, init);
  });
  function original(input: RequestInfo | URL, init?: RequestInit) {
    const url = String(input);
    if (url.includes('/messages?')) return Promise.resolve({ ok: true, json: async () => ({ messages: [], pinnedMessage: null }) } as Response);
    if (url.endsWith('/reports')) return Promise.resolve({ ok: true, json: async () => ({ reports: [] }) } as Response);
    if (url === '/api/users/following?compact=1') return Promise.resolve({ ok: true, json: async () => ({ users: [] }) } as Response);
    return Promise.resolve({ ok: true, json: async () => ({ cloud: { id: 'cloud-1', title: 'Conversa', duration: '30min', createdAt: new Date().toISOString(), status: 'active', authorId: 'viewer', author: { id: 'viewer', name: 'Pessoa', username: 'viewer', avatarUrl: null }, membersCount: 1, members: [], visibility: 'public', acceptingMembers: true } }) } as Response);
  }
  render(<CloudChat cloudId="cloud-1" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Gerenciar membros' }));
  const toggle = await screen.findByRole('switch', { name: 'Permitir novos participantes' });
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
  expect(screen.getByText(/Novas pessoas não podem entrar/)).toBeInTheDocument();
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
});
