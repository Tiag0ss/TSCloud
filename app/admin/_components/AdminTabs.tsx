"use client";

import { useEffect, useRef } from "react";
import { Tabs } from "@tiag0ss/tsui";

export function AdminTabs<T extends string>({
  tabs,
  active,
  onChange,
  autoFocus = false,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
  autoFocus?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const initialActive = useRef(active);

  useEffect(() => {
    if (!autoFocus) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(initialActive.current)}"]`)?.focus();
  }, [autoFocus]);

  return (
    <div ref={rootRef}>
      <Tabs value={active} onChange={(id) => onChange(id as T)} tabs={tabs} />
    </div>
  );
}
