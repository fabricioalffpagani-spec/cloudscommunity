import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RoomReactions } from "../app/sparks/juntos/RoomReactions";

afterEach(() => vi.unstubAllGlobals());

it("envia a reação escolhida, exibe as de outros membros e remove as antigas", async () => {
  const now = Date.now();
  const local = { id: "aaaa", createdAt: new Date(now).toISOString(), emoji: "🔥" };
  const remote = { ...local, id: "bbbb", emoji: "👏" };
  const fetchMock = vi.fn().mockResolvedValue(Response.json(local));
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<RoomReactions roomId="sala" reactions={[]} now={now} />);
  fireEvent.click(screen.getByRole("button", { name: "Emojis" }));
  fireEvent.click(screen.getByRole("button", { name: "Fogo" }));
  const overlay = within(screen.getByTestId("floating-reactions"));
  await waitFor(() => expect(overlay.getByText("🔥")).toBeInTheDocument());
  expect(fetchMock).toHaveBeenCalledWith("/api/spark-rooms/sala/reactions", expect.objectContaining({
    method: "POST", body: JSON.stringify({ emoji: "🔥" }),
  }));
  view.rerender(<RoomReactions roomId="sala" reactions={[local, remote]} now={now + 3000} />);
  expect(overlay.getAllByText("🔥")).toHaveLength(1);
  expect(overlay.getByText("👏")).toBeInTheDocument();
  view.rerender(<RoomReactions roomId="sala" reactions={[local, remote]} now={now + 6000} />);
  expect(screen.getByTestId("floating-reactions")).toBeEmptyDOMElement();
});
