"use client";

import { useEffect, useState, type ReactNode } from "react";
import { TotpRequired } from "@/components/TotpRequired";

export function TotpSetupGate({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      void fetch("/api/auth")
        .then((res) => res.json())
        .then((data) => {
          if (cancelled) return;
          if (!data.user) setBlocked(false);
          else if (data.user.totpSetupRequired) setBlocked(true);
          setReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          setBlocked(false);
          setReady(true);
        });
    };
    check();
    window.addEventListener("focus", check);
    window.addEventListener("tscloud-session", check);
    const timer = window.setInterval(check, 2000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", check);
      window.removeEventListener("tscloud-session", check);
      window.clearInterval(timer);
    };
  }, []);

  if (!ready) return null;
  if (blocked) return <TotpRequired onReady={() => window.location.reload()} />;
  return children;
}
