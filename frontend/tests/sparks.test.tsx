import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SparksPage from "../app/sparks/page";
import { CreateSparkForm } from "../app/components/CreateSparkModal";
import {
  MAX_SPARK_VIDEO_BYTES,
  formatClipTime,
  formatSparkHandle,
  inspectSparkVideo,
  publishSpark,
  validateSparkVideoFile,
  validateSparkVideoMetadata,
} from "../app/lib/sparks";
import { clampTrimWindow } from "../app/lib/spark-video-trimmer";
import { SparkVideoTrimmer } from "../app/components/SparkVideoTrimmer";
import * as cloudMedia from "../app/lib/cloud-media";
import * as trimmerLib from "../app/lib/spark-video-trimmer";

const sessionState = vi.hoisted(() => ({
  sparkSearch: "",
  user: {
    id: "user-1",
    username: "@ana",
    displayName: "Ana",
    avatarUrl: null as string | null,
    isGuest: false,
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/sparks",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(sessionState.sparkSearch),
}));

vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({ user: sessionState.user }),
  SessionUserAvatar: () => <span data-testid="session-avatar" />,
  UserAvatar: () => <span data-testid="spark-author-avatar" />,
}));

vi.mock("../app/components/MobileAppChrome", async (importOriginal) => ({
  ...await importOriginal<typeof import("../app/components/MobileAppChrome")>(),
  MobileAppNav: () => <nav aria-label="Navegação móvel" />,
}));

vi.mock("../app/components/GuestCloudSignupModal", () => ({
  GuestCloudSignupModal: () => <div role="dialog">Entrar</div>,
}));

function installMockXhr(options: {
  status: number;
  progressSteps?: Array<{ loaded: number; total: number }>;
}) {
  const calls: Array<{
    method: string;
    url: string;
    withCredentials: boolean;
    headers: Record<string, string>;
  }> = [];

  class MockXMLHttpRequest {
    method = "";
    url = "";
    withCredentials = true;
    status = 0;
    headers: Record<string, string> = {};
    upload: {
      onprogress: ((event: ProgressEvent) => void) | null;
    } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;

    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }

    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }

    send() {
      calls.push({
        method: this.method,
        url: this.url,
        withCredentials: this.withCredentials,
        headers: { ...this.headers },
      });
      if (options.progressSteps && this.upload.onprogress) {
        for (const step of options.progressSteps) {
          this.upload.onprogress({
            lengthComputable: true,
            loaded: step.loaded,
            total: step.total,
          } as ProgressEvent);
        }
      }
      this.status = options.status;
      this.onload?.();
    }
  }

  vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);
  return calls;
}

const sparkItem = {
  id: "spark-1",
  caption: "Spark vertical incrível",
  createdAt: "2026-11-22T15:00:00.000Z",
  author: {
    id: "user-1",
    username: "@ana",
    displayName: "Ana Paula",
    avatarUrl: null,
  },
  media: {
    id: "sm-1",
    url: "https://media.cloudscommunity.com.br/sparks/2026/11/v.mp4",
    mimeType: "video/mp4",
    sizeBytes: 5_000_000,
    width: 1080,
    height: 1920,
    durationMs: 18_000,
  },
  hypesCount: 2,
  commentsCount: 7,
  sharesCount: 4,
  isHypedByMe: false,
};

afterEach(() => {
  sessionState.sparkSearch = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Sparks helpers, creation & feed", () => {
  it("abre os comentários como painel do vídeo e volta o foco ao fechar", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/spark-rooms/destinations") return Response.json([]);
      if (url === "/api/sparks/spark-1/comments") return Response.json([
        { id: "comment", body: "Gostei do vídeo!", author: { profile: { username: "bia" } } },
      ]);
      return Response.json({ ok: true, sparks: [sparkItem], nextCursor: null });
    }));
    render(<SparksPage />);

    const trigger = await screen.findByRole("button", { name: "Comentários do Spark" });
    trigger.focus();
    fireEvent.click(trigger);
    const panel = await screen.findByRole("region", { name: "Comentários do Spark" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await within(panel).findByText(/Gostei do vídeo!/)).toBeInTheDocument();
    fireEvent.keyDown(within(panel).getByRole("button", { name: "Fechar" }), { key: "Escape" });
    expect(panel).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("mostra a seta somente no fluxo de criação e adiciona o vídeo ao destino confirmado", async () => {
    const spark = { ...sparkItem, author: { ...sparkItem.author, id: "other" } };
    let selected = false;
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/api/spark-rooms/destinations") {
        return Response.json([{
          id: "nova", hostId: "user-1", hostName: "Ana", perMember: 30,
          expiresAt: "2099-12-14T00:00:00Z", selectedIds: selected ? [spark.id] : [],
        }]);
      }
      if (url === "/api/spark-rooms/nova/queue/spark-1" && options?.method === "POST") {
        selected = true;
        return Response.json({ ok: true });
      }
      return Response.json({ ok: true, sparks: [spark], nextCursor: null });
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "alert").mockImplementation(() => undefined);
    const { rerender } = render(<SparksPage />);
    await screen.findByRole("article");
    expect(screen.queryByRole("button", { name: "Adicionar à sequência" })).not.toBeInTheDocument();

    sessionState.sparkSearch = "sequence=nova";
    rerender(<SparksPage />);
    const add = await screen.findByRole("button", { name: "Adicionar à sequência" });
    expect(add).toHaveAccessibleDescription("30 Sparks restantes");
    fireEvent.click(add);
    const added = await screen.findByRole("button", { name: "Adicionado à sequência" });
    expect(added).toBeDisabled();
    expect(added).toHaveAccessibleDescription("29 Sparks restantes");
    expect(screen.getByRole("link", { name: "Concluir sequência" })).toHaveAttribute("href", "/sparks/sequencias?id=nova");
  });

  it("opens the notified Spark first even when it is missing from the feed page", async () => {
    sessionState.sparkSearch = "spark=linked";
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/spark-rooms/destinations") return Response.json([]);
      if (url === "/api/sparks/linked") {
        return Response.json({ ok: true, spark: { ...sparkItem, id: "linked", caption: "Spark da notificação" } });
      }
      return Response.json({ ok: true, sparks: [sparkItem], nextCursor: null });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SparksPage />);
    await screen.findAllByText("Spark da notificação");
    expect(screen.getAllByRole("article").map((card) => card.getAttribute("data-spark-id"))).toEqual(["linked", sparkItem.id]);
  });
  it("normalizes usernames without duplicate @", () => {
    expect(formatSparkHandle("ana")).toBe("@ana");
    expect(formatSparkHandle("@ana")).toBe("@ana");
    expect(formatSparkHandle("@@ana")).toBe("@ana");
  });

  it("validates MP4 file format, 100 MB limit, <= 60.5s duration and accepts multiple aspect ratios", () => {
    const mp4 = new File([new Uint8Array(1024)], "spark.mp4", {
      type: "video/mp4",
    });
    expect(validateSparkVideoFile(mp4)).toBeNull();

    const webm = new File([new Uint8Array(1024)], "spark.webm", {
      type: "video/webm",
    });
    expect(validateSparkVideoFile(webm)).toMatch(/MP4/i);

    const oversized = new File(["x"], "huge.mp4", { type: "video/mp4" });
    Object.defineProperty(oversized, "size", {
      value: MAX_SPARK_VIDEO_BYTES + 1,
    });
    expect(validateSparkVideoFile(oversized)).toMatch(/100 MB/i);

    expect(
      validateSparkVideoMetadata({
        width: 1080,
        height: 1920,
        durationMs: 45_000,
      }),
    ).toBeNull();

    // 16:9 horizontal & 1:1 square are accepted and letterboxed in the 9:16 player
    expect(
      validateSparkVideoMetadata({
        width: 1920,
        height: 1080,
        durationMs: 15_000,
      }),
    ).toBeNull();

    expect(
      validateSparkVideoMetadata({
        width: 1080,
        height: 1080,
        durationMs: 15_000,
      }),
    ).toBeNull();

    expect(
      validateSparkVideoMetadata({
        width: 0,
        height: 1080,
        durationMs: 15_000,
      }),
    ).toMatch(/dimensões/i);

    expect(
      validateSparkVideoMetadata({
        width: 1080,
        height: 1920,
        durationMs: 65_000,
      }),
    ).toMatch(/1 minuto|60 segundos/i);
  });

  it("uploads Spark MP4 directly to R2 via XHR without cookies and calls POST /api/sparks", async () => {
    const file = new File([new Uint8Array(200)], "clip.mp4", {
      type: "video/mp4",
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          mediaId: "spark-media-1",
          uploadUrl:
            "https://acc.r2.cloudflarestorage.com/bucket/sparks/2026/11/clip.mp4?sig=1",
          publicUrl:
            "https://media.cloudscommunity.com.br/sparks/2026/11/clip.mp4",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          spark: {
            id: "spark-1",
            caption: "Primeiro Spark",
            createdAt: "2026-11-22T15:00:00.000Z",
            author: {
              id: "user-1",
              username: "ana",
              displayName: "Ana",
              avatarUrl: null,
            },
            media: {
              id: "spark-media-1",
              url: "https://media.cloudscommunity.com.br/sparks/2026/11/clip.mp4",
              mimeType: "video/mp4",
              sizeBytes: 200,
              width: 1080,
              height: 1920,
              durationMs: 15_000,
            },
            hypesCount: 0,
            isHypedByMe: false,
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const xhrCalls = installMockXhr({
      status: 200,
      progressSteps: [{ loaded: 100, total: 200 }],
    });
    const progress: number[] = [];

    const created = await publishSpark({
      file,
      metadata: { width: 1080, height: 1920, durationMs: 15_000 },
      caption: "  Primeiro Spark  ",
      onUploadProgress: (pct) => progress.push(pct),
    });

    expect(created.id).toBe("spark-1");
    expect(xhrCalls).toHaveLength(1);
    expect(xhrCalls[0].method).toBe("PUT");
    expect(xhrCalls[0].withCredentials).toBe(false);
    expect(xhrCalls[0].headers).toEqual({ "Content-Type": "video/mp4" });
    expect(progress).toContain(50);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/sparks/media/presign",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/sparks",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          mediaId: "spark-media-1",
          caption: "Primeiro Spark",
        }),
      }),
    );
  });

  it("blocks non-MP4 file in CreateSparkForm with an alert while preserving caption", async () => {
    const onPublished = vi.fn();
    render(<CreateSparkForm onPublished={onPublished} />);

    const captionInput = screen.getByLabelText(/Legenda/i);
    fireEvent.change(captionInput, { target: { value: "Minha legenda" } });

    const input = screen.getByTestId("spark-video-input");
    const badFile = new File([new Uint8Array(100)], "clip.webm", {
      type: "video/webm",
    });
    fireEvent.change(input, { target: { files: [badFile] } });

    expect(await screen.findByRole("alert")).toHaveTextContent(/MP4/i);
    expect(captionInput).toHaveValue("Minha legenda");
    expect(onPublished).not.toHaveBeenCalled();
  });

  it("likes a Spark with two video taps and keeps deletion in the creator's options", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          sparks: [sparkItem],
          nextCursor: null,
          hasMore: false,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, hyped: true, hypesCount: 3 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      });

    vi.stubGlobal("fetch", (url: string, ...args: unknown[]) => {
      if (url === "/api/sparks/spark-1/engagement") return Promise.resolve(Response.json({ reposted: false, interested: false, cloudId: null, closed: false }));
      return url === "/api/spark-rooms/destinations"
        ? Promise.resolve(Response.json([{ id: "room-1", title: "Sessão", hostName: "Bia", opensAt: "2099-01-01T19:00:00Z", perMember: 2, selectedIds: [] }]))
        : fetchMock(url, ...args);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const { container } = render(<SparksPage />);

    expect(
      (await screen.findAllByText("Spark vertical incrível")).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("@ana").length).toBeGreaterThan(0);
    expect(screen.queryByText("@@ana")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /2 Sparks restantes/ }).length).toBeGreaterThan(0);
    expect(screen.getByTestId("spark-desktop-meta")).toHaveTextContent(
      "Spark vertical incrível",
    );

    expect(
      screen.queryByRole("button", { name: /^Publicar Spark$/i }),
    ).not.toBeInTheDocument();

    const video = container.querySelector("video");
    expect(video).toBeTruthy();
    expect(video?.getAttribute("preload")).toBe("metadata");
    expect(video?.hasAttribute("loop")).toBe(true);
    expect(video?.className).toContain("object-cover");
    expect(video?.className).toContain("md:object-contain");
    expect(video?.parentElement?.className).toContain("bg-[#1C1D22]");

    const like = screen.getByRole("button", { name: "Curtir Spark" });
    expect(like).toHaveTextContent(/^2$/);
    expect(screen.getByRole("button", { name: "Comentários do Spark" })).toHaveTextContent(/^7$/);
    expect(within(screen.getByRole("article")).queryByRole("link", { name: "Sequências" })).not.toBeInTheDocument();
    fireEvent.click(video!);
    fireEvent.click(video!);
    const liked = await screen.findByRole("button", { name: "Remover curtida" });
    await waitFor(() => expect(liked).toBeEnabled());
    expect(liked).toHaveTextContent(/^3$/);
    expect(liked.querySelector("svg")).toHaveAttribute("fill", "currentColor");
    expect(liked).toHaveClass("text-red-500");
    fireEvent.doubleClick(video!);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/sparks/spark-1/hype")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/sparks/spark-1/hype", expect.objectContaining({
      body: JSON.stringify({ liked: true }),
    }));

    expect(screen.queryByRole("button", { name: "Excluir Spark" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mais opções do Spark" }));
    expect(screen.queryByRole("button", { name: "Denunciar Spark" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir Spark" }));

    expect(
      await screen.findByText("Nenhum Spark publicado ainda"),
    ).toBeInTheDocument();
  });

  it("coloca curtir no topo e permite republicar e abrir a conversa do Spark", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/sparks/spark-1/engagement") return Response.json({ reposted: false, interested: false, cloudId: null, closed: false });
      if (url === "/api/sparks/spark-1/repost") return Response.json({ reposted: true });
      if (url === "/api/sparks/spark-1/discuss") return Response.json({ interested: true, cloudId: "cloud-1", closed: false });
      return Response.json({ ok: true, sparks: [sparkItem] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SparksPage />);
    const like = await screen.findByRole("button", { name: "Curtir Spark" });
    expect(like.parentElement?.firstElementChild).toBe(like);
    fireEvent.click(screen.getByRole("button", { name: "Republicar Spark" }));
    expect(await screen.findByRole("button", { name: "Remover republicação" })).toHaveAttribute("aria-pressed", "true");
    const meta = within(screen.getByTestId("spark-desktop-meta"));
    fireEvent.click(meta.getByRole("button", { name: "Eu conversaria sobre isso" }));
    expect(await meta.findByRole("link", { name: "Abrir Cloudchat" })).toHaveAttribute("href", "/cloud/cloud-1?join=1");
    expect(fetchMock).toHaveBeenCalledWith("/api/sparks/spark-1/discuss", expect.objectContaining({ method: "POST" }));
  });

  it("mostra que o interesse foi registrado ao aguardar outra pessoa", async () => {
    let interested = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/sparks/spark-1/engagement") return Response.json({ reposted: false, interested, cloudId: null, closed: false });
      if (url === "/api/sparks/spark-1/discuss") {
        interested = true;
        return Response.json({ interested, cloudId: null, closed: false });
      }
      return Response.json({ ok: true, sparks: [sparkItem] });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SparksPage />);
    const meta = within(await screen.findByTestId("spark-desktop-meta"));
    fireEvent.click(meta.getByRole("button", { name: "Eu conversaria sobre isso" }));
    expect(await meta.findByRole("button", { name: "Interesse registrado" })).toBeDisabled();
    expect(meta.getByRole("status")).toHaveTextContent("A Cloud abre quando outra pessoa");
  });

  it("shares with Messages contacts and externally without counting clicks, and keeps reporting", async () => {
    const viewerSpark = { ...sparkItem, author: { ...sparkItem.author, id: "another-author" } };
    const fetchMock = vi.fn(async (url: string, _options?: RequestInit) => {
      if (url === "/api/spark-rooms/destinations") return Response.json([]);
      if (url === "/api/direct-messages/conversations" && _options?.method === "POST") return Response.json({ conversation: { id: "dm-1" } });
      if (url === "/api/direct-messages/conversations") return Response.json({ conversations: [
        { participantOneId: "user-1", participantTwoId: "bia", participant: { id: "bia", username: "bia", displayName: "Bia do Messages", avatarUrl: null } },
        { participantOneId: "user-1", participantTwoId: "blocked", blockedByMe: true, participant: { id: "blocked", username: "blocked", displayName: "Contato bloqueado", avatarUrl: null } },
      ] });
      if (url === "/api/users/following?compact=1") return Response.json({ users: [
        { id: "friend", username: "friend", displayName: "Contato seguido", avatarUrl: null },
        { id: "blocked", username: "blocked", displayName: "Contato bloqueado", avatarUrl: null },
      ] });
      if (url === "/api/sparks/sharing-clouds") return Response.json({ clouds: [{ id: "cloud-1", title: "Cloud de música" }] });
      if (url === "/api/clouds/cloud-1/messages") return Response.json({ ok: true });
      if (url === "/api/direct-messages/conversations/dm-1/link") return Response.json({ ok: true });
      if (url === "/api/sparks/spark-1/reports") return Response.json({ ok: true });
      return Response.json({ ok: true, sparks: [viewerSpark] });
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const nativeShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { ...navigator, share: nativeShare, clipboard: { writeText } });
    render(<SparksPage />);

    const share = await screen.findByRole("button", { name: "Compartilhar Spark" });
    expect(share.textContent).toBe("");
    expect(screen.queryByRole("link", { name: "Criar Cloud sobre este Spark" })).not.toBeInTheDocument();
    fireEvent.click(share);
    expect(await screen.findByText("Bia do Messages")).toBeInTheDocument();
    expect(screen.queryByText("Contato bloqueado")).not.toBeInTheDocument();
    expect(screen.getByText("Contato seguido")).toBeInTheDocument();
    const recipient = screen.getByText("Bia do Messages").parentElement?.parentElement as HTMLElement;
    fireEvent.click(within(recipient).getByRole("button", { name: "Encaminhar" }));
    expect(await screen.findByRole("button", { name: "Enviado" })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledWith("/api/direct-messages/conversations/dm-1/link", expect.objectContaining({
      method: "POST", body: expect.stringContaining("/sparks?spark=spark-1"),
    }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar a um Cloudchat" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cloud de música" }));
    expect(await screen.findByRole("button", { name: "Enviado · Cloud de música" })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledWith("/api/clouds/cloud-1/messages", expect.objectContaining({
      method: "POST", body: expect.stringContaining("/sparks?spark=spark-1"),
    }));
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar com…" }));
    await waitFor(() => expect(nativeShare).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining("/sparks?spark=spark-1"),
    })));
    fireEvent.click(screen.getAllByRole("button", { name: "Copiar link" })[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith("/share"))).toBe(false);
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/sparks?spark=spark-1`);

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByRole("button", { name: "Mais opções do Spark" }));
    expect(screen.queryByRole("button", { name: "Excluir Spark" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Denunciar Spark" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Motivo da denúncia" }), { target: { value: "spam" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar denúncia" }));
    expect(await screen.findByText("Denúncia registrada.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/sparks/spark-1/reports", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ reason: "spam" }),
    }));
  });

  it("clamps trim window strictly between 1s and 60s and formats clip times", () => {
    expect(formatClipTime(0)).toBe("00:00");
    expect(formatClipTime(65)).toBe("01:05");

    // Trying to stretch end > 60s from start pulls start forward
    expect(clampTrimWindow(0, 80, 120, "end")).toEqual({
      startSeconds: 20,
      endSeconds: 80,
    });

    // Trying to pull start > 60s before end pulls end backward
    expect(clampTrimWindow(10, 95, 120, "start")).toEqual({
      startSeconds: 10,
      endSeconds: 70,
    });

    // Trying to shrink below 1s enforces minimum 1s
    expect(clampTrimWindow(30, 30.2, 120, "end")).toEqual({
      startSeconds: 29.2,
      endSeconds: 30.2,
    });
  });

  it("routes MP4 > 60s to needsTrim=true regardless of aspect ratio, and <=60s to needsTrim=false", async () => {
    const file = new File([new Uint8Array(1024)], "clip.mp4", {
      type: "video/mp4",
    });

    vi.spyOn(cloudMedia, "readVideoMetadata").mockResolvedValueOnce({
      width: 1080,
      height: 1920,
      durationMs: 95_000,
    });
    const longVertical = await inspectSparkVideo(file);
    expect(longVertical.error).toBeUndefined();
    expect(longVertical.needsTrim).toBe(true);

    vi.spyOn(cloudMedia, "readVideoMetadata").mockResolvedValueOnce({
      width: 1080,
      height: 1920,
      durationMs: 42_000,
    });
    const shortVertical = await inspectSparkVideo(file);
    expect(shortVertical.error).toBeUndefined();
    expect(shortVertical.needsTrim).toBe(false);

    vi.spyOn(cloudMedia, "readVideoMetadata").mockResolvedValueOnce({
      width: 1920,
      height: 1080,
      durationMs: 95_000,
    });
    const longHorizontal = await inspectSparkVideo(file);
    expect(longHorizontal.error).toBeUndefined();
    expect(longHorizontal.needsTrim).toBe(true);
  });

  it("loops preview inside selected interval in SparkVideoTrimmer and confirms trimmed clip", async () => {
    const sourceFile = new File([new Uint8Array(4096)], "long.mp4", {
      type: "video/mp4",
    });
    const trimmedFile = new File([new Uint8Array(1024)], "long-recorte.mp4", {
      type: "video/mp4",
    });
    const trimSpy = vi
      .spyOn(trimmerLib, "trimSparkVideo")
      .mockResolvedValueOnce(trimmedFile);
    vi.spyOn(cloudMedia, "readVideoMetadata").mockResolvedValueOnce({
      width: 1080,
      height: 1920,
      durationMs: 45_000,
    });

    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { container } = render(
      <SparkVideoTrimmer
        file={sourceFile}
        sourceUrl="blob:source"
        sourceMetadata={{ width: 1080, height: 1920, durationMs: 120_000 }}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByTestId("trim-duration-label")).toHaveTextContent(
      "Duração: 60s / máx. 60s",
    );

    // Adjust start to 20s and end to 65s (45s window)
    fireEvent.change(screen.getByLabelText("Início"), {
      target: { value: "20" },
    });
    fireEvent.change(screen.getByLabelText("Fim"), {
      target: { value: "65" },
    });
    expect(screen.getByTestId("trim-duration-label")).toHaveTextContent(
      "Duração: 45s / máx. 60s",
    );

    // Verify looping at endSeconds back to startSeconds
    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      writable: true,
      value: 65,
    });
    fireEvent.timeUpdate(video);
    expect(video.currentTime).toBe(20);

    // Confirm trim
    fireEvent.click(screen.getByRole("button", { name: "Confirmar trecho" }));

    await waitFor(() => {
      expect(trimSpy).toHaveBeenCalledWith(
        sourceFile,
        20,
        65,
        expect.any(Function),
      );
      expect(onConfirm).toHaveBeenCalledWith({
        trimmedFile,
        metadata: { width: 1080, height: 1920, durationMs: 45_000 },
        startSeconds: 20,
        endSeconds: 65,
      });
    });
  });
});
