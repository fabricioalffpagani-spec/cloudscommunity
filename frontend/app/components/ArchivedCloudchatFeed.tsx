"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestReadFeed, type ReadFeedPage } from "../lib/cloud-read-feed";
import { CloudchatRowContent } from "./CloudchatRowContent";

export function ArchivedCloudchatFeed({ mobilePreview }: { mobilePreview: boolean }) {
  const [page, setPage] = useState<ReadFeedPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(async (offset?: number) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(false);
    try {
      const result = await requestReadFeed({ offset, signal: controller.signal });
      if (controller.signal.aborted) return;
      setPage((current) => {
        if (offset === undefined || !current) return result;
        const existing = new Set(current.clouds.map(({ id }) => id));
        return { ...result, clouds: [...current.clouds, ...result.clouds.filter(({ id }) => !existing.has(id))] };
      });
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);

  const query = new URLSearchParams({ from: "cloudchats" });
  if (mobilePreview) query.set("mobilePreview", "1");
  return (
    <div role="region" className="cloud-feed-scroller px-3.5 pt-3 pb-[calc(88px+env(safe-area-inset-bottom))]" aria-label="Cloudchats encerrados">
      {page?.clouds.map((cloud) => {
        const { author } = cloud;
        return (
          <Link
            key={cloud.id}
            href={`/cloud/${encodeURIComponent(cloud.id)}/conversation?${query}`}
            className="mb-2 flex min-h-12 w-full items-center gap-3 py-1 pr-8 text-left"
          >
            <CloudchatRowContent
              title={cloud.title}
              author={{ ...author, displayName: author.name }}
              imageUrl={cloud.media?.kind === "IMAGE" ? cloud.media.url : undefined}
              detail={cloud.endedAt ? new Date(cloud.endedAt).toLocaleDateString("pt-BR") : "Encerrada"}
            />
          </Link>
        );
      })}
      {loading && <p role="status" className="py-4 text-center text-sm text-white/65">Carregando Clouds encerradas…</p>}
      {!loading && !error && page?.clouds.length === 0 && (
        <p className="py-8 text-center text-sm text-white/65">Nenhuma Cloud encerrada para ler agora.</p>
      )}
      {error && <p role="alert" className="py-3 text-center text-sm text-white/75">Não foi possível carregar as Clouds encerradas.</p>}
      {!loading && (error || (page && page.nextOffset !== null)) && (
        <button
          type="button"
          onClick={() => void load(page?.nextOffset ?? undefined)}
          className="mx-auto my-3 block rounded-full border border-white/20 px-4 py-2 text-sm text-white/85 hover:bg-white/10"
        >
          {error ? "Tentar novamente" : "Carregar mais"}
        </button>
      )}
    </div>
  );
}
