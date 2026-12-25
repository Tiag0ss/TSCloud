"use client";

import type { ReactNode } from "react";

export function StopContextMenu({ children }: { children: ReactNode }) {
  return (
    <div className="contents" onContextMenu={(event) => event.stopPropagation()}>
      {children}
    </div>
  );
}
