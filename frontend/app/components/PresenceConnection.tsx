"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { io, type Socket } from "socket.io-client";
import { socketAuth } from "../lib/socket-auth";
import { useSessionUser } from "./session-user";
import { useDirectCall } from "../messages/use-direct-call";

const CallPanel = dynamic(() => import("../messages/CallPanel").then(({ CallPanel }) => CallPanel), { ssr: false });
const CallContext = createContext<ReturnType<typeof useDirectCall> | null>(null);

export function useAppCall() { return useContext(CallContext); }

/** Keeps live presence tied to the app session, including pages outside Messages. */
export function PresenceConnection({ children }: { children: ReactNode }) {
  const { status, user, refresh } = useSessionUser();
  const socketRef = useRef<Socket | null>(null);
  const call = useDirectCall(socketRef);
  const { receive, end } = call;

  useEffect(() => {
    if (status !== "authenticated" || !user?.id) return;
    const socketUrl = (
      process.env.NEXT_PUBLIC_CLOUDS_SOCKET_URL?.trim() ||
      window.location.origin
    ).replace(/\/+$/, "");
    const socket = io(`${socketUrl}/direct-messages`, {
      auth: socketAuth,
      withCredentials: true,
      transports: ["polling", "websocket"],
    });
    socketRef.current = socket;
    const onDisconnect = () => end();
    socket.on("disconnect", onDisconnect);
    socket.on("call:signal", receive);
    const onStatsUpdated = () => {
      void refresh();
      window.dispatchEvent(new Event("profile:stats-updated"));
    };
    socket.on("profile:stats_updated", onStatsUpdated);
    return () => {
      socket.off("profile:stats_updated", onStatsUpdated);
      socket.off("call:signal", receive);
      socketRef.current = null;
      socket.disconnect();
    };
  }, [status, user?.id, refresh, receive, end]);

  return (
    <CallContext.Provider value={call}>
      {children}
      {call.state && <CallPanel key={call.state.conversationId} call={call} name={call.state.peerName} />}
      {call.error && <div role="alert" className="fixed inset-x-3 bottom-20 z-[75] mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#181818] p-3 text-sm">
        <span>{call.error}</span><button type="button" aria-label="Dispensar aviso" onClick={call.clearError}>×</button>
      </div>}
    </CallContext.Provider>
  );
}
