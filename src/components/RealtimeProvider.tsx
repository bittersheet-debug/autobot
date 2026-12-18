"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";

interface WsEventMessage {
  event: string;
  data?: Record<string, unknown>;
  timestamp?: string;
}

type Listener = (msg: WsEventMessage) => void;

interface RealtimeContextValue {
  connected: boolean;
  subscribe: (events: string[], handler: Listener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  connected: false,
  subscribe: () => () => {},
});

export function RealtimeProvider({
  channel,
  children,
}: {
  channel: "owner" | "superadmin";
  children: React.ReactNode;
}) {
  const [connected, setConnected] = useState(false);
  const listenersRef = useRef<Map<string, Set<Listener>>>(new Map());

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      try {
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(`${proto}//${window.location.host}/ws?channel=${channel}`);
        ws.onopen = () => setConnected(true);
        ws.onclose = () => {
          setConnected(false);
          if (!closed) {
            retryTimer = setTimeout(connect, 3000);
          }
        };
        ws.onerror = () => {
          setConnected(false);
        };
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data) as WsEventMessage;
            const specific = listenersRef.current.get(parsed.event);
            specific?.forEach((fn) => fn(parsed));
            const wildcard = listenersRef.current.get("*");
            wildcard?.forEach((fn) => fn(parsed));
          } catch {
            // ignore
          }
        };
      } catch {
        setConnected(false);
      }
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [channel]);

  const subscribe = (events: string[], handler: Listener) => {
    for (const ev of events) {
      let set = listenersRef.current.get(ev);
      if (!set) {
        set = new Set();
        listenersRef.current.set(ev, set);
      }
      set.add(handler);
    }
    return () => {
      for (const ev of events) {
        listenersRef.current.get(ev)?.delete(handler);
      }
    };
  };

  return (
    <RealtimeContext.Provider value={{ connected, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
