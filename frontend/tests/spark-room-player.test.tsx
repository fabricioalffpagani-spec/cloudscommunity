import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Player, type Clip } from "../app/sparks/juntos/room-ui";

const clips: Clip[] = [
  {
    id: "one",
    liked: false, likes: 0, roomOnly: false,
    author: "Ana",
    caption: "Primeiro",
    mine: false,
    durationMs: 5000,
    url: "/one.mp4",
  },
  {
    id: "two",
    liked: false, likes: 0, roomOnly: true,
    author: "Beto",
    caption: "Segundo",
    mine: true,
    durationMs: 8000,
    url: "/two.mp4",
  },
];

describe("reprodução da sala", () => {
  it("identifica quem enviou o Spark com ou sem legenda e atualiza o nome na troca de vídeo", () => {
    const queue = [{ ...clips[0], caption: null }, clips[1]];
    const view = render(<Player clips={queue} elapsed={0} />);
    expect(screen.getByText("Enviado por Ana")).toBeInTheDocument();
    view.rerender(<Player clips={queue} elapsed={5000} />);
    expect(screen.getByText("Segundo")).toBeInTheDocument();
    expect(screen.getByText("Enviado por Beto")).toBeInTheDocument();
    expect(screen.queryByText("Enviado por Ana")).not.toBeInTheDocument();
  });

  it("alinha uma entrada tardia ao vídeo e ao trecho em exibição e encerra no fim da fila", () => {
    const view = render(<Player clips={clips} elapsed={7000} />);
    const video = view.container.querySelector("video")!;
    expect(video.getAttribute("src")).toBe("/two.mp4");
    Object.defineProperties(video, {
      readyState: { value: 1 },
      paused: { value: false },
    });
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(2);
    view.rerender(<Player clips={clips} elapsed={13000} />);
    expect(screen.getByText(/A sequência terminou/)).toBeInTheDocument();
  });
});
