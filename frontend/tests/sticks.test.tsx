import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SticksPage from "../app/sticks/page";
import { downloadFile, downloadPack, importSticker, stickerFile } from "../app/sticks/sticker-files";

const state = vi.hoisted(() => ({ query: "", replace: vi.fn(), user: { id: "ana", isGuest: false } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.query),
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ status: "authenticated", user: state.user }),
}));
vi.mock("../app/components/MobileAppChrome", () => ({
  MobileAppNav: () => <nav aria-label="Navegação móvel" />,
  useMobileFeedTabSwipe: () => ({}),
}));
vi.mock("../app/components/MobileProfileLink", () => ({
  MobileProfileLink: () => <a href="/profile">Meu perfil</a>,
}));
vi.mock("../app/sticks/sticker-files", () => ({
  importedStickers: async (file: File) => [file],
  importSticker: vi.fn(async () => "data:image/gif;base64,R0lGODlh"),
  stickerFile: vi.fn(async () => new File(["gif"], "figurinha.gif", { type: "image/gif" })),
  downloadFile: vi.fn(),
  downloadPack: vi.fn(),
}));

const sticker = { id: "s1", mediaUrl: "data:image/gif;base64,R0lGODlh" };
const pack = { id: "p1", title: "Gatinhos", description: "Um pacote para o chat", creator: "bia", isOwner: false, isPublic: true, stickers: [sticker] };

afterEach(() => { state.query = ""; state.user.isGuest = false; vi.clearAllMocks(); });

it("busca pacotes publicados e mantém o perfil no cabeçalho", async () => {
  state.query = "mobilePreview=1";
  const fetchMock = vi.fn(async (input: string) => {
    if (input === "/api/stickers") return Response.json({ stickers: [] });
    return Response.json({ packs: [{ ...pack, count: 1, coverUrl: sticker.mediaUrl }], nextOffset: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  expect(await screen.findByRole("link", { name: /Gatinhos/ })).toHaveAttribute("href", "/sticks?mobilePreview=1&pack=p1");
  expect(screen.getByRole("link", { name: "Meu perfil" })).toHaveAttribute("href", "/profile");
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar figurinhas e pacotes" }), { target: { value: "Gatinhos" } });
  fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/sticks?q=Gatinhos&previews=1", expect.anything()));
});

it("importa imagens para a biblioteca que os chats já usam e permite baixar a figurinha", async () => {
  let collection: typeof sticker[] = [];
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input === "/api/stickers" && init?.method === "POST") {
      collection = [sticker];
      return Response.json({ ok: true, sticker });
    }
    if (input === "/api/stickers") return Response.json({ stickers: collection });
    return Response.json({ packs: [], nextOffset: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  const file = new File(["gif"], "gato.gif", { type: "image/gif" });
  fireEvent.change(screen.getByLabelText("Importar figurinhas"), { target: { files: [file] } });
  expect(await screen.findByText("Figurinha importada.")).toBeInTheDocument();
  expect(importSticker).toHaveBeenCalledWith(file);
  expect(fetchMock).toHaveBeenCalledWith("/api/stickers", expect.objectContaining({ method: "POST", body: JSON.stringify({ mediaUrl: sticker.mediaUrl }) }));
  fireEvent.click(await screen.findByRole("button", { name: "Abrir figurinha 1" }));
  const dialog = screen.getByRole("dialog", { name: "Figurinha" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Baixar" }));
  await waitFor(() => expect(downloadFile).toHaveBeenCalled());
  expect(stickerFile).toHaveBeenCalledWith(sticker.mediaUrl, "figurinha-clouds");
});

it("abre o link do pacote, salva na coleção e exporta as imagens em ZIP", async () => {
  state.query = "pack=p1";
  const fetchMock = vi.fn(async (input: string) => {
    if (input === "/api/sticks/p1") return Response.json({ pack });
    if (input === "/api/sticks/p1/save") return Response.json({ count: 1 });
    return Response.json({ stickers: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Salvar pacote" }));
  expect(await screen.findByText("Pacote salvo na coleção.")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/sticks/p1/save", expect.objectContaining({ method: "POST" }));
  fireEvent.click(screen.getByRole("button", { name: "Baixar ZIP" }));
  await waitFor(() => expect(downloadPack).toHaveBeenCalledWith("Gatinhos", [sticker]));
  expect(screen.queryByRole("button", { name: "Excluir pacote" })).toBeNull();
});

it("cria pacote a partir das figurinhas selecionadas e exige escolha explícita para publicar", async () => {
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input === "/api/stickers") return Response.json({ stickers: [sticker] });
    if (init?.method === "POST") return Response.json({ id: "new" });
    return Response.json({ packs: [], nextOffset: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  fireEvent.click(screen.getByRole("button", { name: "Meus pacotes" }));
  fireEvent.click(screen.getByRole("button", { name: "Criar pacote" }));
  const editor = screen.getByRole("dialog", { name: "Criar pacote" });
  expect(within(editor).getByRole("checkbox", { name: "Publicar em Explorar" })).not.toBeChecked();
  fireEvent.change(within(editor).getByRole("textbox", { name: "Nome do pacote" }), { target: { value: "Meu pacote" } });
  fireEvent.click(await within(editor).findByRole("button", { name: "Figurinha 1" }));
  fireEvent.click(within(editor).getByRole("button", { name: "Salvar pacote" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/sticks", expect.objectContaining({
    method: "POST", body: JSON.stringify({ title: "Meu pacote", description: "", isPublic: false, stickerIds: ["s1"] }),
  })));
});

it("filtra por GIF e salva um pacote diretamente da grade mobile", async () => {
  state.query = "mobilePreview=1";
  const fetchMock = vi.fn(async (input: string) => {
    if (input === "/api/stickers") return Response.json({ stickers: [] });
    if (input === "/api/sticks/p1/save") return Response.json({ count: 1 });
    return Response.json({ packs: [{ ...pack, count: 2, previewIds: ["s1", "s2"] }], nextOffset: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  const link = await screen.findByRole("link", { name: /Gatinhos/ });
  expect([...link.querySelectorAll("img")].map((image) => image.getAttribute("src")))
    .toEqual(["/api/sticks/p1/preview/s1", "/api/sticks/p1/preview/s2"]);
  fireEvent.click(screen.getByRole("button", { name: "GIFs" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/sticks?q=&previews=1&gifs=1", expect.anything()));
  fireEvent.click(await screen.findByRole("button", { name: "Salvar pacote Gatinhos" }));
  expect(await screen.findByText("Pacote salvo na coleção.")).toBeInTheDocument();
});

it("exibe 300 figurinhas oficiais e salva um desenho no mesmo catálogo dos chats", async () => {
  const initialUrl = "/api/stickers/system/oficial-a-1?v=2";
  let saved = false;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/stickers/use") {
      saved = true;
      expect(init?.body).toBe(JSON.stringify({ mediaUrl: initialUrl }));
      return Response.json({ ok: true });
    }
    if (url === "/api/stickers") return Response.json({ stickers: saved ? [{ id: "saved-1", mediaUrl: initialUrl }] : [] });
    return Response.json({ packs: [], nextOffset: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<SticksPage />);
  fireEvent.click(screen.getByRole("button", { name: "Oficiais" }));
  expect(screen.getByText("300 figurinhas oficiais")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Tema das figurinhas" }), { target: { value: "a" } });
  expect(screen.getByText("28 figurinhas oficiais")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abrir Gato · Bom dia!" }));
  const dialog = screen.getByRole("dialog", { name: "Gato · Bom dia!" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Salvar na coleção" }));
  expect(await within(dialog).findByRole("button", { name: "Salva na coleção" })).toBeDisabled();
});
