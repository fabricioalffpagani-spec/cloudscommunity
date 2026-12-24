"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFeedPosition } from "../lib/feed-position";
import {
  ConnectedParticipants,
  useConnectionIds,
} from "./ConnectedParticipants";
import { RecloudMenuItem, useRecloud } from "./RecloudAction";
import { CloudParticipantsSheet } from "./CloudParticipantsSheet";
import {
  ForwardToContactModal,
  type ForwardContact,
} from "./ForwardToContactModal";
import { CloudReportModal } from "./CloudReportModal";
import { useDismissMenu } from "../lib/use-dismiss-menu";
import { CloudEditDialog, type EditableCloud } from "./CloudEditDialog";
import { PencilIcon, SendIcon, TrashIcon } from "./ui-icons";
import { UserAvatar } from "./session-user";
import { CloudFeedNavigation } from "./CloudFeedNavigation";
import { CloudMediaPreview } from "./CloudMediaPreview";
import { MobileCloudchatCard } from "./MobileCloudchatCard";
import { CloudchatRowContent } from "./CloudchatRowContent";
import type { CloudMedia } from "../lib/cloud-media";

export type ReadCloud = {
  id: string;
  title: string;
  duration?: string;
  description?: string | null;
  editCount?: number;
  endedAt: string | null;
  messagesCount: number;
  participantsCount?: number;
  media?: CloudMedia | null;
  author: {
    id: string;
    name: string;
    username: string;
    avatarUrl: string | null;
  };
  participantProfiles: Array<{
    id: string;
    name: string;
    username: string;
    avatarUrl: string | null;
  }>;
};

export function ReadFeed({
  clouds,
  initialCloudId,
  scope,
  currentUserId,
  onDelete,
  onEdited,
  hasMore = false,
  onReachEnd,
  isLoadingMore = false,
  rowHref,
  mobileCards = false,
}: {
  clouds: ReadCloud[];
  initialCloudId?: string | null;
  scope?: string;
  currentUserId?: string;
  onDelete: (cloudId: string) => Promise<void>;
  onEdited?: (cloud: EditableCloud) => void;
  hasMore?: boolean;
  onReachEnd?: () => void;
  isLoadingMore?: boolean;
  rowHref?: (id: string) => string;
  mobileCards?: boolean;
}) {
  const router = useRouter();
  const connectionIds = useConnectionIds(currentUserId);
  const [cloudToDelete, setCloudToDelete] = useState<ReadCloud | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [participantsCloudId, setParticipantsCloudId] = useState<string | null>(
    null,
  );
  const [shareCloud, setShareCloud] = useState<ReadCloud | null>(null);
  const recloud = useRecloud(
    shareCloud?.id ?? "",
    Boolean(currentUserId && shareCloud),
  );
  const [reportCloud, setReportCloud] = useState<ReadCloud | null>(null);
  const [editingCloud, setEditingCloud] = useState<ReadCloud | null>(null);
  const [optionsCloudId, setOptionsCloudId] = useState<string | null>(null);
  const optionsRef = useDismissMenu(optionsCloudId !== null, () =>
    setOptionsCloudId(null),
  );
  const [contacts, setContacts] = useState<ForwardContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const titleTap = useRef<{ cloudId: string; at: number } | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const onReachEndRef = useRef(onReachEnd);
  const syncPosition = useFeedPosition({
    cloudIds: clouds.map((cloud) => cloud.id),
    feedRef,
    initialCloudId,
    scope,
    onActiveIndex: setActiveIndex,
    useWindowScroll: rowHref ? false : "desktop",
  });

  useEffect(() => {
    if (rowHref || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => {
      if (media.matches)
        window.addEventListener("scroll", syncPosition, { passive: true });
      else window.removeEventListener("scroll", syncPosition);
    };
    update();
    media.addEventListener?.("change", update);
    return () => {
      media.removeEventListener?.("change", update);
      window.removeEventListener("scroll", syncPosition);
    };
  }, [rowHref, syncPosition]);
  const participantsCloud =
    clouds.find((cloud) => cloud.id === participantsCloudId) ?? null;

  useEffect(() => {
    onReachEndRef.current = onReachEnd;
  }, [onReachEnd]);

  useEffect(() => {
    if (hasMore && activeIndex >= clouds.length - 2) onReachEndRef.current?.();
  }, [activeIndex, clouds.length, hasMore]);

  useEffect(() => {
    if (!shareCloud) return;
    let active = true;
    setLoadingContacts(true);
    setContactsError(null);
    fetch("/api/users/following?compact=1", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data: { users?: ForwardContact[] }) => {
        if (active)
          setContacts(
            (data.users ?? []).filter(
              (contact) => contact.id !== currentUserId,
            ),
          );
      })
      .catch(() => {
        if (active) {
          setContacts([]);
          setContactsError("Não foi possível carregar os contatos.");
        }
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });
    return () => {
      active = false;
    };
  }, [shareCloud, currentUserId]);

  const navigateFeed = (direction: number) => {
    const nextIndex = Math.max(
      0,
      Math.min(clouds.length - 1, activeIndex + direction),
    );
    const target =
      feedRef.current?.querySelectorAll<HTMLElement>("[data-cloud-page]")[
        nextIndex
      ];
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveIndex(nextIndex);
  };

  const confirmDelete = async () => {
    if (!cloudToDelete) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete(cloudToDelete.id);
      setCloudToDelete(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Não foi possível excluir a cloud.",
      );
    } finally {
      setDeleting(false);
    }
  };

  if (!clouds.length) {
    return (
      <p className="px-6 py-24 text-center text-white/60">
        Nenhuma cloud encerrada por aqui ainda.
      </p>
    );
  }

  return (
    <div className={`relative flex min-h-0 w-full flex-col ${rowHref ? "flex-1" : "h-full"}`}>
      <div
        ref={feedRef}
        onScroll={syncPosition}
        tabIndex={rowHref ? 0 : undefined}
        className={rowHref ? "desktop-cloudchat-scroller cloud-feed-scroller min-w-0 pt-3" : "mobile-cloud-feed desktop-cloud-feed cloud-feed-scroller px-3.5 pb-[calc(88px+env(safe-area-inset-bottom))] pt-3 md:mx-auto md:w-full md:max-w-[1100px] md:p-0"}
      >
        {clouds.map((cloud) => {
          const participants = cloud.participantProfiles.filter(
            (person) => person.id !== cloud.author.id,
          );
          const participantsCount = Math.max(
            participants.length,
            Math.max((cloud.participantsCount ?? 0) - 1, 0),
          );
          const options = (
            <div
              ref={optionsCloudId === cloud.id ? optionsRef : undefined}
              className="relative"
            >
              <button
                type="button"
                aria-label="Mais opções da Cloud"
                aria-expanded={optionsCloudId === cloud.id}
                onClick={(event) => {
                  event.stopPropagation();
                  setOptionsCloudId((id) =>
                    id === cloud.id ? null : cloud.id,
                  );
                }}
                className="px-1 text-xl text-white/75"
              >
                ⋮
              </button>
              {optionsCloudId === cloud.id && (
                <div className="absolute right-0 top-8 z-30 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#15161C] py-1 shadow-2xl">
                  {rowHref && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsCloudId(null);
                        setParticipantsCloudId(cloud.id);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[13px] text-white/80 hover:bg-white/5"
                    >
                      Ver participantes
                    </button>
                  )}
                  {currentUserId === cloud.author.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsCloudId(null);
                        setDeleteError("");
                        setCloudToDelete(cloud);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-red-300 hover:bg-white/5"
                    >
                      <TrashIcon s={16} />
                      Excluir a Cloud
                    </button>
                  )}
                  {currentUserId && currentUserId === cloud.author.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsCloudId(null);
                        setEditingCloud(cloud);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-white/80 hover:bg-white/5"
                    >
                      <PencilIcon s={16} />
                      Editar Cloud
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOptionsCloudId(null);
                      setShareCloud(cloud);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-white/80 hover:bg-white/5"
                  >
                    <SendIcon s={16} />
                    Enviar para
                  </button>
                  {currentUserId && (
                    <RecloudMenuItem cloudId={cloud.id} />
                  )}
                  {currentUserId && currentUserId !== cloud.author.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsCloudId(null);
                        setReportCloud(cloud);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[13px] text-red-300 hover:bg-white/5"
                    >
                      Denunciar
                    </button>
                  )}
                </div>
              )}
            </div>
          );
          if (mobileCards) return (
            <article key={cloud.id} data-cloud-page className="relative min-w-0 border-b border-white/20 py-4">
              <MobileCloudchatCard title={cloud.title} host={cloud.author} status="Encerrada"
                href={`/cloud/${encodeURIComponent(cloud.id)}/conversation?from=read&scope=${encodeURIComponent(scope ?? "for-you")}`}
                imageUrl={cloud.media?.kind === "IMAGE" ? cloud.media.url : undefined}
                members={cloud.participantProfiles} count={cloud.participantsCount}
                detail={cloud.endedAt ? new Date(cloud.endedAt).toLocaleDateString("pt-BR") : undefined}
                options={options} onParticipants={() => setParticipantsCloudId(cloud.id)} />
            </article>
          );
          if (rowHref) return (
            <article key={cloud.id} data-cloud-page className="relative mb-2 flex min-w-0 items-center gap-1">
              <Link href={rowHref(cloud.id)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1 text-left">
                <CloudchatRowContent
                  title={cloud.title}
                  author={{ ...cloud.author, displayName: cloud.author.name }}
                  imageUrl={cloud.media?.kind === "IMAGE" ? cloud.media.url : undefined}
                  detail={cloud.endedAt ? new Date(cloud.endedAt).toLocaleDateString("pt-BR") : "Encerrada"}
                />
              </Link>
              {options}
            </article>
          );
          return (
            <article
              key={cloud.id}
              data-cloud-page
              className="relative mb-3.5 flex snap-start flex-col rounded-[18px] border border-white/[0.09] bg-[#100828]/80 md:mb-0 md:rounded-none md:border-0 md:bg-transparent md:px-0 md:pb-0 md:pt-0"
            >
              <div className="read-card-header flex items-center justify-between gap-3 px-4 pb-2.5 pt-4 md:px-10 md:pb-5 md:pt-8">
                <Link
                  href={`/users/${encodeURIComponent(cloud.author.username)}`}
                  aria-label={`Ver perfil de ${cloud.author.name}`}
                  className="flex min-w-0 items-center gap-2.5 md:gap-4"
                >
                  <UserAvatar
                    user={{
                      id: cloud.author.id,
                      username: cloud.author.username,
                      displayName: cloud.author.name,
                      avatarUrl: cloud.author.avatarUrl,
                    }}
                    size={64}
                    className="!h-10 !w-10 md:!h-16 md:!w-16 md:ring-2 md:ring-white/10"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold leading-[1.25] text-white md:text-[18px] md:leading-normal">
                      {cloud.author.name}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] leading-[1.25] text-white/55 md:mt-0 md:text-[14px] md:leading-normal md:text-white/45">
                      @{cloud.author.username}
                    </p>
                  </div>
                </Link>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setParticipantsCloudId(cloud.id)}
                    className="flex shrink-0 -space-x-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#C084FC] md:-space-x-3"
                    aria-label={`Ver ${participantsCount} participantes da Cloud`}
                  >
                    {participants.slice(0, 7).map((person) => (
                      <span key={person.id}>
                        {person.avatarUrl ? (
                          <img
                            src={person.avatarUrl}
                            alt={person.name}
                            title={person.name}
                            className="h-8 w-8 rounded-full border-2 border-[#100625] object-cover md:h-11 md:w-11 md:border-[#160a3e]"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <span
                            title={person.name}
                            className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#100625] bg-[#7C3AED] text-[10px] font-bold text-white md:h-11 md:w-11 md:border-[#160a3e] md:text-[13px]"
                          >
                            {person.name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </span>
                    ))}
                    {participantsCount > 7 && (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#100625] bg-[#32106f] text-[10px] font-bold text-white md:h-11 md:w-11 md:border-[#160a3e] md:text-[13px]">
                        +{participantsCount - 7}
                      </span>
                    )}
                  </button>
                  {options}
                </div>
              </div>

              <div
                className="read-card-center flex flex-col items-start justify-start px-4 pb-3.5 pt-1 text-left md:my-0 md:px-12 md:py-10"
                role="button"
                tabIndex={0}
                onDoubleClick={() => {
                  if (!window.matchMedia?.("(max-width: 767px)").matches)
                    router.push(
                      `/cloud/${cloud.id}/conversation?from=read&scope=${encodeURIComponent(scope ?? "for-you")}`,
                    );
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    router.push(
                      `/cloud/${cloud.id}/conversation?from=read&scope=${encodeURIComponent(scope ?? "for-you")}`,
                    );
                  }
                }}
                onPointerDown={(event) => {
                  touchStart.current = { x: event.clientX, y: event.clientY };
                }}
                onPointerUp={(event) => {
                  const start = touchStart.current;
                  touchStart.current = null;
                  const isMobile =
                    window.matchMedia?.("(max-width: 767px)").matches;
                  if (!start || !isMobile) return;
                  const deltaX = event.clientX - start.x;
                  const deltaY = event.clientY - start.y;
                  if (Math.abs(deltaX) > 18 || Math.abs(deltaY) > 18) return;
                  const now = Date.now();
                  if (
                    titleTap.current?.cloudId === cloud.id &&
                    now - titleTap.current.at < 350
                  ) {
                    titleTap.current = null;
                    router.push(
                      `/cloud/${cloud.id}/conversation?from=read&scope=${encodeURIComponent(scope ?? "for-you")}`,
                    );
                  } else {
                    titleTap.current = { cloudId: cloud.id, at: now };
                  }
                }}
                onPointerCancel={() => {
                  touchStart.current = null;
                }}
                style={{ touchAction: "pan-y" }}
                aria-label={`Cloud ${cloud.title}. Toque ou clique duas vezes para ler a conversa.`}
              >
                <h2
                  lang="pt-BR"
                  className="cloud-feed-title max-w-full hyphens-auto break-words text-[20px] font-bold leading-[1.3] tracking-tight text-white md:text-[54px] md:leading-[1.1]"
                  style={{
                    fontFamily:
                      "'Space Grotesk', 'DM Sans', system-ui, sans-serif",
                    hyphenateCharacter: "–",
                  }}
                >
                  {cloud.title}
                </h2>
              </div>

              <CloudMediaPreview
                media={cloud.media}
                alt={cloud.title}
                variant="read"
              />

              <div className="read-card-footer min-h-7 border-t border-white/[0.07] px-4 py-3 md:mb-10 md:border-t-0 md:px-10">
                <ConnectedParticipants
                  participants={cloud.participantProfiles}
                  ids={connectionIds}
                  archived
                />
              </div>
            </article>
          );
        })}
        {isLoadingMore && (
          <div className="flex min-h-20 items-center justify-center text-[13px] text-white/45">
            Carregando mais Clouds...
          </div>
        )}
      </div>
      {!rowHref && <CloudFeedNavigation
        activeIndex={activeIndex}
        cloudCount={clouds.length}
        onNavigate={navigateFeed}
      />}
      {participantsCloud && (
        <CloudParticipantsSheet
          title={participantsCloud.title}
          participants={participantsCloud.participantProfiles}
          onClose={() => setParticipantsCloudId(null)}
        />
      )}
      {editingCloud && (
        <CloudEditDialog
          cloud={{
            id: editingCloud.id,
            title: editingCloud.title,
            duration: editingCloud.duration ?? "10min",
            description: editingCloud.description,
            editCount: editingCloud.editCount ?? 0,
          }}
          onClose={() => setEditingCloud(null)}
          onSaved={(updated) => {
            onEdited?.(updated);
            setEditingCloud(null);
          }}
        />
      )}
      {reportCloud && (
        <CloudReportModal
          cloudId={reportCloud.id}
          cloudTitle={reportCloud.title}
          reportedId={reportCloud.author.id}
          onClose={() => setReportCloud(null)}
        />
      )}
      {shareCloud &&
        (() => {
          const url = window.location.origin + (rowHref
            ? rowHref(shareCloud.id)
            : `/cloud/${encodeURIComponent(shareCloud.id)}/conversation?from=read`);
          return (
            <ForwardToContactModal
              title="Compartilhar Cloud"
              preview={shareCloud.title}
              url={url}
              label={shareCloud.title}
              forwarded={false}
              contacts={contacts}
              loading={loadingContacts}
              contactsError={contactsError}
              recloud={
                recloud.canRecloud
                  ? {
                      reclouded: recloud.reclouded,
                      busy: recloud.busy,
                      error: recloud.error,
                      onToggle: () => void recloud.toggle(),
                    }
                  : undefined
              }
              externalShareText={`Venha ler a conversa “${shareCloud.title}” no Clouds!\n${url}`}
              externalSharePrompt={rowHref ? "Convide amigos para ler esta conversa!" : "Convide amigos para ler esta conversa na aba Leia!"}
              onClose={() => setShareCloud(null)}
            />
          );
        })()}
      {cloudToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-cloud-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#15161C] p-6 shadow-2xl">
            <h2
              id="delete-cloud-title"
              className="text-[18px] font-bold text-white"
            >
              Excluir Cloud?
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-white/60">
              “{cloudToDelete.title}” será removida da plataforma e não ficará
              mais disponível em Leia.
            </p>
            {deleteError && (
              <p role="alert" className="mt-3 text-[13px] text-red-300">
                {deleteError}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setCloudToDelete(null)}
                className="rounded-full px-4 py-2 text-[13px] font-semibold text-white/65 transition hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-full bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
