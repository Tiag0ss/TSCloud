"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/messages";

type ActivityItem = {
  id: number;
  nodeId: string;
  kind: "folder" | "file";
  action: string;
  name: string;
  path: string;
  createdAt: string;
};

const ACTION_KEYS: Record<string, MessageKey> = {
  create: "actionCreate",
  update: "actionUpdate",
  rename: "actionRename",
  move: "actionMove",
  delete: "actionDelete",
  share: "actionShare",
  protect: "actionProtect",
  unprotect: "actionUnprotect",
  restore: "actionRestore",
};

function formatWhen(value: string, locale: string) {
  const tag = locale === "pt" ? "pt-PT" : locale;
  return new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function ActivityPanel() {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/activity")
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(true);
          setItems([]);
          return;
        }
        setItems(data.items ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setItems([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (error) return <p className="text-sm text-destructive">{t("error")}</p>;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{t("activityEmpty")}</p>;

  return (
    <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
      {items.map((item) => (
        <li key={item.id} className="rounded-xl border px-3 py-2">
          <p className="text-sm">
            <span className="text-muted-foreground">{t(ACTION_KEYS[item.action] ?? "activity")}</span>{" "}
            <span className="font-medium">{item.name}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {item.path || t("root")} · {formatWhen(item.createdAt, locale)}
          </p>
        </li>
      ))}
    </ul>
  );
}
