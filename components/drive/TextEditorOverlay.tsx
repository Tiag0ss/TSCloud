"use client";

import { Button, TextArea } from "@tiag0ss/tsui";
import { MarkdownEditor } from "@tiag0ss/tsui/markdown";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";
import { isMarkdownFile } from "@/lib/preview";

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
  const markdown = isMarkdownFile(node);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <p className="font-medium">{node.name}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>{t("cancel")}</Button>
          <Button onClick={onSave}>{t("save")}</Button>
        </div>
      </div>
      {markdown ? (
        <div className="tscloud-md-editor">
          <MarkdownEditor
            value={text}
            onChange={onChange}
            defaultMode="split"
            placeholder={t("markdownPlaceholder")}
            labels={{ edit: t("edit"), split: t("markdownSplit"), preview: t("preview") }}
          />
        </div>
      ) : (
        <TextArea className="min-h-0 flex-1 font-mono text-sm" value={text} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
