"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CloudScope } from "./CloudScopeTabs";
import { requestReadFeed, type ReadFeedPage } from "../lib/cloud-read-feed";
import { MobileCloudchatCard } from "./MobileCloudchatCard";
import { ReadFeed, type ReadCloud } from "./ReadFeed";
import { CloudParticipantsSheet } from "./CloudParticipantsSheet";

export function ArchivedCloudchatFeed({ mobilePreview, desktop = false, scope = "for-you", initialCloudId, currentUserId }: {
  mobilePreview: boolean;
  desktop?: boolean;
  scope?: CloudScope;
  initialCloudId?: string | null;
  currentUserId?: string;
}) {
  const [page, setPage] = useState<ReadFeedPage | null>(null);
  const [people, setPeople] = useState<ReadCloud | null>(null);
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
      const result = await requestReadFeed({ scope, offset, signal: controller.signal });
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
  }, [scope]);

  useEffect(() => {
    void load();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load]);

  const query = new URLSearchParams({ from: "cloudchats" });
  if (mobilePreview) query.set("mobilePreview", "1");
  if (scope === "following") query.set("scope", scope);
  const rowHref = (id: string) => `/cloud/${encodeURIComponent(id)}/conversation?${query}`;

  const deleteCloud = async (id: string) => {
    const response = await fetch(`/api/clouds/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      throw new Error(payload?.message ?? "Não foi possível excluir a cloud.");
    }
    setPage((current) => {
      if (!current || !current.clouds.some((cloud) => cloud.id === id)) return current;
      return {
        clouds: current.clouds.filter((cloud) => cloud.id !== id),
        nextOffset: current.nextOffset === null ? null : Math.max(0, current.nextOffset - 1),
      };
    });
  };

  return (
    <div role="region" className={desktop ? "flex min-h-0 min-w-0 flex-1 flex-col" : "cloud-feed-scroller px-3.5 pt-3 pb-[calc(88px+env(safe-area-inset-bottom))]"} aria-label="Cloudchats encerrados">
      {desktop ? (page?.clouds.length ? <ReadFeed
        rowHref={rowHref}
        clouds={page.clouds}
        scope={scope}
        initialCloudId={initialCloudId}
        currentUserId={currentUserId}
        onDelete={deleteCloud}
        onEdited={(updated) => setPage((current) => current && ({
          ...current,
          clouds: current.clouds.map((cloud) => cloud.id === updated.id ? { ...cloud, ...updated } : cloud),
        }))}
      /> : null) : page?.clouds.map((cloud) => {
        const { author } = cloud;
        return (
          <article key={cloud.id} className="border-b border-white/20 py-4">
            <MobileCloudchatCard
              title={cloud.title}
              host={author}
              status="Encerrada"
              imageUrl={cloud.media?.kind === "IMAGE" ? cloud.media.url : undefined}
              members={cloud.participantProfiles}
              count={cloud.participantsCount}
              onParticipants={() => setPeople(cloud)}
              href={rowHref(cloud.id)}
              detail={cloud.endedAt ? new Date(cloud.endedAt).toLocaleDateString("pt-BR") : undefined}
            />
          </article>
        );
      })}
      {people && <CloudParticipantsSheet title={people.title} participants={people.participantProfiles} onClose={() => setPeople(null)} />}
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
