"use client";

import { useEffect, useRef, useState } from "react";

const initial = { reposted: false, interested: false, cloudId: null as string | null, closed: false };

export function useSparkEngagement(id: string, active: boolean, authorized: boolean, requestLogin: () => void) {
  const base = "/api/sparks/" + encodeURIComponent(id);
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const writeVersion = useRef(0);

  useEffect(() => {
    if (!active || !authorized) return;
    const controller = new AbortController();
    const read = async () => {
      const version = writeVersion.current;
      try {
        const response = await fetch(base + "/engagement", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json() as typeof initial;
        if (!controller.signal.aborted && !lock.current && version === writeVersion.current) setState(data);
      } catch { /* A leitura será repetida enquanto o Spark estiver aberto. */ }
    };
    void read();
    const timer = window.setInterval(() => void read(), 12_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [active, authorized, base]);

  async function update(action: "repost" | "discuss") {
    if (!authorized) { requestLogin(); return; }
    if (lock.current) return;
    lock.current = true;
    writeVersion.current++;
    setPending(true);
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
      setNotice(action === "repost"
        ? data.reposted ? "Spark republicado no seu perfil." : "Republicação removida."
        : data.closed ? "A conversa deste Spark encerrou."
          : data.cloudId ? "Cloudchat disponível por 48 horas a partir da abertura." : "Interesse registrado. A conversa abre quando outra pessoa participar.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
    } finally {
      writeVersion.current++;
      lock.current = false;
      setPending(false);
    }
  }

  return { ...state, pending, notice, update };
}
