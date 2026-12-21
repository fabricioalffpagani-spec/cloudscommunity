"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ListSparksResponse, SparkItem } from "../lib/sparks";

export function ProfileSparks({ authorId, reposted = false }: { authorId?: string; reposted?: boolean }) {
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const playingVideo = useRef<HTMLVideoElement | null>(null);

  const load = useCallback(async (nextCursor?: string) => {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(false);
    const query = new URLSearchParams(authorId ? { authorId, limit: "8" } : { mine: "1", limit: "8" });
    if (reposted) query.set("reposted", "1");
    if (nextCursor) query.set("cursor", nextCursor);
    try {
      const response = await fetch(`/api/sparks?${query}`, { cache: "no-store", signal: controller.signal });
      const result = await response.json() as ListSparksResponse;
      if (!response.ok || !Array.isArray(result.sparks)) throw new Error();
      if (controller.signal.aborted) return;
      const page = result.sparks;
      setSparks((current) => {
        const ids = new Set(current.map(({ id }) => id));
        return nextCursor ? [...current, ...page.filter(({ id }) => !ids.has(id))] : page;
      });
      setCursor(result.nextCursor ?? null);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [authorId, reposted]);

  useEffect(() => {
    void load();
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [load]);

  return (
    <section aria-label={reposted ? "Sparks republicados" : "Sparks do perfil"} className="px-1.5 py-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {sparks.map((spark) => (
          <article key={spark.id} className="min-w-0">
            <video src={spark.media.url} controls playsInline preload="metadata" aria-label={spark.caption || "Spark do perfil"}
              className="aspect-[9/16] w-full rounded-lg border border-white/10 bg-black object-contain"
              onPlay={(event) => {
                const video = event.currentTarget;
                if (playingVideo.current !== video) playingVideo.current?.pause();
                playingVideo.current = video;
              }} />
            {reposted && <p className="mt-1 truncate text-sm text-violet-200">@{spark.author.username}</p>}
            {spark.caption && <p className="mt-1 break-words text-sm text-white/80">{spark.caption}</p>}
          </article>
        ))}
      </div>
      {loading && <p role="status" className="py-5 text-center text-sm text-white/65">Carregando Sparks…</p>}
      {!loading && !error && !sparks.length && <p className="py-6 text-center text-sm text-white/65">{reposted ? "Nenhum Spark republicado." : authorId ? "Nenhum Spark disponível neste perfil." : "Você ainda não publicou Sparks."}</p>}
      {error && <p role="alert" className="mt-3 text-center text-sm text-white/70">Não foi possível carregar os Sparks.</p>}
      {!loading && (cursor || error) && (
        <button type="button" onClick={() => void load(cursor ?? undefined)} className="mx-auto mt-4 block rounded-full border border-white/20 px-4 py-2 text-sm hover:bg-white/10">
          {error ? "Tentar novamente" : "Carregar mais"}
        </button>
      )}
    </section>
  );
}
