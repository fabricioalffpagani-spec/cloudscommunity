"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PlayIcon } from "./ui-icons";

export function sharedSparkLink(value: string | null | undefined) {
  if (!value || typeof window === "undefined") return null;
  try {
    const url = new URL(value.trim(), window.location.origin);
    if (url.origin !== window.location.origin || /\s/.test(value.trim())) return null;
    const sparkId = url.searchParams.get("spark");
    if (!sparkId || !/^[a-zA-Z0-9-]+$/.test(sparkId)) return null;
    if (url.pathname === "/sparks") {
      return { href: "/sparks?spark=" + sparkId, endpoint: "/api/sparks/" + sparkId, sparkId, room: false };
    }
    const roomId = url.pathname === "/sparks/sequencias" ? url.searchParams.get("id")
      : url.pathname === "/sparks/juntos" ? url.searchParams.get("room") : null;
    if (!roomId || !/^[a-zA-Z0-9-]+$/.test(roomId)) return null;
    const query = new URLSearchParams({ [url.pathname.endsWith("juntos") ? "room" : "id"]: roomId, spark: sparkId });
    return { href: url.pathname + "?" + query, endpoint: "/api/spark-rooms/" + roomId, sparkId, room: true };
  } catch {
    return null;
  }
}

type Preview = { url: string; caption?: string | null; author?: string };

export function SharedSparkCard({ link, compact = false }: { link: NonNullable<ReturnType<typeof sharedSparkLink>>; compact?: boolean }) {
  const { endpoint, sparkId, room, href } = link;
  const [result, setResult] = useState<{ href: string; preview: Preview | null }>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (!response.ok) return null;
      const payload = await response.json();
      if (room) {
        return (payload.queue as (Preview & { id: string })[] | undefined)?.find((clip) => clip.id === sparkId) ?? null;
      }
      const spark = payload.spark;
      return spark?.media?.url ? { url: spark.media.url, caption: spark.caption, author: spark.author?.displayName } : null;
    }).catch(() => null).then((preview) => {
      if (!controller.signal.aborted) setResult({ href, preview });
    });
    return () => controller.abort();
  }, [endpoint, sparkId, room, href]);
  const preview = result?.href === href ? result.preview : null;
  const unavailable = result?.href === href && !preview;
  return <Link href={href} className={"flex w-full max-w-[18rem] min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-white/15 bg-[#17131f] p-2 text-white hover:border-purple-400 " + (compact ? "min-h-12" : "min-w-[10rem]")}>
    <span className={"relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-violet-950 text-white " + (compact ? "h-11 w-9" : "h-24 w-16")}>
      {preview?.url && <video aria-hidden="true" tabIndex={-1} muted playsInline preload="metadata" className="absolute inset-0 size-full object-cover" src={preview.url + "#t=0.1"} />}
      <span className="relative rounded-full bg-black/65 p-1.5"><PlayIcon s={15} /></span>
    </span>
    <span className="min-w-0 text-left">
      <span className="block text-xs font-semibold text-violet-300">{compact ? "Spark fixado" : "Spark compartilhado"}</span>
      <span className="line-clamp-2 text-sm font-semibold">{preview?.caption || preview?.author || (unavailable ? "Spark indisponível" : "Assistir Spark")}</span>
      {preview?.caption && preview.author && <span className="block truncate text-xs text-white/65">{preview.author}</span>}
    </span>
  </Link>;
}
