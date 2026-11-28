import { useEffect, useRef, useState } from "react";
import { realtimeUrl } from "../lib/api";
import type { RealtimeEvent } from "../lib/api";

interface RealtimeOptions {
  enabled?: boolean;
  onEvent: (event: RealtimeEvent) => void;
}

const PING_INTERVAL_MS = 20_000;
const PONG_TIMEOUT_MS = 60_000;

export function useRealtime({ enabled = true, onEvent }: RealtimeOptions) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  const socketRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      setConnecting(false);
      return;
    }
    let closed = false;
    let retryTimer: number | undefined;
    let pingTimer: number | undefined;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      setConnecting(true);
      const socket = new WebSocket(realtimeUrl());
      socketRef.current = socket;
      let lastPong = Date.now();

      socket.onopen = () => {
        lastPong = Date.now();
        pingTimer = window.setInterval(() => {
          if (Date.now() - lastPong > PONG_TIMEOUT_MS) {
            // No heartbeat acknowledgement: drop the socket and reconnect.
            socket.close(4001, "heartbeat timeout");
            return;
          }
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "ping", timestamp: Date.now() }));
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        let payload: RealtimeEvent;
        try {
          payload = JSON.parse(event.data) as RealtimeEvent;
        } catch {
          return;
        }
        if (payload.type === "pong") {
          lastPong = Date.now();
        }
        if (payload.type === "connection.established") {
          attempt = 0;
          setConnected(true);
          setConnecting(false);
        }
        if (payload.type === "connection.error" && payload.code === "forbidden") {
          handlerRef.current(payload);
          return;
        }
        handlerRef.current(payload);
      };

      socket.onclose = (event) => {
        setConnected(false);
        setConnecting(false);
        if (pingTimer) window.clearInterval(pingTimer);
        socketRef.current = null;
        if (closed) return;
        if (event.code === 4401) {
          window.dispatchEvent(new CustomEvent("engage:auth-expired"));
          return;
        }
        if (event.code === 4403) {
          return;
        }
        attempt += 1;
        const delay = Math.min(1000 * 2 ** Math.min(attempt, 4), 15000);
        retryTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => socket.close();
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      socketRef.current?.close();
      socketRef.current = null;
      setConnected(false);
      setConnecting(false);
    };
  }, [enabled]);

  const send = (payload: Record<string, unknown>) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  };

  return { connected, connecting, send };
}
