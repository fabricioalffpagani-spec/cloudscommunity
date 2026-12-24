import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProfilePage from "../app/profile/page";
import { SessionUserProvider } from "../app/components/session-user";

vi.mock("../app/components/NotificationsPanel", () => ({
  NotificationsBell: () => null,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/profile",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const cloud = (id: string, title: string) => ({
  id,
  authorId: "owner",
  title,
  description: null,
  duration: "10min",
  visibility: "public",
  createdAt: "2025-01-01T00:00:00.000Z",
  endedAt: "2025-01-01T00:10:00.000Z",
  scheduledAt: null,
  status: "ended",
  href: `/cloud/${id}`,
});

function setup(deleteSucceeds: boolean, profileClouds: Array<Record<string, unknown>> = [cloud("a", "Cloud A"), cloud("b", "Cloud B")], avatarUrl: string | null = null, ownSequenceExpiresAt?: string) {
  let deleted = false;
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/auth/me")
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            user: {
              id: "owner",
              username: "owner",
              name: "Owner",
              displayName: "Owner",
              avatarUrl,
              bio: null,
              location: null,
              cloudsCount: deleted ? 1 : 2,
              followersCount: 0,
              followingCount: 0,
              hypesCount: 0,
              createdAt: "2025-01-01T00:00:00.000Z",
            },
          }),
        };
      if (url === "/api/clouds/mine")
        return {
          ok: true,
          json: async () => ({
            ok: true,
            clouds: profileClouds,
          }),
        };
      if (url === "/api/sparks?mine=1&limit=8") {
        return Response.json({ ok: true, sparks: [{ id: "spark-a", caption: "Meu primeiro Spark", media: { url: "/spark-a.mp4" } }], nextCursor: null });
      }
      if (url === "/api/sticks?ownerId=owner&offset=0") {
        return Response.json({ packs: [{ id: "pack-a", title: "Meu pacote publicado", count: 1 }], nextOffset: null });
      }
      if (url === "/api/spark-rooms/sequences/owner") {
        return Response.json(ownSequenceExpiresAt ? [{ hostId: "owner", expiresAt: ownSequenceExpiresAt }] : []);
      }
      if (url === "/api/spark-rooms/sequences" || url === "/api/spark-rooms/seq-a") {
        const sequence = { id: "seq-a", title: "Minha sequência", hostId: "owner", hostName: "Owner", hostUsername: "owner", expiresAt: "2099-01-01T00:00:00Z", isHost: true, joined: true, perMember: 30 };
        return Response.json(url.endsWith("/sequences") ? [sequence, { ...sequence, id: "other", title: "Sequência de outro perfil", hostId: "another" }] : {
          room: sequence,
          queue: [{ id: "clip-a", caption: "Vídeo da sequência", author: "Owner", url: "/clip-a.mp4" }],
        });
      }
      if (url === "/api/clouds/a" && init?.method === "DELETE") {
        deleted = deleteSucceeds;
        return {
          ok: deleteSucceeds,
          json: async () =>
            deleteSucceeds ? { ok: true } : { message: "Falha na exclusão" },
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <SessionUserProvider>
      <ProfilePage />
    </SessionUserProvider>,
  );
  return fetchMock;
}

async function requestDeletion() {
  await screen.findByText("Cloud A");
  fireEvent.click(
    screen.getAllByRole("button", { name: "Opções da Cloud" })[0],
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Excluir Cloud permanentemente" }),
  );
  const dialog = screen.getByRole("dialog", { name: "Excluir Cloud?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));
}

afterEach(() => vi.unstubAllGlobals());

it("mostra os pacotes publicados na aba Sticks do próprio perfil", async () => {
  const fetchMock = setup(true);
  const posts = await screen.findByRole("navigation", { name: "Publicações do perfil" });
  const sticks = within(posts).getByRole("button", { name: "Sticks" });
  expect(sticks.querySelector("svg[stroke-width='2'] circle")).toBeInTheDocument();
  expect(sticks.textContent).toBe("");
  fireEvent.click(sticks);
  expect(sticks).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByRole("button", { name: "Meu pacote publicado" })).toBeInTheDocument();
  expect(fetchMock.mock.calls.every(([url]) => !String(url).includes("/api/sticks?mine"))).toBe(true);
});

it("reproduz Sparks e abre e fecha uma sequência dentro do perfil", async () => {
  setup(true);
  const posts = await screen.findByRole("navigation", { name: "Publicações do perfil" });
  for (const name of ["Cloudchats", "Sparks", "Sequências", "Republicados"]) {
    const button = within(posts).getByRole("button", { name });
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(button.textContent).toBe("");
  }
  const sparksTab = within(posts).getByRole("button", { name: "Sparks" });
  fireEvent.click(sparksTab);
  expect(sparksTab).toHaveAttribute("aria-pressed", "true");
  const sparks = await screen.findByRole("region", { name: "Sparks do perfil" });
  expect(await within(sparks).findByLabelText("Meu primeiro Spark")).toHaveAttribute("controls");
  expect(screen.getByRole("heading", { name: "Owner" })).toBeInTheDocument();

  fireEvent.click(within(posts).getByRole("button", { name: "Sequências" }));
  fireEvent.click(await screen.findByRole("button", { name: "Minha sequência" }));
  expect(screen.queryByText("Sequência de outro perfil")).not.toBeInTheDocument();
  expect(await screen.findByLabelText("Vídeo da sequência")).toHaveAttribute("src", "/clip-a.mp4");
  expect(screen.getByRole("heading", { name: "Owner" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar sequência" }));
  expect(await screen.findByRole("button", { name: "Minha sequência" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Vídeo da sequência")).not.toBeInTheDocument();
});

describe("profile Cloud deletion", () => {
  it.each([true, false])("mostra o anel do próprio perfil conforme a sequência está ativa (%s)", async (active) => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const expiresAt = new Date(Date.now() + (active ? 60_000 : -60_000)).toISOString();
    setup(true, [], "/owner.jpg", expiresAt);
    const avatar = await screen.findByRole("button", { name: "Ampliar foto de perfil de Owner" });
    await waitFor(() => expect(avatar.querySelector("[data-active-sequence]")).toHaveAttribute("data-active-sequence", String(active)));
    const nav = await screen.findByRole("navigation", { name: "Navegação móvel" });
    expect(within(nav).getByRole("link", { name: "Sticks" })).toHaveAttribute("href", "/sticks");
  });

  it("shows the account and navigates the mobile Cloudchats list", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    setup(true, [
      { ...cloud("archive", "Sessão de cinema"), endedAt: yesterday.toISOString() },
      {
        ...cloud("live", "Conversas de madrugada"),
        status: "active",
        endedAt: null,
        startedAt,
        duration: "2h",
        media: { kind: "IMAGE", url: "/sessao.jpg" },
      },
    ], "/owner.jpg");

    expect(await screen.findByRole("heading", { name: "Owner" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ampliar foto de perfil de Owner" })).toBeInTheDocument();
    const posts = screen.getByRole("navigation", { name: "Publicações do perfil" });
    expect(screen.getByRole("link", { name: "Conteúdo salvo" })).toHaveAttribute("href", "/saved");
    expect(within(posts).getByRole("button", { name: "Sparks" })).toHaveAttribute("aria-pressed", "false");
    expect(within(posts).getByRole("button", { name: "Sequências" })).toHaveAttribute("aria-pressed", "false");

    const live = await screen.findByRole("region", { name: "Ao vivo" });
    const liveLink = within(live).getByRole("link", { name: "Conversas de madrugada" });
    expect(liveLink).toHaveAttribute("href", "/cloud/live");
    expect(liveLink.querySelector("img")).toHaveAttribute("src", "/sessao.jpg");
    expect(within(live).getByRole("link", { name: "Ver perfil de @owner" })).toHaveAttribute("href", "/users/owner");
    const archive = within(screen.getByRole("region", { name: "Encerradas" })).getByRole("link", { name: "Sessão de cinema" });
    expect(archive).toHaveAttribute("href", "/cloud/archive/conversation");
    expect(archive.closest("article")?.querySelector("img")).toHaveAttribute("src", "/owner.jpg");
    expect(archive.closest("article")).toHaveTextContent("ontem");

    fireEvent.click(screen.getByRole("button", { name: "Opções do perfil" }));
    expect(screen.getByRole("link", { name: "Configurações" })).toHaveAttribute("href", "/settings");
    fireEvent.click(screen.getByRole("button", { name: "Reclouds" }));
    await screen.findByText("Você ainda não republicou nenhuma Cloud.");
    fireEvent.click(within(posts).getByRole("button", { name: "Cloudchats" }));
    expect(screen.getByRole("region", { name: "Ao vivo" })).toBeInTheDocument();
  });

  it("copies the public profile URL when native sharing is unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, share: undefined, clipboard: { writeText } });
    setup(true);
    fireEvent.click(await screen.findByRole("button", { name: "Compartilhar perfil" }));
    expect(await screen.findByText("Link do perfil copiado.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/users/owner`);
  });

  it.each([375, 1280])("opens Cloud participants on the owner profile at %ipx", async (width) => {
    vi.stubGlobal("innerWidth", width);
    setup(true, [{ ...cloud("a", "Cloud A"), participantProfiles: [{ id: "owner", name: "Owner", username: "owner", avatarUrl: null }, { id: "member", name: "Participante", username: "participante", avatarUrl: null }] }]);
    await screen.findByText("Cloud A");
    fireEvent.click(screen.getByRole("button", { name: "Ver participantes da Cloud" }));
    const dialog = screen.getByRole("dialog", { name: "Participantes" });
    expect(dialog.parentElement).toBe(document.body);
    expect(within(dialog).getByRole("link", { name: /Participante/ })).toHaveAttribute("href", "/users/member");
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog", { name: "Participantes" })).not.toBeInTheDocument();
  });

  it("shows Cloud information above the cards and closes it only on the backdrop", async () => {
    setup(true, [{ ...cloud("a", "Cloud A"), description: "Descrição longa ".repeat(100) }, cloud("b", "Cloud B")]);
    await screen.findByText("Cloud A");
    fireEvent.click(screen.getAllByRole("button", { name: "Opções da Cloud" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Informações da Cloud" }));
    const dialog = screen.getByRole("dialog", { name: "Informações da Cloud" });
    const backdrop = screen.getByTestId("cloud-details-backdrop");
    expect(backdrop.parentElement).toBe(document.body);
    expect(dialog).toHaveClass("overflow-y-auto");
    expect(dialog).toHaveTextContent("Descrição longa");
    fireEvent.click(dialog);
    expect(dialog).toBeInTheDocument();
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog", { name: "Informações da Cloud" })).not.toBeInTheDocument();
  });
  it("closes the Cloud menu on an outside click without closing it on an inside click", async () => {
    setup(true);
    await screen.findByText("Cloud A");
    const trigger = screen.getAllByRole("button", { name: "Opções da Cloud" })[0];
    fireEvent.click(trigger);
    const option = screen.getByRole("button", { name: "Informações da Cloud" });
    fireEvent.click(option.parentElement as HTMLElement);
    expect(option).toBeInTheDocument();
    fireEvent.click(document.body);
    expect(screen.queryByRole("button", { name: "Informações da Cloud" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
  it("shows live, scheduled and ended Clouds in order with schedule controls", async () => {
    const active = { ...cloud("live", "Cloud ativa"), status: "active", createdAt: new Date().toISOString(), endedAt: null };
    const scheduled = { ...cloud("scheduled", "Cloud agendada"), status: "active", scheduledAt: new Date(Date.now() + 86400000).toISOString(), endedAt: null };
    setup(true, [cloud("ended", "Cloud encerrada"), scheduled, active]);
    await screen.findByText("Cloud ativa");
    const cards = screen.getAllByRole("article");
    expect(cards.map((card) => within(card).getByRole("heading").textContent)).toEqual(["Cloud ativa", "Cloud agendada", "Cloud encerrada"]);
    expect(within(cards[0]).getByText(/Ao vivo/)).toBeInTheDocument();
    expect(within(cards[1]).getByText(/Agendada/)).toBeInTheDocument();
    fireEvent.click(within(cards[1]).getByRole("button", { name: "Ver data de estreia" }));
    expect(within(cards[1]).getByText(/^Estreia em/)).toBeInTheDocument();
    expect(within(cards[1]).getByRole("button", { name: "Avisar-me na estreia" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Minhas Clouds" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Meus Convites" })).toBeInTheDocument();
  });
  it("shows the ended status and date without repeating the status", async () => {
    setup(true);
    const title = await screen.findByText("Cloud A");
    const card = title.closest("article");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("Encerrada")).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText(/^em /)).toBeInTheDocument();
    expect(within(card as HTMLElement).queryByText(/Encerrada Encerrada/)).not.toBeInTheDocument();
  });

  it("removes the Cloud and decrements the count after a successful deletion", async () => {
    setup(true);
    await requestDeletion();
    await waitFor(() =>
      expect(screen.queryByText("Cloud A")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Cloud B")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("keeps the Cloud and count when deletion fails", async () => {
    setup(false);
    await requestDeletion();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Falha na exclusão",
    );
    expect(screen.getByText("Cloud A")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});
