"use client";

import { useEffect, useState } from "react";

type SavedSticker = { id: string; mediaUrl: string };

export function useStickerPicker(visible: boolean, onLoad: (stickers: SavedSticker[]) => void) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    setState("loading");
    void fetch("/api/stickers", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const payload = await response.json() as { stickers?: SavedSticker[] };
        if (controller.signal.aborted) return;
        onLoad(payload.stickers ?? []);
        setState("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [visible, onLoad]);

  return state;
}
