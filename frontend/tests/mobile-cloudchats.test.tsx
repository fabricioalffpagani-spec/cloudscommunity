import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Page from "../app/page";
import ReadPage from "../app/read/page";

const navigation = vi.hoisted(() => ({ search: "mobilePreview=1", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace, prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: "local-viewer", isGuest: false, location: "Chapecó" } }),
  UserAvatar: () => <span data-testid="creator-avatar" />,
  SessionUserAvatar: () => null,
}));
vi.mock("../app/components/MobileAppChrome", async (importOriginal) => ({
  ...await importOriginal<typeof import("../app/components/MobileAppChrome")>(),
  useMobileFeedTabSwipe: () => ({}),
}));
vi.mock("../app/components/NotificationsPanel", () => ({ NotificationsBell: () => null }));
vi.mock("../app/components/InviteCloudsButton", () => ({ InviteCloudsButton: () => null }));

afterEach(() => { navigation.search = "mobilePreview=1"; navigation.replace.mockClear(); navigation.push.mockClear(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

it("exibe prévias e ações dos Cloudchats e filtra por localização e popularidade", async () => {
  const base = {
    createdAt: new Date().toISOString(), startedAt: new Date().toISOString(),
    duration: "12h", editCount: 0, membersCount: 1, visibility: "public",
    participantProfiles: [], status: "active",
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url === "/api/clouds?previews=1" ? {
    ok: true, clouds: [
      { ...base, id: "local", title: "Café em Chapecó", authorId: "ana", hypesCount: 1,
        author: { id: "ana", name: "Ana", username: "ana", location: "Chapecó" },
        participantProfiles: [{ id: "bia", name: "Bia", username: "bia", avatarUrl: null }],
        feedPreview: [{ id: "msg", text: "Cheguei para o café!", author: { id: "bia", name: "Bia", username: "bia", avatarUrl: null } }],
      },
      { ...base, id: "popular", title: "Cinema", authorId: "beto", hypesCount: 32,
        author: { id: "beto", name: "Beto", username: "beto", location: "Recife" },
        media: { id: "m", kind: "IMAGE", url: "/cinema.jpg", mimeType: "image/jpeg", sizeBytes: 100 } },
    ],
  } : { ok: true })));
  render(<Page />);
  const nav = await screen.findByRole("navigation", { name: "Navegação móvel" });
  const links = within(nav).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(["Início", "Sparks", "Sticks", "Mensagens"]);
  for (const link of links) {
    expect(link.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    expect(link.textContent).toBe(link.getAttribute("aria-label"));
  }
  expect((await screen.findByRole("button", { name: "Criar Cloudchat" })).querySelector("img"))
    .toHaveAttribute("src", expect.stringContaining("cloud-plus-compact.png"));
  await screen.findByRole("region", { name: "Lista de Cloudchats ao vivo" });
  const live = () => within(screen.getByRole("region", { name: "Lista de Cloudchats ao vivo" }));
  const local = (await live().findByRole("heading", { name: "Café em Chapecó" })).closest("article")!;
  expect(within(local).getByRole("link", { name: "Ver perfil de Ana" })).toHaveAttribute("href", "/users/ana");
  expect(within(local).getByRole("list", { name: "Mensagens recentes" })).toHaveTextContent("Cheguei para o café!");
  expect(within(local).getByRole("button", { name: "Ver participantes de Café em Chapecó. 1 pessoa" })).toBeInTheDocument();
  expect(within(local).getByRole("button", { name: "Entrar em Café em Chapecó" })).toBeInTheDocument();
  const popular = live().getByRole("heading", { name: "Cinema" }).closest("article")!;
  fireEvent.click(within(popular).getByRole("button", { name: "Mais opções da Cloud" }));
  fireEvent.click(within(popular).getByRole("button", { name: "Ver mídia" }));
  expect(screen.getByAltText("Cinema")).toHaveAttribute("src", "/cinema.jpg");
  fireEvent.click(screen.getByRole("button", { name: /Fechar/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  expect(screen.queryByText("Tópicos")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Recolher tópicos" })).toHaveAttribute("aria-expanded", "true");
  const filters = screen.getByRole("group", { name: "Filtrar Cloudchats" });
  const primary = filters.querySelector<HTMLElement>("#cloudchat-primary-filters")!;
  const secondary = filters.querySelector<HTMLElement>("#cloudchat-secondary-filters")!;
  expect(primary.previousElementSibling).toBe(screen.getByRole("button", { name: "Recolher tópicos" }));
  expect(within(primary).getAllByRole("button").map((button) => button.textContent)).toEqual(["Para você", "Recentes", "Locais"]);
  expect(within(secondary).getAllByRole("button").map((button) => button.textContent)).toEqual(["Em alta", "Encerradas"]);
  expect(screen.getByRole("button", { name: "Para você" })).toHaveAttribute("aria-pressed", "true");
  expect(live().getAllByRole("heading", { name: /Café em Chapecó|Cinema/ })[0]).toHaveTextContent("Café em Chapecó");
  fireEvent.click(screen.getByRole("button", { name: "Recentes" }));
  expect(screen.getByRole("button", { name: "Recentes" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Locais" }));
  expect(live().queryByRole("heading", { name: "Cinema" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Em alta" }));
  const rows = live().getAllByRole("heading", { name: /Café em Chapecó|Cinema/ });
  expect(rows[0]).toHaveTextContent("Cinema");
  fireEvent.click(screen.getByRole("button", { name: "Recolher tópicos" }));
  expect(screen.getByRole("button", { name: "Tópicos" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("group", { name: "Filtrar Cloudchats" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  expect(screen.getByRole("button", { name: "Em alta" })).toHaveAttribute("aria-pressed", "true");
});

const archive = {
  id: "ended-1",
  title: "Cloud arquivada",
  endedAt: "2026-11-18T12:00:00.000Z",
  media: { id: "photo", kind: "IMAGE", url: "/arquivo.jpg", mimeType: "image/jpeg", sizeBytes: 1 },
  author: { id: "maria", name: "Maria", username: "maria", avatarUrl: null },
  participantProfiles: [],
  messagesCount: 5,
};

it("carrega Encerradas do arquivo sob demanda e pagina mantendo o formato de Cloudchats", async () => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/clouds/read") return Response.json({ clouds: [archive], nextOffset: 10 });
    if (url === "/api/clouds/read?offset=10") return Response.json({
      clouds: [archive, { ...archive, id: "ended-2", title: "Outra Cloud arquivada", media: null }],
      nextOffset: null,
    });
    return Response.json({ ok: true, clouds: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<Page />);
  expect(await screen.findByText("Sem Clouds ativas agora")).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/clouds/read", expect.anything());

  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  fireEvent.click(screen.getByRole("button", { name: "Encerradas" }));
  const archived = await screen.findByRole("link", { name: /Cloud arquivada/ });
  expect(archived).toHaveTextContent("@maria");
  expect(archived).toHaveAttribute("href", "/cloud/ended-1/conversation?from=cloudchats&mobilePreview=1");
  expect(archived.querySelector("img")).toHaveAttribute("src", "/arquivo.jpg");
  expect(screen.queryByText("Sem Clouds ativas agora")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
  const second = await screen.findByRole("link", { name: /Outra Cloud arquivada/ });
  expect(within(second).getByTestId("creator-avatar")).toBeInTheDocument();
  expect(screen.getAllByText("Cloud arquivada")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Para você" }));
  expect(screen.getByText("Sem Clouds ativas agora")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Cloud arquivada/ })).not.toBeInTheDocument();
});

it("oferece lista, tópicos e arquivo no painel central do desktop", async () => {
  navigation.search = "";
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: query === "(min-width: 768px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  const active = {
    createdAt: new Date().toISOString(), startedAt: new Date().toISOString(),
    duration: "12h", editCount: 0, membersCount: 1, visibility: "public",
    participantProfiles: [], status: "active",
  };
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/clouds/read") return Response.json({ clouds: [archive], nextOffset: null });
    return Response.json({ ok: true, clouds: url === "/api/clouds" ? [
      { ...active, id: "near", title: "Café de Chapecó", authorId: "ana", hypesCount: 0,
        author: { id: "ana", name: "Ana", username: "ana", location: "Chapecó" },
        participantProfiles: [{ id: "bia", name: "Bia", username: "bia", avatarUrl: null }],
        feedPreview: [{ id: "msg", text: "Cheguei para o café!", author: { id: "bia", name: "Bia", username: "bia", avatarUrl: null } }],
      },
      { ...active, id: "popular", title: "Filmes em alta", authorId: "bia", hypesCount: 10,
        author: { id: "bia", name: "Bia", username: "bia", location: "Recife" } },
    ] : [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<Page />);
  const live = await screen.findByRole("region", { name: "Lista de Cloudchats ao vivo" });
  expect(live).toHaveClass("desktop-cloudchat-scroller");
  live.scrollTop = 48;
  fireEvent.scroll(live);
  expect(sessionStorage.getItem("clouds:feed-position:/:for-you:default:affinity")).toContain('"scrollOffset":48');
  const getList = () => within(screen.getByRole("region", { name: "Lista de Cloudchats ao vivo" }));
  expect(screen.queryByRole("group", { name: "Exibição dos Cloudchats" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: /For You|Seguindo/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Leia conversas" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Para você" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Criar Cloudchat" }));
  const composer = await screen.findByRole("dialog", { name: "Criar uma Cloud" });
  expect(within(composer).queryByRole("button", { name: /anexar/i })).not.toBeInTheDocument();
  fireEvent.click(within(composer).getByRole("button", { name: "Fechar" }));
  const first = getList().getByRole("heading", { name: "Café de Chapecó" }).closest("article")!;
  expect(first).toHaveClass("desktop-cloudchat-card");
  expect(within(first).getByText("Ao vivo")).toBeInTheDocument();
  expect(within(first).getByText("1 participante")).toBeInTheDocument();
  fireEvent.click(within(first).getByRole("button", { name: "Entrar em Café de Chapecó" }));
  expect(navigation.push).toHaveBeenCalledWith(expect.stringMatching(/^\/cloud\/near\?.*join=1$/));
  fireEvent.click(within(first).getByRole("button", { name: "Mais opções da Cloud" }));
  expect(within(first).getByRole("button", { name: "Denunciar Cloud" })).toBeInTheDocument();
  fireEvent.keyDown(within(first).getByRole("button", { name: "Denunciar Cloud" }), { key: "Escape" });
  expect(within(first).getByRole("button", { name: "Mais opções da Cloud" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  const filters = within(screen.getByRole("group", { name: "Filtrar Cloudchats" }));
  expect(filters.getByRole("button", { name: "Recolher tópicos" })).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(filters.getByRole("button", { name: "Locais" }));
  expect(getList().queryByRole("heading", { name: "Filmes em alta" })).not.toBeInTheDocument();
  fireEvent.click(filters.getByRole("button", { name: "Em alta" }));
  expect(getList().getByRole("heading", { name: "Filmes em alta" })).toBeInTheDocument();
  expect(getList().queryByRole("heading", { name: "Café de Chapecó" })).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/clouds/read", expect.anything());

  fireEvent.click(filters.getByRole("button", { name: "Encerradas" }));
  const ended = within(await screen.findByRole("region", { name: "Cloudchats encerrados" }));
  const history = await ended.findByRole("link", { name: /Cloud arquivada/ });
  expect(history.closest(".desktop-cloudchat-scroller")).not.toBeNull();
  expect(history).toHaveAttribute("href", "/cloud/ended-1/conversation?from=cloudchats");
  expect(history.querySelector("img")).toHaveAttribute("src", "/arquivo.jpg");
  fireEvent.click(ended.getByRole("button", { name: "Mais opções da Cloud" }));
  expect(ended.getByRole("button", { name: "Ver participantes" })).toBeInTheDocument();
  expect(ended.getByRole("button", { name: "Denunciar" })).toBeInTheDocument();
  fireEvent.click(filters.getByRole("button", { name: "Recolher tópicos" }));
  expect(screen.getByRole("button", { name: "Tópicos" })).toHaveAttribute("aria-expanded", "false");
  expect(fetchMock.mock.calls.filter(([url]) => url === "/api/clouds/read")).toHaveLength(1);
});

it("atualiza o progresso pelo início retornado pelo servidor e retira a Cloud vencida", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-22T18:00:00.000Z"));
    navigation.search = "";
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: query === "(min-width: 768px)", addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    const now = Date.now();
    const cloud = {
      id: "expiring", title: "Sessão final", duration: "10min", status: "active", visibility: "public",
      createdAt: new Date(now - 900_000).toISOString(), startedAt: new Date(now - 598_000).toISOString(),
      authorId: "ana", author: { id: "ana", name: "Ana", username: "ana" },
      membersCount: 2, participantProfiles: [],
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json({ ok: true, clouds: url === "/api/clouds" ? [cloud] : [] })));
    await act(async () => { render(<Page />); });
    const progress = screen.getByRole("progressbar", { name: "Tempo restante da Cloud" });
    expect(progress).toHaveAttribute("value", "2");
    expect(progress).toHaveAttribute("max", "600");
    expect(progress).toHaveAttribute("data-urgent", "true");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(progress).toHaveAttribute("value", "1");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.queryByRole("heading", { name: "Sessão final" })).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it("leva o endereço antigo de Ler à lista Encerradas no desktop", async () => {
  navigation.search = "cloud=ended-1&scope=following";
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: query === "(min-width: 768px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
  render(<ReadPage />);
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/?topic=ended&cloud=ended-1&scope=following"));
  expect(screen.queryByRole("tab", { name: "For You" })).not.toBeInTheDocument();
});

it("restaura Encerradas ao voltar de uma conversa e deixa repetir a consulta", async () => {
  navigation.search = "topic=ended&mobilePreview=1";
  let archiveRequests = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/clouds/read") {
      archiveRequests++;
      return archiveRequests === 1
        ? Response.json({}, { status: 503 })
        : Response.json({ clouds: [archive], nextOffset: null });
    }
    return Response.json({ ok: true, clouds: [] });
  }));
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar as Clouds encerradas.");
  expect(screen.getByRole("button", { name: "Encerradas" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByRole("link", { name: /Cloud arquivada/ })).toBeInTheDocument();
});

it("rola títulos a partir de 40 caracteres nos Cloudchats ativos e encerrados", async () => {
  const fullTitle = "1234567890".repeat(4);
  const shortTitle = fullTitle.slice(1);
  const archiveTitle = "9876543210".repeat(4);
  const active = {
    createdAt: new Date().toISOString(), startedAt: new Date().toISOString(),
    duration: "12h", editCount: 0, membersCount: 1, visibility: "public",
    participantProfiles: [], status: "active", authorId: "ana", hypesCount: 1,
    author: { id: "ana", name: "Ana", username: "ana" },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/clouds/read") return Response.json({ clouds: [{ ...archive, title: archiveTitle }], nextOffset: null });
    return Response.json({ ok: true, clouds: url === "/api/clouds?previews=1" ? [
      { ...active, id: "long", title: fullTitle },
      { ...active, id: "short", title: shortTitle },
    ] : [] });
  }));
  render(<Page />);

  const longRow = await screen.findByRole("button", { name: fullTitle });
  const shortRow = screen.getByRole("button", { name: shortTitle });
  expect(longRow.querySelector(".cloudchat-title-marquee > [aria-hidden=true]")).toHaveTextContent(fullTitle);
  expect(shortRow.querySelector(".cloudchat-title-marquee")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Tópicos" }));
  fireEvent.click(screen.getByRole("button", { name: "Encerradas" }));
  const archivedRow = await screen.findByRole("link", { name: new RegExp("^" + archiveTitle + "[ ]*@maria") });
  expect(archivedRow.querySelector(".cloudchat-title-marquee > [aria-hidden=true]")).toHaveTextContent(archiveTitle);
  expect(archivedRow).toHaveAccessibleName(new RegExp("^" + archiveTitle + "[ ]*@maria"));
});
