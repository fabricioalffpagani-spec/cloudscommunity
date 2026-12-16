import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SequencesPage from "../app/sparks/sequencias/page";

const navigation = vi.hoisted(() => ({ search: "", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock("../app/components/MobileAppChrome", () => ({ MobileAppNav: () => null, useMobileFeedTabSwipe: () => ({}) }));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: { id: "viewer", displayName: "Ana", isGuest: false } }),
  UserAvatar: ({ user }: { user: { displayName: string } }) => <span>{user.displayName}</span>,
}));

afterEach(() => {
  navigation.search = "";
  navigation.push.mockClear();
  navigation.replace.mockClear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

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
  expect(screen.queryByText(/assista junto/i)).not.toBeInTheDocument();
  expect(screen.getAllByText("@ana")).toHaveLength(2);
});

function screenAfterRender() {
  render(<SequencesPage />);
  return screen.findByRole("link", { name: "Cinema, recomendada" });
}

it.each([["Só eu", false], ["Permitir colaboradores", true]])("cria pelo botão %s e abre Sparks no modo de seleção", async (label, publicSequence) => {
  const fetchMock = vi.fn(async (_url: string, options?: RequestInit) =>
    Response.json(options?.method === "POST" ? { id: "nova" } : []));
  vi.stubGlobal("fetch", fetchMock);
  render(<SequencesPage />);
  fireEvent.click(screen.getByRole("button", { name: "Criar sequência" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(fetchMock.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Criar sequência" }));
  fireEvent.click(screen.getByRole("button", { name: label }));
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/sparks?sequence=nova"));
  const post = fetchMock.mock.calls.find(([, options]) => options?.method === "POST");
  expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ publicSequence, durationMinutes: 1440 });
});

const room = {
  id: "seq", title: "Sons da noite", description: "Sparks dos amigos",
  hostId: "host", hostName: "Júlia Lima", hostUsername: "julia", hostAvatarUrl: null,
  publicSequence: true, joined: true, isHost: false, banned: false, perMember: 5,
  expiresAt: "2099-12-12T21:00:00Z",
};

const queue = [
  {
    id: "first", roomOnly: true, author: "Luiz", authorUsername: "luiz",
    url: "/first.mp4", caption: "Primeiro riff", likes: 8, liked: false, commentsCount: 2,
  },
  {
    id: "second", roomOnly: false, author: "Bia", authorUsername: "bia",
    url: "/second.mp4", caption: "Segundo riff", likes: 1, liked: false,
  },
];

function setupPlayer(search = "id=seq", sequence: Omit<typeof room, "expiresAt"> & { expiresAt: string | null } = room) {
  navigation.search = search;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/spark-rooms/sequences/seq" && options?.method === "DELETE") return Response.json({ ok: true });
    if (url === "/api/spark-rooms/seq") return Response.json({ room: sequence, queue });
    if (url.endsWith("/comments?highlight=recado")) return Response.json([
      { id: "recado", body: "Este é o comentário da notificação.", author: { profile: { username: "ana" } } },
    ]);
    if (url === "/api/spark-rooms/destinations") return Response.json([
      { id: "mine", hostId: "viewer", title: "Minha sessão", expiresAt: room.expiresAt, perMember: 3, selectedIds: [] },
      { id: "friend", hostId: "other", title: "Sequência de amiga", expiresAt: room.expiresAt, perMember: 3, selectedIds: [] },
      { id: "legacy", hostId: "viewer", title: "Assista junto", opensAt: room.expiresAt, expiresAt: null, perMember: 3, selectedIds: [] },
    ]);
    if (url.endsWith("/comments")) return Response.json(options?.method === "POST" ? { id: "comment-1" } : []);
    if (url === "/api/direct-messages/conversations") return Response.json({ conversation: { id: "dm" } });
    if (url.endsWith("/messages")) return Response.json({ ok: true });
    return Response.json({ ok: true });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SequencesPage />);
  return fetchMock;
}

it("abre no vídeo indicado, mostra as duas autorias e avança com gesto ou ao fim do vídeo", async () => {
  setupPlayer("id=seq&spark=second&mine=1");
  expect(await screen.findByText("@julia")).toBeInTheDocument();
  expect(screen.getByText("@bia")).toBeInTheDocument();
  expect(screen.getByText("Criador do Spark")).toBeInTheDocument();
  expect(screen.getByText("2 de 2")).toBeInTheDocument();
  expect(screen.getByText(/^Expira em /)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Fechar sequência" })).toHaveAttribute("href", "/sparks/sequencias?mine=1");

  const videoSurface = screen.getByRole("button", { name: "Reproduzir vídeo" });
  fireEvent.touchStart(videoSurface, { touches: [{ clientX: 110, clientY: 120 }] });
  fireEvent.touchEnd(videoSurface, { changedTouches: [{ clientX: 113, clientY: 270 }] });
  expect(screen.getByText("1 de 2")).toBeInTheDocument();
  fireEvent.touchStart(videoSurface, { touches: [{ clientX: 110, clientY: 270 }] });
  fireEvent.touchEnd(videoSurface, { changedTouches: [{ clientX: 113, clientY: 120 }] });
  expect(screen.getByText("2 de 2")).toBeInTheDocument();

  fireEvent.ended(screen.getByLabelText("Segundo riff"));
  expect(screen.getByRole("heading", { name: "Você chegou ao fim da sequência." })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reassistir sequência" }));
  expect(screen.getByLabelText("Primeiro riff")).toHaveAttribute("src", "/first.mp4");
});

it("mantém curtidas e comentários, salva o Spark da sequência e responde à anfitriã em mensagem direta", async () => {
  const fetchMock = setupPlayer();
  const comments = await screen.findByRole("button", { name: "Comentários do Spark" });
  expect(comments).toHaveTextContent("2");
  fireEvent.click(screen.getByRole("button", { name: "Curtir Spark" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/spark-rooms/seq/sparks/first/like", expect.objectContaining({
    body: JSON.stringify({ liked: true }),
  })));
  fireEvent.click(comments);
  const commentsPanel = await screen.findByRole("region", { name: "Comentários do Spark" });
  fireEvent.change(within(commentsPanel).getByRole("textbox", { name: "Comentário" }), { target: { value: "Que riff!" } });
  fireEvent.click(within(commentsPanel).getByRole("button", { name: "Comentar" }));
  await waitFor(() => expect(comments).toHaveTextContent("3"));
  fireEvent.click(within(commentsPanel).getByRole("button", { name: "Fechar" }));

  fireEvent.click(screen.getByRole("button", { name: /^Enviar$/ }));
  expect(await screen.findByText("Encaminhar Spark")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));

  fireEvent.click(screen.getByRole("button", { name: "Mais opções do Spark" }));
  fireEvent.click(screen.getByRole("button", { name: "Denunciar Spark" }));
  const report = await screen.findByRole("dialog", { name: "Denunciar Spark" });
  fireEvent.change(within(report).getByRole("combobox"), { target: { value: "spam" } });
  fireEvent.click(within(report).getByRole("button", { name: "Enviar denúncia" }));
  expect(await screen.findByText("Denúncia registrada.")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/spark-rooms/seq/sparks/first/reports", expect.objectContaining({
    body: JSON.stringify({ reason: "spam" }),
  }));
  fireEvent.click(within(report).getByRole("button", { name: "Concluir" }));

  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  expect(screen.getByRole("button", { name: "Salvo" })).toHaveAttribute("aria-pressed", "true");
  expect(JSON.parse(localStorage.getItem("clouds:saved-sequence-sparks:viewer") || "[]")).toEqual([
    expect.objectContaining({ sequenceId: "seq", sparkId: "first" }),
  ]);

  fireEvent.change(screen.getByRole("textbox", { name: "Responder a Júlia Lima" }), { target: { value: "Adorei a sequência!" } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
  expect(await screen.findByText("Resposta enviada.")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/direct-messages/conversations", expect.objectContaining({
    body: JSON.stringify({ peerUserId: "host" }),
  }));
  expect(fetchMock).toHaveBeenCalledWith("/api/direct-messages/conversations/dm/messages", expect.objectContaining({
    body: expect.stringContaining("Adorei a sequência!"),
  }));
});

it("mostra a saída quando a sequência expira, sem abrir o vídeo", async () => {
  setupPlayer("id=seq", { ...room, expiresAt: "2000-01-01T00:00:00Z" });
  expect(await screen.findByText("Esta sequência encerrou.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Primeiro riff")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Voltar às sequências" })).toHaveAttribute("href", "/sparks/sequencias");
});

it("não abre uma sala de Assista junto no player de sequências", async () => {
  setupPlayer("id=seq", { ...room, title: "Assista junto", expiresAt: null });
  expect(await screen.findByText("Esta sequência está indisponível.")).toBeInTheDocument();
  expect(screen.queryByText(/assista junto/i)).not.toBeInTheDocument();
});

it("identifica a sequência pública como destino no formulário de envio de vídeo", async () => {
  setupPlayer();
  fireEvent.click(await screen.findByRole("button", { name: "Mais opções do Spark" }));
  fireEvent.click(screen.getByRole("button", { name: "Enviar vídeo" }));
  const dialog = await screen.findByRole("dialog", { name: "Enviar vídeo para a sequência" });
  expect(within(dialog).getByRole("heading", { name: "Enviar Spark para a sequência" })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Enviar para a sequência" })).toBeInTheDocument();
});

it("adiciona o Spark pelo menu somente a uma sequência do espectador", async () => {
  const fetchMock = setupPlayer();
  const menu = await screen.findByRole("button", { name: "Mais opções do Spark" });
  expect(screen.queryByRole("button", { name: "Adicionar à minha sequência" })).not.toBeInTheDocument();
  fireEvent.click(menu);
  fireEvent.click(screen.getByRole("button", { name: "Adicionar à minha sequência" }));
  const dialog = await screen.findByRole("dialog", { name: "Adicionar à minha sequência" });
  expect(within(dialog).queryByRole("button", { name: "Sequência de amiga" })).not.toBeInTheDocument();
  const destination = await within(dialog).findByRole("button", { name: "Minha sessão" });
  expect(within(dialog).queryByText(/assista junto/i)).not.toBeInTheDocument();
  fireEvent.click(destination);
  expect(await within(dialog).findByRole("status")).toHaveTextContent("Spark adicionado à sequência Minha sessão.");
  expect(fetchMock).toHaveBeenCalledWith("/api/spark-rooms/seq/sparks/first/add-to-sequence/mine", expect.objectContaining({ method: "POST" }));
});

it("explica por que um Spark exclusivo de sequência privada não pode ser adicionado", async () => {
  const fetchMock = setupPlayer("id=seq", { ...room, publicSequence: false });
  fireEvent.click(await screen.findByRole("button", { name: "Mais opções do Spark" }));
  fireEvent.click(screen.getByRole("button", { name: "Adicionar à minha sequência" }));
  expect(screen.getByText("Este Spark é exclusivo de uma sequência privada.")).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/spark-rooms/destinations", expect.anything());
});

it("abre o Spark e destaca o comentário indicado na notificação", async () => {
  const fetchMock = setupPlayer("id=seq&spark=second&comment=recado");
  const commentsPanel = await screen.findByRole("region", { name: "Comentários do Spark" });
  expect(screen.getByLabelText("Segundo riff")).toBeInTheDocument();
  expect(await within(commentsPanel).findByText(/Este é o comentário da notificação/)).toHaveAttribute("aria-current", "true");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/spark-rooms/seq/sparks/second/comments?highlight=recado",
    expect.objectContaining({ cache: "no-store" }),
  );
});

it("permite que apenas o criador confirme e exclua uma sequência", async () => {
  const fetchMock = setupPlayer("id=seq&mine=1", { ...room, hostId: "viewer", isHost: true });
  const remove = await screen.findByRole("button", { name: "Excluir sequência" });
  fireEvent.click(remove);
  const dialog = screen.getByRole("dialog", { name: "Excluir sequência?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(fetchMock.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
  fireEvent.click(remove);
  fireEvent.click(within(screen.getByRole("dialog", { name: "Excluir sequência?" })).getByRole("button", { name: "Excluir" }));
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/sparks/sequencias?mine=1"));
  expect(fetchMock).toHaveBeenCalledWith("/api/spark-rooms/sequences/seq", expect.objectContaining({ method: "DELETE" }));
  expect(screen.queryByRole("button", { name: "Excluir sequência" })).not.toBeInTheDocument();
});

it("esconde a ação de exclusão de visitantes e colaboradores", async () => {
  setupPlayer();
  await screen.findByRole("link", { name: "Fechar sequência" });
  expect(screen.queryByRole("button", { name: "Excluir sequência" })).not.toBeInTheDocument();
});
