import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendSparkButton, type Destination } from "../app/sparks/juntos/SendSparkButton";

const room: Destination = {
  id: "room", title: "Sessão", hostName: "Ana", opensAt: "2099-10-01T18:00:00Z",
  perMember: 2, selectedIds: [],
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("enviar Spark para a sequência", () => {
  it("atualiza os botões da sala e confirma cada envio com o nome do host", async () => {
    const selected: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      selected.push(path.split("/").pop()!);
      return Response.json({ ok: true });
    }));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    function Library() {
      const [ids, setIds] = useState<string[]>([]);
      return ["a", "b", "c"].map(id => <SendSparkButton key={id} sparkId={id}
        rooms={[{ ...room, selectedIds: ids }]} refresh={async () => setIds([...selected])} />);
    }
    render(<Library />);
    fireEvent.click(screen.getAllByRole("button", { name: /2 Sparks restantes/ })[0]);
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Spark enviado para sala de Ana"));
    expect(screen.getByRole("button", { name: /Na sequência 1 Spark restante/ })).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: /Enviar para a sequência 1 Spark restante/ })[0]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: /0 Sparks restantes/ })).toHaveLength(3));
    expect(screen.getByRole("button", { name: /Enviar para a sequência/ })).toBeDisabled();
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it("mantém o saldo quando o servidor recusa o envio", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "A sala abriu." }, { status: 400 })));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<SendSparkButton sparkId="a" rooms={[room]} refresh={async () => {}} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("A sala abriu."));
    expect(screen.getByRole("button", { name: /2 Sparks restantes/ })).toBeEnabled();
  });
});
