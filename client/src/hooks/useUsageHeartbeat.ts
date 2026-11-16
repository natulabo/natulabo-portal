import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

const HEARTBEAT_MS = 60_000;
const SESSION_KEY = "natulabo-usage-session";

function getSessionId() {
  const current = sessionStorage.getItem(SESSION_KEY);
  if (current) return current;
  const next = `${crypto.randomUUID()}-${Date.now()}`;
  sessionStorage.setItem(SESSION_KEY, next);
  return next;
}

export function useUsageHeartbeat() {
  const [location] = useLocation();
  const { isAuthenticated } = useAuth();
  const heartbeat = trpc.log.heartbeat.useMutation();
  const sessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") return;
    sessionIdRef.current ??= getSessionId();
    const send = () => {
      if (!sessionIdRef.current) return;
      heartbeat.mutate({
        sessionId: sessionIdRef.current,
        pageName: document.title || location,
        pageUrl: location,
      });
    };

    send();
    const timer = window.setInterval(send, HEARTBEAT_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") send();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
    // Route changes should update the current page while keeping one session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, location]);
}
