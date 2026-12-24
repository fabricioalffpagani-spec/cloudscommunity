"use client";

import { useEffect, useRef, useState } from "react";

const initial = { reposted: false, interested: false, cloudId: null as string | null, closed: false };

export function useSparkEngagement(id: string, active: boolean, authorized: boolean, requestLogin: () => void) {
  const base = "/api/sparks/" + encodeURIComponent(id);
  const [state, setState] = useState(initial);
  const [pendingAction, setPendingAction] = useState<"repost" | "discuss" | null>(null);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const writeVersion = useRef(0);
  const waiting = state.interested && !state.cloudId && !state.closed;

  useEffect(() => {
    if (!active || !authorized) return;
    const controller = new AbortController();
    let newestRead = 0;
    const read = async () => {
      const requestId = ++newestRead;
      const version = writeVersion.current;
      try {
        const response = await fetch(base + "/engagement", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json() as typeof initial;
        if (!controller.signal.aborted && requestId === newestRead && !lock.current && version === writeVersion.current) setState(data);
      } catch { /* A leitura será repetida enquanto o Spark estiver aberto. */ }
    };
    void read();
    const refresh = () => { if (document.visibilityState !== "hidden") void read(); };
    const timer = window.setInterval(refresh, waiting ? 3500 : 12_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, authorized, base, waiting]);

  async function update(action: "repost" | "discuss") {
    if (!authorized) { requestLogin(); return; }
    if (lock.current) return;
    lock.current = true;
    writeVersion.current++;
    setPendingAction(action);
    setNotice("");
    try {
      const response = await fetch(base + "/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "repost" ? { reposted: !state.reposted } : {}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.message || "Não foi possível concluir a ação.");
      setState((previous) => ({ ...previous, ...data }));
      if (action === "repost") setNotice(data.reposted ? "Spark republicado no seu perfil." : "Republicação removida.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
    } finally {
      writeVersion.current++;
      lock.current = false;
      setPendingAction(null);
    }
  }

  return { ...state, pending: pendingAction !== null, pendingAction, waiting, notice, update };
}
