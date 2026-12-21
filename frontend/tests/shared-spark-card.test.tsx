import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { sharedSparkLink, SharedSparkCard } from "../app/components/SharedSparkCard";

afterEach(() => vi.unstubAllGlobals());

it("converte o link em um cartão de vídeo que abre o Spark original", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({
    spark: { caption: "A melhor parte do show", author: { displayName: "Ana" }, media: { url: "https://media.example/spark.mp4" } },
  }));
  vi.stubGlobal("fetch", fetchMock);
  const link = sharedSparkLink(window.location.origin + "/sparks?spark=spark-1")!;
  const { container } = render(<SharedSparkCard link={link} compact />);
  expect(await screen.findByText("A melhor parte do show")).toBeVisible();
  expect(screen.getByRole("link", { name: /Spark fixado/ })).toHaveAttribute("href", "/sparks?spark=spark-1");
  expect(container.querySelector("video")).toHaveAttribute("src", "https://media.example/spark.mp4#t=0.1");
  expect(fetchMock).toHaveBeenCalledWith("/api/sparks/spark-1", expect.objectContaining({ cache: "no-store" }));
});

it("respeita acesso recusado e mantém links externos como links comuns", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  expect(sharedSparkLink("https://example.com/sparks?spark=spark-1")).toBeNull();
  expect(sharedSparkLink("/sparks")).toBeNull();
  const { container } = render(<SharedSparkCard link={sharedSparkLink("/sparks?spark=spark-1")!} />);
  expect(await screen.findByText("Spark indisponível")).toBeVisible();
  expect(container.querySelector("video")).toBeNull();
});
