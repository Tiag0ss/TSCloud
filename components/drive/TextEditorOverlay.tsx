"use client";

import { Button, TextArea } from "@tiag0ss/tsui";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function TextEditorOverlay({
  node,
  text,
  onChange,
  onCancel,
  onSave,
}: {
  node: NodeItem;
  text: string;
  onChange: (text: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <p className="font-medium">{node.name}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>{t("cancel")}</Button>
          <Button onClick={onSave}>{t("save")}</Button>
        </div>
      </div>
      <TextArea className="min-h-0 flex-1 font-mono text-sm" value={text} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
