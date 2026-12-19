"use client";

import { useEffect, useRef } from "react";

const IDLE_MS = 5 * 60 * 1000;

export function useFolderLock(watching: boolean, onIdle: () => void) {
  const lastActive = useRef(0);
  const lastTouch = useRef(0);
  const onIdleRef = useRef(onIdle);

  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!watching) return;
    lastActive.current = Date.now();

    const mark = () => {
      lastActive.current = Date.now();
      if (Date.now() - lastTouch.current < 30_000) return;
      lastTouch.current = Date.now();
      void fetch("/api/nodes/unlock", { method: "POST" });
    };

    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "mousemove", "scroll", "touchstart"];
    for (const event of events) window.addEventListener(event, mark, { passive: true });

    const timer = window.setInterval(() => {
      if (Date.now() - lastActive.current >= IDLE_MS) onIdleRef.current();
    }, 5000);

    return () => {
      for (const event of events) window.removeEventListener(event, mark);
      window.clearInterval(timer);
    };
  }, [watching]);
}
