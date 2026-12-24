"use client";

import { useEffect, useRef } from "react";
import { SESSION_IDLE_MS } from "@/lib/config";

const PING_MS = 30_000;
const CHECK_MS = 15_000;

async function signedIn() {
  const res = await fetch("/api/auth");
  const data = await res.json();
  return Boolean(data.user);
}

async function pingActivity() {
  await fetch("/api/auth/activity", { method: "POST" });
}

async function endSession() {
  await fetch("/api/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "logout" }),
  });
  window.location.reload();
}

export function useSessionIdle() {
  const active = useRef(false);
  const lastActive = useRef(0);
  const lastPing = useRef(0);

  useEffect(() => {
    let cancelled = false;

    const refreshAuth = async () => {
      try {
        const ok = await signedIn();
        if (cancelled) return;
        if (active.current && !ok) {
          active.current = false;
          await endSession();
          return;
        }
        if (ok && !active.current) {
          active.current = true;
          lastActive.current = Date.now();
          lastPing.current = Date.now();
          await pingActivity();
          return;
        }
        if (ok && Date.now() - lastActive.current >= SESSION_IDLE_MS) {
          lastActive.current = Date.now();
          return;
        }
        if (!ok) active.current = false;
      } catch {
        return;
      }
    };

    const mark = () => {
      if (!active.current) {
        void refreshAuth();
        return;
      }
      lastActive.current = Date.now();
      if (Date.now() - lastPing.current < PING_MS) return;
      lastPing.current = Date.now();
      void pingActivity();
    };

    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "mousemove", "scroll", "touchstart"];
    for (const event of events) window.addEventListener(event, mark, { passive: true });

    void refreshAuth();
    const authTimer = window.setInterval(() => {
      void refreshAuth();
    }, CHECK_MS);
    const idleTimer = window.setInterval(() => {
      if (!active.current) return;
      if (Date.now() - lastActive.current < SESSION_IDLE_MS) return;
      void refreshAuth();
    }, 5000);

    return () => {
      cancelled = true;
      for (const event of events) window.removeEventListener(event, mark);
      window.clearInterval(authTimer);
      window.clearInterval(idleTimer);
    };
  }, []);
}
