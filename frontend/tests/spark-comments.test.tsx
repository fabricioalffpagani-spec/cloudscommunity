import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SparkComments } from "../app/sparks/spark-comments";

const original = { id: "comment", authorId: "bia", body: "Gostei do vídeo", author: { profile: { username: "bia" } }, likesCount: 2, likedByMe: false };
const reply = { id: "reply", authorId: "viewer", body: "Também gostei", author: { profile: { username: "ana" } }, replyTo: original, likesCount: 0, likedByMe: false };

it.each([undefined, "sequence"])("permite curtir, responder e denunciar um comentário (%s)", async (sequenceId) => {
  const endpoint = sequenceId ? "/api/spark-rooms/sequence/sparks/spark/comments" : "/api/sparks/spark/comments";
  let posted = false;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === endpoint + "/comment/like") {
      const liked = JSON.parse(String(init?.body)).liked === true;
      return Response.json({ ok: true, likesCount: liked ? 3 : 2, likedByMe: liked });
    }
    if (url === endpoint + "/comment/reports") return Response.json({ ok: true });
    if (url === endpoint && init?.method === "POST") { posted = true; return Response.json({ id: reply.id }); }
    return Response.json(posted ? [reply, original] : [original]);
  });
  vi.stubGlobal("fetch", fetchMock);
  const onComment = vi.fn();
  render(<SparkComments id="spark" sequenceId={sequenceId} canComment viewerId="viewer" close={vi.fn()} onComment={onComment} />);
  const comment = (await screen.findByText("Gostei do vídeo")).closest("li") as HTMLElement;
  fireEvent.click(within(comment).getByRole("button", { name: "Curtir comentário" }));
  const liked = await within(comment).findByRole("button", { name: "Remover curtida do comentário" });
  expect(liked).toHaveTextContent("3");
  fireEvent.click(liked);
  expect(await within(comment).findByRole("button", { name: "Curtir comentário" })).toHaveTextContent("2");
  fireEvent.click(within(comment).getByRole("button", { name: "Responder" }));
  expect(screen.getByText("Respondendo a @bia")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Comentário" }), { target: { value: "Também gostei" } });
  fireEvent.submit(screen.getByRole("textbox", { name: "Comentário" }).closest("form") as HTMLElement);
  const postedReply = (await screen.findByText("Também gostei")).closest("li") as HTMLElement;
  expect(within(postedReply).getByText("Em resposta a @bia")).toBeInTheDocument();
  expect(within(postedReply).queryByRole("button", { name: "Denunciar" })).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith(endpoint, expect.objectContaining({ body: JSON.stringify({ body: "Também gostei", replyToId: "comment" }) }));
  expect(onComment).toHaveBeenCalledOnce();
  fireEvent.click(within(comment).getByRole("button", { name: "Denunciar" }));
  const dialog = screen.getByRole("dialog", { name: "Denunciar comentário" });
  fireEvent.change(within(dialog).getByRole("combobox", { name: "Motivo da denúncia" }), { target: { value: "spam" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Enviar denúncia" }));
  expect(await within(dialog).findByText("Denúncia registrada.")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith(endpoint + "/comment/reports", expect.objectContaining({ body: JSON.stringify({ reason: "spam" }) }));
});

it("mostra comentários para visitantes e reserva as interações à conta", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([original])));
  render(<SparkComments id="spark" canComment={false} close={vi.fn()} onComment={vi.fn()} />);
  expect(await screen.findByText("Gostei do vídeo")).toBeInTheDocument();
  expect(screen.getByText("2 curtidas")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Curtir|Responder|Denunciar/ })).not.toBeInTheDocument();
});
