"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";

type Mode = "audio" | "video";
type Stage = "incoming" | "outgoing" | "connecting" | "connected";
type Address = { callId: string; conversationId: string; senderId: string; senderName: string };
type Signal = Address & (
  | { kind: "offer"; mode: Mode; sdp: string }
  | { kind: "answer"; sdp: string }
  | { kind: "ice"; candidate: string; mid: string | null; line: number | null }
  | { kind: "end" | "decline" }
);
type State = { mode: Mode; stage: Stage; conversationId: string; peerId: string; peerName: string };
type Session = State & {
  id: string;
  offer?: string;
  rtc?: RTCPeerConnection;
  local?: MediaStream;
  pendingIce: RTCIceCandidateInit[];
  sendIce: RTCIceCandidateInit[];
  sentDescription?: boolean;
  timer?: number;
};

export function useDirectCall(socket: RefObject<Socket | null>) {
  const session = useRef<Session | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);

  const cleanup = useCallback((message = "") => {
    const call = session.current;
    session.current = null;
    if (call?.timer !== undefined) window.clearTimeout(call.timer);
    if (call?.rtc) call.rtc.close();
    call?.local?.getTracks().forEach((track) => track.stop());
    setState(null);
    setLocal(null);
    setRemote(null);
    setError(message);
  }, []);

  const send = useCallback((call: Pick<Session, "id" | "conversationId">, data: Record<string, unknown>) => {
    const connection = socket.current;
    if (!connection?.connected) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      connection.timeout(6500).emit("call:signal", { ...data, conversationId: call.conversationId, callId: call.id },
        (failure: Error | null, result?: { ok?: boolean }) => resolve(!failure && result?.ok === true));
    });
  }, [socket]);

  const end = useCallback((message = "") => {
    const call = session.current;
    if (call) void send(call, { kind: call.stage === "incoming" ? "decline" : "end" });
    cleanup(message);
  }, [cleanup, send]);

  useEffect(() => {
    const hangUp = () => end();
    window.addEventListener("pagehide", hangUp);
    return () => {
      window.removeEventListener("pagehide", hangUp);
      if (session.current) hangUp();
    };
  }, [end]);

  function stage(call: Session, value: Stage) {
    call.stage = value;
    setState({ mode: call.mode, stage: value, conversationId: call.conversationId, peerId: call.peerId, peerName: call.peerName });
  }

  const armTimeout = useCallback((call: Session) => {
    call.timer = window.setTimeout(() => {
      if (session.current === call) end("A chamada não foi atendida ou a conexão não pôde ser estabelecida.");
    }, 30_000);
  }, [end]);

  const sendCandidate = useCallback((call: Session, ice: RTCIceCandidateInit) => {
    void send(call, { kind: "ice", candidate: ice.candidate, mid: ice.sdpMid ?? null, line: ice.sdpMLineIndex ?? null });
  }, [send]);

  const startPeer = useCallback(async (call: Session) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      throw new Error("Chamadas precisam de um navegador compatível e de uma conexão HTTPS.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.mode === "video" });
    } catch {
      throw new Error("Permita o acesso ao microfone e, em chamadas de vídeo, à câmera.");
    }
    if (session.current !== call) {
      stream.getTracks().forEach((track) => track.stop());
      return null;
    }
    call.local = stream;
    setLocal(stream);
    const rtc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    call.rtc = rtc;
    stream.getTracks().forEach((track) => rtc.addTrack(track, stream));
    rtc.ontrack = (event) => setRemote(event.streams[0] ?? new MediaStream([event.track]));
    rtc.onicecandidate = ({ candidate }) => {
      if (session.current !== call || !candidate) return;
      if (call.sentDescription) sendCandidate(call, candidate.toJSON());
      else call.sendIce.push(candidate.toJSON());
    };
    rtc.onconnectionstatechange = () => {
      if (session.current !== call) return;
      if (rtc.connectionState === "connected") {
        window.clearTimeout(call.timer);
        stage(call, "connected");
      } else if (rtc.connectionState === "failed") {
        end("Não foi possível conectar os dispositivos.");
      }
    };
    return rtc;
  }, [end, sendCandidate]);

  async function publishDescription(call: Session, kind: "offer" | "answer", sdp: string) {
    if (!await send(call, { kind, sdp, mode: call.mode })) throw new Error("Não foi possível iniciar a chamada.");
    if (session.current !== call) return;
    call.sentDescription = true;
    call.sendIce.splice(0).forEach((candidate) => sendCandidate(call, candidate));
  }

  async function applyDescription(call: Session, type: "offer" | "answer", sdp: string) {
    await call.rtc?.setRemoteDescription({ type, sdp });
    for (const candidate of call.pendingIce.splice(0)) {
      await call.rtc?.addIceCandidate(candidate).catch(() => undefined);
    }
  }

  async function start(conversationId: string, peerId: string, peerName: string, mode: Mode) {
    if (session.current) return;
    if (!socket.current?.connected) { setError("Conecte-se às Mensagens para ligar."); return; }
    const call: Session = { id: crypto.randomUUID(), mode, stage: "outgoing", conversationId, peerId, peerName, pendingIce: [], sendIce: [] };
    session.current = call;
    setError("");
    stage(call, "outgoing");
    armTimeout(call);
    try {
      const rtc = await startPeer(call);
      if (!rtc) return;
      await rtc.setLocalDescription(await rtc.createOffer());
      await publishDescription(call, "offer", rtc.localDescription?.sdp ?? "");
    } catch (cause) {
      if (session.current === call) end(cause instanceof Error ? cause.message : "Falha ao iniciar a chamada.");
    }
  }

  async function accept() {
    const call = session.current;
    if (!call || call.stage !== "incoming" || !call.offer) return;
    stage(call, "connecting");
    try {
      const rtc = await startPeer(call);
      if (!rtc) return;
      await applyDescription(call, "offer", call.offer);
      await rtc.setLocalDescription(await rtc.createAnswer());
      await publishDescription(call, "answer", rtc.localDescription?.sdp ?? "");
    } catch (cause) {
      if (session.current === call) end(cause instanceof Error ? cause.message : "Falha ao aceitar a chamada.");
    }
  }

  const receive = useCallback(async (signal: Signal) => {
    const call = session.current;
    if (signal.kind === "offer") {
      if (call) {
        if (call.id !== signal.callId) {
          void send({ id: signal.callId, conversationId: signal.conversationId }, { kind: "decline" });
        }
        return;
      }
      const incoming: Session = { id: signal.callId, conversationId: signal.conversationId, peerId: signal.senderId, peerName: signal.senderName || "Seu contato",
        offer: signal.sdp, mode: signal.mode, stage: "incoming", pendingIce: [], sendIce: [] };
      session.current = incoming;
      setError("");
      stage(incoming, "incoming");
      armTimeout(incoming);
      return;
    }
    if (!call || call.id !== signal.callId || call.conversationId !== signal.conversationId || call.peerId !== signal.senderId) return;
    if (signal.kind === "ice") {
      const ice = { candidate: signal.candidate, sdpMid: signal.mid, sdpMLineIndex: signal.line };
      if (call.rtc?.remoteDescription) await call.rtc.addIceCandidate(ice).catch(() => undefined);
      else if (call.pendingIce.length < 80) call.pendingIce.push(ice);
    } else if (signal.kind === "answer" && call.stage === "outgoing") {
      stage(call, "connecting");
      try { await applyDescription(call, "answer", signal.sdp); }
      catch { if (session.current === call) end("Não foi possível conectar a chamada."); }
    } else if (signal.kind === "end" || signal.kind === "decline") {
      cleanup(signal.kind === "decline" ? "A chamada foi recusada." : "");
    }
  }, [armTimeout, cleanup, end, send]);

  return { state, error, clearError: () => setError(""), local, remote, start, accept, end, receive };
}
