"use client";

import { Button, PasswordInput, TextArea } from "@tiag0ss/tsui";
import { MarkdownEditor, MarkdownPreview } from "@tiag0ss/tsui/markdown";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";
import { isMarkdownFile } from "@/lib/preview";

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState<{ node: { name: string; kind: string }; permission: string; text: string | null; children?: { id: string; name: string }[] } | null>(null);
  const [text, setText] = useState("");

  async function load() {
    const res = await fetch(`/api/public/${token}`);
    const data = await res.json();
    if (res.status === 401) {
      setNeedsPassword(true);
      return;
    }
    if (!res.ok) {
      setError(res.status === 410 ? t("shareExpired") : res.status === 503 ? t("shareLocked") : t("error"));
      return;
    }
    setNeedsPassword(false);
    setPayload(data);
    setText(data.text ?? "");
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/public/${token}`);
      const data = await res.json();
      if (cancelled) return;
      if (res.status === 401) {
        setNeedsPassword(true);
        return;
      }
      if (!res.ok) {
        setError(res.status === 410 ? t("shareExpired") : res.status === 503 ? t("shareLocked") : t("error"));
        return;
      }
      setPayload(data);
      setText(data.text ?? "");
    })();
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8">
      <BrandLogo />
      <h1 className="text-2xl font-semibold">{t("shareTitle")}</h1>
      {needsPassword ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await postEncryptedAuth(`/api/public/${token}`, { password });
              if (!res.ok) {
                setError(res.status === 429 ? t("tooMany") : t("wrongPassword"));
                return;
              }
              setPassword("");
              setError("");
              await load();
            } catch {
              setError(t("secureLoginRequired"));
            }
          }}
        >
          <p>{t("needSharePassword")}</p>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          <Button type="submit">{t("unlock")}</Button>
        </form>
      ) : null}
      {error ? <p className="text-destructive">{error}</p> : null}
      {payload ? (
        <>
          <p className="font-medium">{payload.node.name}</p>
          {payload.node.kind === "file" ? (
            <Button variant="secondary" onClick={async () => {
              const res = await fetch(`/api/public/${token}?download=1`);
              if (!res.ok) {
                setError(res.status === 410 ? t("shareExpired") : t("error"));
                return;
              }
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = payload.node.name;
              link.click();
              URL.revokeObjectURL(url);
            }}>{t("download")}</Button>
          ) : null}
          {payload.text !== null && payload.text !== undefined ? (
            <>
              {isMarkdownFile(payload.node) ? (
                payload.permission === "edit" ? (
                  <MarkdownEditor
                    value={text}
                    onChange={setText}
                    defaultMode="split"
                    placeholder={t("markdownPlaceholder")}
                    labels={{ edit: t("edit"), split: t("markdownSplit"), preview: t("preview") }}
                  />
                ) : (
                  <MarkdownPreview markdown={text} />
                )
              ) : (
                <TextArea className="min-h-64 font-mono text-sm" value={text} readOnly={payload.permission !== "edit"} onChange={(e) => setText(e.target.value)} />
              )}
              {payload.permission === "edit" ? (
                <Button onClick={async () => {
                  await fetch(`/api/public/${token}`, { method: "PUT", body: text });
                }}>{t("save")}</Button>
              ) : null}
            </>
          ) : null}
          {payload.children ? (
            <ul className="list-disc pl-5">
              {payload.children.map((child) => <li key={child.id}>{child.name}</li>)}
            </ul>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
