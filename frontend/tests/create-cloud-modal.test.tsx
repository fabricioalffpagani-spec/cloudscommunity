import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateCloudModal } from "../app/components/CreateCloudModal";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
});

afterEach(() => vi.unstubAllGlobals());

function continueWithTitle(title: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Título" }), {
    target: { value: title },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
}

describe("Cloud creation", () => {
  it("keeps the draft when navigating back and publishes without media", async () => {
    const onPublish = vi.fn().mockResolvedValue({ id: "cloud-1" });
    const onClose = vi.fn();
    const view = render(<CreateCloudModal onPublish={onPublish} onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: "Criar uma Cloud" });
    expect(screen.getByText("1 de 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Publicar Cloud" })).not.toBeInTheDocument();
    expect(view.container.querySelector('input[type="file"]')).toBeNull();

    continueWithTitle("  Qual filme te marcou?  ");
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(screen.getByText("2 de 2")).toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "30 min" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "2 h" }));
    fireEvent.click(screen.getByText("Adicionar descrição"));
    fireEvent.change(screen.getByRole("textbox", { name: "Descrição da Cloud" }), {
      target: { value: "  Vale de qualquer gênero.  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByRole("textbox", { name: "Título" })).toHaveValue("  Qual filme te marcou?  ");
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("button", { name: "2 h" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: "Descrição da Cloud" })).toHaveValue("  Vale de qualquer gênero.  ");
    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onPublish).toHaveBeenCalledExactlyOnceWith({
      title: "Qual filme te marcou?",
      category: "general",
      description: "Vale de qualquer gênero.",
      duration: "2h",
      visibility: "public",
      scheduledAt: undefined,
      invitedUserIds: undefined,
    });
  });

  it("inclui o Spark de origem na descrição editável da Cloud", async () => {
    const onPublish = vi.fn().mockResolvedValue({ id: "cloud-1" });
    const description = "https://cloudscommunity.com.br/sparks?spark=spark-1";
    render(<CreateCloudModal onPublish={onPublish} onClose={vi.fn()} initialDescription={description} />);
    continueWithTitle("Vamos conversar sobre o Spark");
    expect(screen.getByRole("textbox", { name: "Descrição da Cloud" })).toHaveValue(description);
    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({ description })));
  });

  it("preserves the publishing step and allows retry after a server error", async () => {
    const onPublish = vi.fn().mockRejectedValueOnce(new Error("Tente novamente."))
      .mockResolvedValueOnce({ id: "cloud-1" });
    const onClose = vi.fn();
    render(<CreateCloudModal onPublish={onPublish} onClose={onClose} />);
    continueWithTitle("Qual filme te marcou?");

    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tente novamente.");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onPublish).toHaveBeenCalledTimes(2);
  });

  it("requires a time for scheduled Clouds and sends private invitations", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (url) => Response.json(
      url === "/api/users/following"
        ? { users: [{ id: "follower-1", displayName: "Bia", username: "bia" }] }
        : { id: "conversation-1" },
    ));
    const onPublish = vi.fn().mockResolvedValue({ id: "cloud-1" });
    const onClose = vi.fn();
    render(<CreateCloudModal onPublish={onPublish} onClose={onClose} />);
    continueWithTitle("Sessão de cinema");
    fireEvent.click(screen.getByText("Agendamento e privacidade"));
    fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escolha a hora e os minutos");
    expect(onPublish).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Abrir agora" }));
    fireEvent.click(screen.getByRole("button", { name: "Privado" }));
    const follower = await screen.findByRole("checkbox", { name: "Bia @bia" });
    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Selecione ao menos um contato");
    fireEvent.click(follower);
    fireEvent.click(screen.getByRole("button", { name: "Publicar Cloud" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onPublish).toHaveBeenCalledWith(expect.objectContaining({
      visibility: "private",
      invitedUserIds: ["follower-1"],
    }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/direct-messages/conversations/conversation-1/link",
      expect.objectContaining({
        body: expect.stringContaining("/cloud/cloud-1?join=1"),
      }),
    );
  });
});
