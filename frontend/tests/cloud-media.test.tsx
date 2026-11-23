import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudMediaPreview } from "../app/components/CloudMediaPreview";
import { DesktopFeedComposer } from "../app/components/HomeSidePanels";
import {
  MAX_CLOUD_IMAGE_BYTES,
  MAX_CLOUD_VIDEO_BYTES,
  uploadCloudImage,
  uploadCloudMedia,
  validateCloudImageFile,
  validateCloudVideoFile,
} from "../app/lib/cloud-media";

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: routerPush }),
}));
vi.mock("../app/components/session-user", () => ({
  useSessionUser: () => ({
    user: { id: "u1", username: "ana", displayName: "Ana", isGuest: false },
  }),
  SessionUserAvatar: () => <span data-testid="avatar" />,
  UserAvatar: () => <span />,
  getSessionUserDisplayName: () => "Ana",
  getSessionUserHandle: () => "@ana",
}));

type FakeXhrRecord = {
  method: string;
  url: string;
  withCredentials: boolean;
  headers: Record<string, string>;
  body: unknown;
};

function installMockXhr(options: {
  status: number;
  progressSteps?: Array<{ loaded: number; total: number }>;
  triggerError?: boolean;
}) {
  const calls: FakeXhrRecord[] = [];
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

    send(body: unknown) {
      calls.push({
        method: this.method,
        url: this.url,
        withCredentials: this.withCredentials,
        headers: { ...this.headers },
        body,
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

      if (options.triggerError) {
        this.onerror?.();
        return;
      }

      this.status = options.status;
      this.onload?.();
    }
  }

  vi.stubGlobal("XMLHttpRequest", MockXMLHttpRequest);
  return calls;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  routerPush.mockReset();
});

describe("cloud media helpers & preview", () => {
  it("validates allowed image MIME types and 10 MB size limit", () => {
    const validFile = new File([new Uint8Array(1024)], "photo.webp", {
      type: "image/webp",
    });
    expect(validateCloudImageFile(validFile)).toBeNull();

    const gifFile = new File([new Uint8Array(512)], "anim.gif", {
      type: "image/gif",
    });
    expect(validateCloudImageFile(gifFile)).toMatch(/JPEG, PNG ou WebP/i);

    const emptyFile = new File([], "empty.png", { type: "image/png" });
    expect(validateCloudImageFile(emptyFile)).toMatch(/vazio/i);

    const oversized = new File(["x"], "huge.jpg", { type: "image/jpeg" });
    Object.defineProperty(oversized, "size", {
      value: MAX_CLOUD_IMAGE_BYTES + 1,
    });
    expect(validateCloudImageFile(oversized)).toMatch(/10 MB/i);
  });

  it("validates allowed video MIME type (MP4) and 100 MB size limit", () => {
    const validVideo = new File([new Uint8Array(4096)], "clip.mp4", {
      type: "video/mp4",
    });
    expect(validateCloudVideoFile(validVideo)).toBeNull();

    const webmVideo = new File([new Uint8Array(4096)], "clip.webm", {
      type: "video/webm",
    });
    expect(validateCloudVideoFile(webmVideo)).toMatch(/MP4/i);

    const oversizedVideo = new File(["x"], "huge.mp4", { type: "video/mp4" });
    Object.defineProperty(oversizedVideo, "size", {
      value: MAX_CLOUD_VIDEO_BYTES + 1,
    });
    expect(validateCloudVideoFile(oversizedVideo)).toMatch(/100 MB/i);
  });

  it("uploads image directly to R2 via XHR without cookies and reports progress", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "cloud.png", {
      type: "image/png",
    });
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mediaId: "media-123",
        uploadUrl:
          "https://acc.r2.cloudflarestorage.com/bucket/clouds/2026/11/abc.png?sig=1",
        publicUrl: "https://media.cloudscommunity.com.br/clouds/2026/11/abc.png",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const xhrCalls = installMockXhr({
      status: 200,
      progressSteps: [
        { loaded: 1, total: 3 },
        { loaded: 3, total: 3 },
      ],
    });
    const progressValues: number[] = [];

    const result = await uploadCloudImage(
      file,
      { width: 800, height: 600 },
      (pct) => progressValues.push(pct),
    );

    expect(result).toEqual({
      mediaId: "media-123",
      publicUrl: "https://media.cloudscommunity.com.br/clouds/2026/11/abc.png",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/clouds/media/presign",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({
          kind: "IMAGE",
          mimeType: "image/png",
          sizeBytes: 3,
          width: 800,
          height: 600,
        }),
      }),
    );
    expect(xhrCalls).toHaveLength(1);
    expect(xhrCalls[0]).toEqual({
      method: "PUT",
      url: "https://acc.r2.cloudflarestorage.com/bucket/clouds/2026/11/abc.png?sig=1",
      withCredentials: false,
      headers: { "Content-Type": "image/png" },
      body: file,
    });
    expect(progressValues).toContain(33);
    expect(progressValues[progressValues.length - 1]).toBe(100);
  });

  it("uploads MP4 video with durationMs metadata and progress reporting", async () => {
    const file = new File([new Uint8Array(100)], "clip.mp4", {
      type: "video/mp4",
    });
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mediaId: "video-456",
        uploadUrl:
          "https://acc.r2.cloudflarestorage.com/bucket/clouds/2026/11/clip.mp4?sig=2",
        publicUrl: "https://media.cloudscommunity.com.br/clouds/2026/11/clip.mp4",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const xhrCalls = installMockXhr({
      status: 200,
      progressSteps: [{ loaded: 45, total: 100 }],
    });
    const progressValues: number[] = [];

    const result = await uploadCloudMedia({
      file,
      kind: "VIDEO",
      metadata: { width: 1080, height: 1920, durationMs: 12_300 },
      onProgress: (pct) => progressValues.push(pct),
    });

    expect(result).toEqual({
      mediaId: "video-456",
      publicUrl: "https://media.cloudscommunity.com.br/clouds/2026/11/clip.mp4",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/clouds/media/presign",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          kind: "VIDEO",
          mimeType: "video/mp4",
          sizeBytes: 100,
          width: 1080,
          height: 1920,
          durationMs: 12_300,
        }),
      }),
    );
    expect(xhrCalls[0].headers).toEqual({ "Content-Type": "video/mp4" });
    expect(xhrCalls[0].withCredentials).toBe(false);
    expect(progressValues).toContain(45);
  });

  it("throws a clear error when R2 PUT fails without publishing", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "cloud.jpg", {
      type: "image/jpeg",
    });
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        mediaId: "media-123",
        uploadUrl:
          "https://acc.r2.cloudflarestorage.com/bucket/clouds/2026/11/abc.jpg",
        publicUrl: "https://media.cloudscommunity.com.br/clouds/2026/11/abc.jpg",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    installMockXhr({ status: 403 });

    await expect(uploadCloudImage(file)).rejects.toThrow(/armazenamento/i);
  });

  it("renders native lazy img for IMAGE and preload=metadata video player for VIDEO with contain framing", () => {
    const parentClick = vi.fn();
    const { container, rerender } = render(
      <div onClick={parentClick}>
        <CloudMediaPreview
          alt="Minha Cloud"
          media={{
            id: "m1",
            kind: "IMAGE",
            url: "https://media.cloudscommunity.com.br/clouds/2026/11/pic.webp",
            mimeType: "image/webp",
            sizeBytes: 12345,
            width: 1200,
            height: 675,
          }}
        />
      </div>,
    );

    const img = container.querySelector("img");
    expect(img).toBeTruthy();
    expect(img?.getAttribute("src")).toBe(
      "https://media.cloudscommunity.com.br/clouds/2026/11/pic.webp",
    );
    expect(img?.getAttribute("loading")).toBe("lazy");
    expect(img?.getAttribute("decoding")).toBe("async");
    expect(img?.className).toContain("object-contain");
    expect(img?.className).not.toContain("object-cover");
    const mediaBox = container.querySelector("[data-cloud-media]");
    expect(mediaBox?.className).toContain("bg-[#1C1D22]");

    fireEvent.click(screen.getByRole("button", { name: /Ampliar imagem/i }));
    expect(parentClick).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fechar imagem" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(
      <div onClick={parentClick}>
        <CloudMediaPreview
          alt="Meu Vídeo"
          media={{
            id: "m2",
            kind: "VIDEO",
            url: "https://media.cloudscommunity.com.br/clouds/2026/11/vid.mp4",
            mimeType: "video/mp4",
            sizeBytes: 99999,
            width: 720,
            height: 1280,
            durationMs: 8000,
          }}
        />
      </div>,
    );

    expect(container.querySelector("img")).toBeNull();
    const video = container.querySelector("video");
    expect(video).toBeTruthy();
    expect(video?.getAttribute("src")).toBe(
      "https://media.cloudscommunity.com.br/clouds/2026/11/vid.mp4",
    );
    expect(video?.getAttribute("preload")).not.toBe("auto");
    expect(video?.hasAttribute("controls")).toBe(true);
    expect(video?.className).toContain("object-contain");
    expect(video?.className).not.toContain("object-cover");

    fireEvent.click(video!);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("autoplays video progressively when scrolling into view, pauses when leaving, and shows a loading spinner when buffering or stalled", () => {
    type ObserverInstance = {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
      elements: Element[];
    };
    const observers: ObserverInstance[] = [];

    class MockIntersectionObserver {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
      elements: Element[] = [];

      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        this.callback = callback;
        this.options = options;
        observers.push(this);
      }

      observe(element: Element) {
        this.elements.push(element);
      }

      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    }

    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const playMock = vi.fn().mockResolvedValue(undefined);
    const pauseMock = vi.fn();

    const { container } = render(
      <CloudMediaPreview
        alt="Vídeo no feed"
        media={{
          id: "m-video-auto",
          kind: "VIDEO",
          url: "https://media.cloudscommunity.com.br/clouds/2026/11/auto.mp4",
          mimeType: "video/mp4",
          sizeBytes: 5_000_000,
          width: 1280,
          height: 720,
          durationMs: 15_000,
        }}
      />,
    );

    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video).toBeTruthy();
    // Before entering viewport, do not eagerly download the file
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.muted).toBe(true);

    let isPaused = true;
    let readyState = 0;
    Object.defineProperty(video, "paused", {
      configurable: true,
      get: () => isPaused,
    });
    Object.defineProperty(video, "readyState", {
      configurable: true,
      get: () => readyState,
    });
    video.play = (() => {
      isPaused = false;
      return playMock();
    }) as typeof video.play;
    video.pause = (() => {
      isPaused = true;
      pauseMock();
    }) as typeof video.pause;

    const playbackObserver = observers.find(
      (obs) => Array.isArray(obs.options?.threshold),
    );
    expect(playbackObserver).toBeTruthy();

    // Enter viewport (>= 50% visible): switches preload to metadata and starts playback with spinner while buffering
    fireEvent(video, new Event("loadstart"));
    act(() => {
      playbackObserver!.callback(
        [
          {
            isIntersecting: true,
            intersectionRatio: 0.75,
            target: playbackObserver!.elements[0],
          } as IntersectionObserverEntry,
        ],
        playbackObserver as unknown as IntersectionObserver,
      );
    });

    expect(playMock).toHaveBeenCalledTimes(1);
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(screen.getByTestId("cloud-video-loading")).toBeInTheDocument();

    // Once playback starts flowing, spinner hides
    readyState = 4;
    fireEvent.playing(video);
    expect(screen.queryByTestId("cloud-video-loading")).not.toBeInTheDocument();

    // If connection stalls mid-playback (waiting / stalled), circular spinner appears again
    readyState = 2;
    fireEvent.waiting(video);
    expect(screen.getByTestId("cloud-video-loading")).toBeInTheDocument();

    readyState = 4;
    fireEvent.playing(video);
    expect(screen.queryByTestId("cloud-video-loading")).not.toBeInTheDocument();

    readyState = 2;
    fireEvent.stalled(video);
    expect(screen.getByTestId("cloud-video-loading")).toBeInTheDocument();

    // Leave viewport: pauses automatically and hides loading spinner
    act(() => {
      playbackObserver!.callback(
        [
          {
            isIntersecting: false,
            intersectionRatio: 0,
            target: playbackObserver!.elements[0],
          } as IntersectionObserverEntry,
        ],
        playbackObserver as unknown as IntersectionObserver,
      );
    });

    expect(pauseMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("cloud-video-loading")).not.toBeInTheDocument();
  });

  it("enables both image and video buttons in DesktopFeedComposer", () => {
    const onPublish = vi.fn();
    const onPublishWithImage = vi.fn();
    const onPublishWithVideo = vi.fn();
    render(
      <DesktopFeedComposer
        onPublish={onPublish}
        onPublishWithImage={onPublishWithImage}
        onPublishWithVideo={onPublishWithVideo}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Anexar imagem" }));
    expect(onPublishWithImage).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Anexar vídeo" }));
    expect(onPublishWithVideo).toHaveBeenCalledTimes(1);
    expect(onPublish).not.toHaveBeenCalled();
  });
});
