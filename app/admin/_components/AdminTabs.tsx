"use client";

import { Tabs } from "@tiag0ss/tsui";

export function AdminTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return <Tabs value={active} onChange={(id) => onChange(id as T)} tabs={tabs} />;
}
