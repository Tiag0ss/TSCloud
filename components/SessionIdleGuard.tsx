"use client";

import { useSessionIdle } from "@/hooks/useSessionIdle";

export function SessionIdleGuard() {
  useSessionIdle();
  return null;
}
