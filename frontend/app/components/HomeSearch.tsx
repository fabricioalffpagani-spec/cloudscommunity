"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { BrandWordmark } from "./HeaderBrand";
import { SearchModal } from "./SearchModal";
import { SearchIcon, XIcon } from "./ui-icons";

export function HomeSearch({ open, onOpen, onClose, profile }: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  profile: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  function dismiss() {
    setQuery("");
    onClose();
    toggle.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (open && document.activeElement !== field.current) {
      field.current?.focus({ preventScroll: true });
    }
  }, [open]);

  return (
    <div className="home-search" data-open={open} data-feed-swipe-ignore
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          dismiss();
        }
      }}>
      {open && <div aria-hidden="true" className="home-search-dismiss" onClick={dismiss} />}
      <div className="home-search-row">
        <div className="home-search-brand" aria-label="Clouds Community">
          <span aria-hidden="true" className="home-search-wordmark"><BrandWordmark compact /></span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo_clouds.png" alt="" width={41} height={41} className="home-search-cloud" />
        </div>
        <div className="home-search-field">
          <textarea
            ref={field}
            aria-label="Buscar Clouds e pessoas"
            aria-hidden={!open}
            aria-multiline="false"
            tabIndex={open ? 0 : -1}
            name="cloud-community-search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            inputMode="text"
            enterKeyHint="search"
            rows={1}
            data-lpignore="true"
            data-1p-ignore="true"
            placeholder="Buscar Clouds e pessoas"
            value={query}
            onChange={(event) => setQuery(event.target.value.replace(/[\r\n]/g, ""))}
            onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
          />
          <button ref={toggle} type="button" aria-label={open ? "Fechar pesquisa" : "Pesquisar"} aria-expanded={open}
            className="home-search-toggle" onClick={() => {
              if (open) dismiss();
              else {
                // Focus within the tap so mobile browsers can open the keyboard.
                flushSync(onOpen);
                field.current?.focus({ preventScroll: true });
              }
            }}>
            <span className="home-search-open-icon"><SearchIcon s={22} /></span>
            <span className="home-search-close-icon"><XIcon s={19} /></span>
          </button>
        </div>
        {profile}
      </div>
      {open && <SearchModal inlineQuery={query} onClose={dismiss} />}
    </div>
  );
}
