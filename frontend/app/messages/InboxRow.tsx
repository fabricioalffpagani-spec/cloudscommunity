"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function InboxRow({ name, className, children, open, options }: {
  name: string;
  className: string;
  children: ReactNode;
  open: () => void;
  options: () => void;
}) {
  const timer = useRef<number | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  return (
    <div className="flex items-center">
      <button type="button" className={className + " min-w-0 flex-1 select-none"}
        onClick={() => { if (!held.current) open(); held.current = false; }}
        onContextMenu={(event) => { event.preventDefault(); cancel(); held.current = true; options(); }}
        onPointerDown={(event) => {
          cancel();
          held.current = false;
          if (event.button !== 0 || event.pointerType === "mouse") return;
          start.current = { x: event.clientX, y: event.clientY };
          timer.current = window.setTimeout(() => { held.current = true; options(); }, 500);
        }}
        onPointerMove={(event) => {
          if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 9) cancel();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onPointerLeave={cancel}>
        {children}
      </button>
      <button type="button" aria-label={`Opções de ${name}`} aria-haspopup="dialog" onClick={options}
        className="grid size-9 shrink-0 place-items-center rounded-full text-lg text-white/65 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-violet-400">⋯</button>
    </div>
  );
}
