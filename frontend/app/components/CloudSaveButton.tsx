"use client";

import { useEffect, useState } from "react";
import { readSavedIds, savedCloudKey } from "../lib/saved-content";
import { BookmarkIcon } from "./ui-icons";

export function CloudSaveButton({ cloudId, viewerId, compact = false }: { cloudId: string; viewerId: string; compact?: boolean }) {
  const storageKey = savedCloudKey(viewerId);
  const [savedEntry, setSavedEntry] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const entryKey = storageKey + ":" + cloudId;
  const saved = savedEntry === entryKey;

  useEffect(() => {
    setSavedEntry(readSavedIds(storageKey).includes(cloudId) ? entryKey : null);
  }, [cloudId, entryKey, storageKey]);

  const toggle = () => {
    const ids = readSavedIds(storageKey);
    const next = ids.includes(cloudId) ? ids.filter((id) => id !== cloudId) : [...ids, cloudId];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSavedEntry(next.includes(cloudId) ? entryKey : null);
      setError(false);
    } catch {
      setError(true);
    }
  };

  const label = saved ? "Remover Cloud dos salvos" : "Salvar Cloud";
  const buttonClass = compact
    ? "grid size-10 shrink-0 place-items-center rounded-full text-white/75 hover:bg-white/10"
    : "flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-white/80 hover:bg-white/5";
  return (
    <>
      <button type="button" aria-label={label} title={label} aria-pressed={saved} onClick={toggle} className={buttonClass}>
        <BookmarkIcon filled={saved} />
        {!compact && label}
      </button>
      {error && <span role="alert" className="px-2 text-xs text-red-300">Não foi possível atualizar os salvos.</span>}
    </>
  );
}
