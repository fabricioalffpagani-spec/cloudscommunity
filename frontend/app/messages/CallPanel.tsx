"use client";

import { useEffect, useRef, useState } from "react";
import type { useDirectCall } from "./use-direct-call";

function CallMedia({ stream, video, muted }: { stream: MediaStream | null; video: boolean; muted?: boolean }) {
  const element = useRef<HTMLMediaElement | null>(null);
  useEffect(() => { if (element.current) element.current.srcObject = stream; }, [stream, video]);
  const attach = (node: HTMLMediaElement | null) => { element.current = node; };
  return video ? <video ref={attach} autoPlay playsInline muted={muted} className="aspect-video w-full rounded-xl bg-black object-contain" />
    : <audio ref={attach} autoPlay muted={muted} />;
}

export function CallPanel({ call, name }: { call: ReturnType<typeof useDirectCall>; name: string }) {
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { state } = call;
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);
  if (!state) return null;
  const video = state.mode === "video";
  return (
    <dialog ref={dialog} aria-label={video ? "Chamada de vídeo" : "Ligação de voz"} onCancel={(event) => { event.preventDefault(); call.end(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,30rem)] overflow-y-auto rounded-2xl border border-white/15 bg-[#181818] p-5 text-white backdrop:bg-black/65">
      <h2 className="text-lg font-bold">{video ? "Chamada de vídeo" : "Ligação de voz"}</h2>
      <p role="status" className="mb-3 text-sm text-white/75">
        {state.stage === "incoming" ? `${name} está ligando` : state.stage === "outgoing" ? `Chamando ${name}…` : state.stage === "connecting" ? "Conectando…" : name}
      </p>
      {state.stage !== "incoming" && <div className="relative">
        <CallMedia stream={call.remote} video={video} />
        {video && call.local && <div className="absolute bottom-2 right-2 w-24"><CallMedia stream={call.local} video muted /></div>}
      </div>}
      <div className="mt-4 flex flex-wrap justify-end gap-2 text-sm font-semibold">
        {state.stage === "incoming" && <button type="button" onClick={() => void call.accept()} className="rounded-full bg-violet-700 px-4 py-2">Atender</button>}
        {call.local && <button type="button" aria-pressed={muted} className="rounded-full bg-white/10 px-3 py-2" onClick={() => {
          call.local?.getAudioTracks().forEach((track) => { track.enabled = muted; }); setMuted(!muted);
        }}>Silenciar microfone</button>}
        {video && call.local && <button type="button" aria-pressed={cameraOff} className="rounded-full bg-white/10 px-3 py-2" onClick={() => {
          call.local?.getVideoTracks().forEach((track) => { track.enabled = cameraOff; }); setCameraOff(!cameraOff);
        }}>Desligar câmera</button>}
        <button type="button" onClick={() => call.end()} className="rounded-full bg-red-700 px-4 py-2">{state.stage === "incoming" ? "Recusar" : "Desligar"}</button>
      </div>
    </dialog>
  );
}
