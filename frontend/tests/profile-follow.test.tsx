import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "next/navigation";
import PublicProfilePage from "../app/users/[id]/page";

const sessionRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ana" }),
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  usePathname: () => "/users/ana",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../app/components/session-user", () => ({
  UserAvatar: () => <span data-testid="profile-avatar" />,
  SessionUserAvatar: () => <span />,
  useSessionUser: () => ({
    user: { id: "viewer", username: "viewer" },
    refresh: sessionRefresh,
  }),
}));
vi.mock("../app/components/NotificationsPanel", () => ({
  NotificationsBell: () => null,
}));

const profile = (isFollowing: boolean, avatarUrl: string | null = null) => ({
  id: "ana-id",
  username: "ana",
  displayName: "Ana",
  avatarUrl,
  followersCount: isFollowing ? 2 : 1,
  followingCount: 0,
  cloudsCount: 0,
  hypesCount: 0,
  showHypesCount: false,
  isFollowing,
  isFollowRequested: false,
  isSelf: false,
  isBlockedByMe: false,
  isBlockedByUser: false,
  isPrivate: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});
const result = (user: ReturnType<typeof profile>, ok = true) => ({
  ok,
  json: async () => ({ ok, user }),
});

beforeEach(() => {
  sessionRefresh.mockReset();
  vi.mocked(useRouter).mockImplementation(() => ({ push: vi.fn() }) as unknown as ReturnType<typeof useRouter>);
});

it("exibe somente as publicações da pessoa visitada e abre o player dentro do perfil", async () => {
  const room = { id: "seq", hostId: "ana-id", title: "Sequência da Ana", expiresAt: "2099-01-01T00:00:00Z", hostName: "Ana" };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/sparks?authorId=ana-id&limit=8") return Response.json({ sparks: [{ id: "spark", caption: "Spark da Ana", media: { url: "/spark.mp4" } }] });
    if (url === "/api/spark-rooms/sequences/ana-id") return Response.json([room]);
    if (url === "/api/spark-rooms/seq") return Response.json({ room, queue: [{ id: "clip", caption: "Vídeo da Ana", author: "Ana", url: "/video.mp4" }] });
    return result(profile(false));
  }));
  render(<PublicProfilePage />);
  const tabs = await screen.findByRole("navigation", { name: "Publicações do perfil" });
  expect(screen.getByRole("link", { name: "Conteúdo salvo" })).toHaveAttribute("href", "/saved");
  fireEvent.click(within(tabs).getByRole("button", { name: "Sparks" }));
  expect(await screen.findByLabelText("Spark da Ana")).toHaveAttribute("controls");
  fireEvent.click(within(tabs).getByRole("button", { name: "Sequências" }));
  expect(screen.queryByRole("button", { name: "Criar sequência" })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Sequência da Ana" }));
  expect(await screen.findByLabelText("Vídeo da Ana")).toBeInTheDocument();
  expect(tabs).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar sequência" }));
  expect(await screen.findByRole("button", { name: "Sequência da Ana" })).toBeInTheDocument();
});

it("pagina pacotes da pessoa visitada e mostra as figurinhas dentro do perfil", async () => {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/sticks?ownerId=ana-id&offset=0") {
      return Response.json({ packs: [{ id: "ana-pack", title: "Figurinhas da Ana", count: 1 }], nextOffset: 12 });
    }
    if (url === "/api/sticks?ownerId=ana-id&offset=12") {
      return Response.json({ packs: [{ id: "other-pack", title: "Segundo pacote da Ana", count: 2 }], nextOffset: null });
    }
    if (url === "/api/sticks/ana-pack?ownerId=ana-id") {
      return Response.json({ pack: { id: "ana-pack", title: "Figurinhas da Ana", isPublic: true, stickers: [{ id: "a", mediaUrl: "/ana.png" }] } });
    }
    return result(profile(false));
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<PublicProfilePage />);
  const tabs = await screen.findByRole("navigation", { name: "Publicações do perfil" });
  expect(fetchMock.mock.calls.some(([url]) => url.startsWith("/api/sticks"))).toBe(false);
  fireEvent.click(within(tabs).getByRole("button", { name: "Sticks" }));
  fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
  expect(await screen.findByRole("button", { name: "Segundo pacote da Ana" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Figurinhas da Ana" }));
  expect(await screen.findByRole("img", { name: "Figurinha 1 de Figurinhas da Ana" })).toHaveAttribute("src", "/ana.png");
  expect(tabs).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Voltar aos pacotes" }));
  expect(screen.getByRole("button", { name: "Segundo pacote da Ana" })).toBeInTheDocument();
});

it.each([
  { isPrivate: true },
  { isBlockedByMe: true },
  { isBlockedByUser: true },
])("não oferece publicações quando o perfil está restrito (%o)", async (restriction) => {
  const data = {
    ...profile(false),
    ...restriction,
    endedClouds: [{ id: "restricted", title: "Histórico restrito" }],
  };
  const fetchMock = vi.fn(async (_url: string) => result(data));
  vi.stubGlobal("fetch", fetchMock);
  render(<PublicProfilePage />);
  await screen.findByText("Ana", { exact: true });
  expect(screen.queryByRole("navigation", { name: "Publicações do perfil" })).not.toBeInTheDocument();
  expect(screen.queryByText("Histórico restrito")).not.toBeInTheDocument();
  const avatar = screen.getByRole("button", { name: "Ampliar foto de perfil de Ana" });
  expect(avatar.querySelector("[data-active-sequence]")).toHaveAttribute("data-active-sequence", "false");
  expect(fetchMock.mock.calls.every(([url]) => !url.startsWith("/api/spark") && !url.startsWith("/api/sticks"))).toBe(true);
});

it("remove o anel do perfil visitado quando a última sequência expira", async () => {
  vi.useFakeTimers();
  try {
    const now = Date.now();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url !== "/api/spark-rooms/sequences/ana-id") return result(profile(false));
      return Response.json([
        { hostId: "ana-id", expiresAt: new Date(now + 1000).toISOString() },
        { hostId: "ana-id", expiresAt: new Date(now + 2000).toISOString() },
        { hostId: "someone-else", expiresAt: new Date(now + 9000).toISOString() },
        { hostId: "ana-id", banned: true, expiresAt: new Date(now + 9000).toISOString() },
      ]);
    }));
    await act(async () => { render(<PublicProfilePage />); });
    const avatar = screen.getByRole("button", { name: "Ampliar foto de perfil de Ana" }).querySelector("[data-active-sequence]");
    expect(avatar).toHaveAttribute("data-active-sequence", "true");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(avatar).toHaveAttribute("data-active-sequence", "true");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(avatar).toHaveAttribute("data-active-sequence", "false");
  } finally {
    vi.useRealTimers();
  }
});

it("organiza as Clouds visitadas em linhas com miniaturas e abre o histórico por toque duplo", async () => {
  const push = vi.fn();
  vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const timestamp = new Date().toISOString();
  const cloud = { authorId: "ana-id", duration: "30min", createdAt: timestamp, scheduledAt: null, participantProfiles: [], visibility: "public" };
  const data = {
    ...profile(true, "/ana.png"),
    isPrivate: true,
    activeClouds: [{ ...cloud, id: "live", title: "Cloud ativa", href: "/cloud/live" }],
    endedClouds: [
      { ...cloud, id: "old", title: "Cloud antiga", endedAt: timestamp, href: "/cloud/old/conversation" },
      { ...cloud, id: "photo", title: "Cloud com foto", endedAt: timestamp, media: { kind: "IMAGE", url: "/foto.png" }, href: "/cloud/photo/conversation" },
    ],
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(data)));
  render(<PublicProfilePage />);
  const ended = await screen.findByRole("region", { name: "Encerradas" });
  expect(screen.getByRole("region", { name: "Ao vivo" })).toHaveTextContent("Cloud ativa");
  const history = within(ended).getByRole("link", { name: /Cloud antiga/ });
  expect(history).toHaveTextContent("Encerrada hoje");
  expect(history.querySelector("img")).toHaveAttribute("src", "/ana.png");
  expect(within(ended).getByRole("link", { name: /Cloud com foto/ }).querySelector("img")).toHaveAttribute("src", "/foto.png");
  expect(await screen.findByRole("navigation", { name: "Navegação móvel" })).toBeInTheDocument();
  fireEvent.click(history);
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(history);
  expect(push).toHaveBeenCalledWith("/cloud/old/conversation");
  fireEvent.click(screen.getByRole("button", { name: "Mais opções do perfil" }));
  fireEvent.click(screen.getByRole("button", { name: "Reclouds" }));
  expect(screen.getByText("Nenhum Recloud publicado.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cloudchats" }));
  expect(screen.getByRole("region", { name: "Encerradas" })).toBeInTheDocument();
});

describe("profile follow counters", () => {
  it.each([375, 1280])("opens the complete Cloud participant list on a visited profile at %ipx", async (width) => {
    vi.stubGlobal("innerWidth", width);
    const participants = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `Pessoa ${i}`, username: `pessoa${i}`, avatarUrl: null }));
    const data = { ...profile(false), activeClouds: [{ id: "live", title: "Cloud ativa", authorId: "ana-id", duration: "30min", createdAt: new Date().toISOString(), scheduledAt: null, participantProfiles: participants, visibility: "public", href: "/cloud/live" }], endedClouds: [] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(data)));
    render(<PublicProfilePage />);
    await screen.findByText("Cloud ativa");
    fireEvent.click(screen.getByRole("button", { name: "Ver participantes da Cloud" }));
    const dialog = screen.getByRole("dialog", { name: "Participantes" });
    expect(dialog.parentElement).toBe(document.body);
    expect(within(dialog).getAllByRole("link")).toHaveLength(6);
    expect(within(dialog).getByRole("link", { name: /Pessoa 5/ })).toHaveAttribute("href", "/users/p5");
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog", { name: "Participantes" })).not.toBeInTheDocument();
  });

  it.each([375, 1280])("shows mutual followers below the bio and opens their profiles at %ipx", async (width) => {
    vi.stubGlobal("innerWidth", width);
    const followers = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, username: `pessoa${i}`, displayName: `Pessoa ${i}`, avatarUrl: `/avatar${i}.png`, profileUrl: `/users/pessoa${i}` }));
    const data = { ...profile(false), bio: "Minha bio" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/mutual-followers") ? { ok: true, json: async () => ({ followers }) } : result(data)));
    render(<PublicProfilePage />);
    const button = await screen.findByRole("button", { name: "Ver seguidores em comum com Ana" });
    expect(button.previousElementSibling).toHaveTextContent("Minha bio");
    expect(within(button).getByText("Seguido(a) por")).toBeInTheDocument();
    expect(within(button).getByText("e 2 outras pessoas")).toBeInTheDocument();
    expect(button.querySelectorAll("img")).toHaveLength(4);
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Seguidores em comum" });
    expect(await within(dialog).findAllByRole("link")).toHaveLength(6);
    expect(within(dialog).getByRole("link", { name: /Pessoa 5/ })).toHaveAttribute("href", "/users/pessoa5");
  });

  it("hides the mutual followers line when there are none", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/mutual-followers") ? { ok: true, json: async () => ({ followers: [] }) } : result(profile(false))));
    render(<PublicProfilePage />);
    await screen.findByRole("button", { name: "Follow" });
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/users/ana/mutual-followers", { cache: "no-store" }));
    expect(screen.queryByRole("button", { name: "Ver seguidores em comum com Ana" })).toBeNull();
  });
  it("shows another profile's Cloud details in a portal and dismisses them on outside click", async () => {
    const data = { ...profile(false), activeClouds: [{ id: "live", title: "Cloud ativa", authorId: "ana-id", duration: "30min", createdAt: new Date().toISOString(), scheduledAt: null, participantProfiles: [], visibility: "public", href: "/cloud/live" }], endedClouds: [] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(data)));
    render(<PublicProfilePage />);
    await screen.findByText("Cloud ativa");
    fireEvent.click(screen.getByRole("button", { name: "Opções da Cloud" }));
    fireEvent.click(screen.getByRole("button", { name: "Informações da Cloud" }));
    const backdrop = screen.getByTestId("cloud-details-backdrop");
    expect(backdrop.parentElement).toBe(document.body);
    expect(screen.getByRole("dialog", { name: "Informações da Cloud" })).toBeInTheDocument();
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog", { name: "Informações da Cloud" })).not.toBeInTheDocument();
  });
  it("closes another profile's Cloud menu on an outside click", async () => {
    const data = { ...profile(false), activeClouds: [{ id: "live", title: "Cloud ativa", authorId: "ana-id", duration: "30min", createdAt: new Date().toISOString(), scheduledAt: null, participantProfiles: [], visibility: "public", href: "/cloud/live" }], endedClouds: [] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(data)));
    await (async () => { render(<PublicProfilePage />); await screen.findByText("Cloud ativa"); })();
    const trigger = screen.getByRole("button", { name: "Opções da Cloud" });
    fireEvent.click(trigger);
    const option = screen.getByRole("button", { name: "Informações da Cloud" });
    fireEvent.click(option.parentElement as HTMLElement);
    expect(option).toBeInTheDocument();
    fireEvent.click(document.body);
    expect(screen.queryByRole("button", { name: "Informações da Cloud" })).not.toBeInTheDocument();
  });
  it("shows scheduled Clouds with calendar and reminder on another profile", async () => {
    const scheduledAt = new Date(Date.now() + 86400000).toISOString();
    const data = { ...profile(false), activeClouds: [{ id: "scheduled", title: "Cloud futura", authorId: "ana-id", duration: "30min", createdAt: new Date().toISOString(), scheduledAt, participantProfiles: [], visibility: "public", href: "/cloud/scheduled" }], endedClouds: [] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/join") ? { ok: true } : result(data)));
    render(<PublicProfilePage />);
    const title = await screen.findByText("Cloud futura");
    const card = title.closest("article") as HTMLElement;
    expect(within(card).getByText("Agendada")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Ver data de estreia" }));
    expect(within(card).getByText(/^Estreia em/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Avisar-me na estreia" }));
    expect(await within(card).findByRole("button", { name: "Lembrete ativado" })).toBeDisabled();
  });
  it("does not expose the invitations tab on another user's profile", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(profile(false))));
    render(<PublicProfilePage />);
    await screen.findByRole("button", { name: "Follow" });
    expect(screen.getByRole("tab", { name: "Clouds" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Reclouds" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Meus Convites" })).not.toBeInTheDocument();
  });

  it("switches between the visited user's Clouds and Reclouds", async () => {
    const data = { ...profile(false), activeClouds: [{ id: "live", title: "Cloud da Ana", authorId: "ana-id", duration: "30min", createdAt: new Date().toISOString(), scheduledAt: null, participantProfiles: [], visibility: "public", href: "/cloud/live" }], endedClouds: [], reclouds: [{ id: "shared", title: "Cloud republicada", duration: "30min", href: "/cloud/shared", status: "active", scheduledAt: null, author: { name: "Criadora original", username: "criadora", avatarUrl: null } }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result(data)));
    render(<PublicProfilePage />);
    expect(await screen.findByText("Cloud da Ana")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Reclouds" }));
    expect(screen.getByText("Cloud republicada")).toBeInTheDocument();
    expect(screen.getByText("Criadora original").closest("a")).toHaveAttribute("href", "/users/criadora");
    expect(screen.queryByText("Cloud da Ana")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Clouds" }));
    expect(screen.getByText("Cloud da Ana")).toBeInTheDocument();
  });

  it("shows the invitations tab on the signed-in user's profile", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result({ ...profile(false), id: "viewer", isSelf: true })));
    render(<PublicProfilePage />);
    expect(await screen.findByRole("tab", { name: "Meus Convites" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Minhas Clouds" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Reclouds" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mais opções do perfil" })).not.toBeInTheDocument();
  });
  it("keeps blocking in the profile options and allows unblocking", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => url.endsWith("/block") ? { ok: true, json: async () => ({ ok: true }) } : result(profile(false)));
    vi.stubGlobal("fetch", fetchMock);
    render(<PublicProfilePage />);
    const options = await screen.findByRole("button", { name: "Mais opções do perfil" });
    expect(screen.queryByRole("button", { name: "Bloquear usuário" })).not.toBeInTheDocument();
    fireEvent.click(options);
    fireEvent.click(screen.getByRole("button", { name: "Bloquear usuário" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/users/ana/block", { method: "POST" }));
    fireEvent.click(options);
    fireEvent.click(await screen.findByRole("button", { name: "Desbloquear usuário" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/users/ana/block", { method: "DELETE" }));
  });
  it("updates after successful follow and unfollow without waiting for polling", async () => {
    let following = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/mutual-followers")) return { ok: true, json: async () => ({ followers: [] }) };
      if (url.startsWith("/api/follow/")) following = init?.method === "POST";
      return result(profile(following));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<PublicProfilePage />);
    await screen.findByRole("button", { name: "Follow" });
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Following" }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Following" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Follow" }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("keeps the previous count when the mutation fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.startsWith("/api/follow/") ? { ok: false, json: async () => ({ message: "Falhou" }) } : url.endsWith("/mutual-followers") ? { ok: true, json: async () => ({ followers: [] }) } : result(profile(false))));
    render(<PublicProfilePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Follow" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Follow" })).not.toBeDisabled(),
    );
    expect(screen.getByText("1")).toBeInTheDocument();
  });
});
