"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileIcon,
  FileSpreadsheet,
  FileText,
  Folder,
  Lock,
  MoreHorizontal,
  Presentation,
  Search,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

type NodeItem = {
  id: string;
  parentId: string | null;
  kind: "folder" | "file";
  name: string;
  mime: string;
  size: number;
  version: number;
  updatedAt: string;
  locked: boolean;
  protected: boolean;
};

function formatSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatWhen(value: string, locale: string) {
  const tag = locale === "pt" ? "pt-PT" : locale;
  return new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function NodeGlyph({ node }: { node: NodeItem }) {
  if (node.kind === "folder") return <Folder className="size-4 text-primary" />;
  if (/\.(xlsx|csv)$/i.test(node.name)) return <FileSpreadsheet className="size-4 text-primary" />;
  if (/\.pptx$/i.test(node.name)) return <Presentation className="size-4 text-primary" />;
  if (/\.(txt|md|json|docx)$/i.test(node.name)) return <FileText className="size-4 text-primary" />;
  return <FileIcon className="size-4 text-muted-foreground" />;
}

export function DriveApp({ username, onLogout }: { username: string; onLogout: () => void }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [rootId, setRootId] = useState<string | null>(null);
  const [folder, setFolder] = useState<NodeItem | null>(null);
  const [children, setChildren] = useState<NodeItem[]>([]);
  const [stack, setStack] = useState<NodeItem[]>([]);
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState<null | { kind: string; node?: NodeItem }>(null);
  const [field, setField] = useState("");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<null | { node: NodeItem; text: string }>(null);

  const load = useCallback(async (id?: string | null, quiet = false) => {
    const params = id ? `?parentId=${encodeURIComponent(id)}` : "";
    const res = await fetch(`/api/nodes${params}`);
    const data = await res.json();
    if (!res.ok) {
      if (!quiet) setStatus(t("error"));
      return;
    }
    if (!quiet) setStatus("");
    setRootId(data.rootId);
    setFolder(data.folder);
    setFolderId(data.folder.id);
    setChildren(data.children);
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/nodes");
      const data = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setStatus(t("error"));
        return;
      }
      setRootId(data.rootId);
      setFolder(data.folder);
      setFolderId(data.folder.id);
      setChildren(data.children);
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && folderId) void load(folderId, true);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 4000);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [folderId, load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale === "pt" ? "pt-PT" : locale);
    if (!needle) return children;
    return children.filter((node) => node.name.toLocaleLowerCase(locale === "pt" ? "pt-PT" : locale).includes(needle));
  }, [children, query, locale]);

  async function createFolder() {
    if (!field.trim() || !folderId) return;
    const res = await fetch("/api/nodes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ parentId: folderId, name: field.trim() }),
    });
    if (!res.ok) {
      setStatus(t("error"));
      return;
    }
    setDialog(null);
    setField("");
    await load(folderId);
  }

  async function createFile() {
    if (!folderId) return;
    let name = field.trim();
    if (!name) return;
    if (!name.includes(".")) name = `${name}.txt`;
    const blank = /\.(docx|xlsx|pptx)$/i.test(name) ? "&blank=1" : "";
    const res = await fetch(
      `/api/files?parentId=${encodeURIComponent(folderId)}&name=${encodeURIComponent(name)}&create=1${blank}`,
      { method: "POST", body: "" },
    );
    const data = await res.json();
    if (!res.ok) {
      setStatus(data.error === "exists" ? t("fileExists") : t("error"));
      return;
    }
    setDialog(null);
    setField("");
    await load(folderId);
    if (data.node) await openNode(data.node);
  }

  async function uploadFiles(files: FileList | File[] | null) {
    if (!files || !folderId) return;
    setBusy(true);
    setStatus("");
    for (const file of Array.from(files)) {
      const res = await fetch(`/api/files?parentId=${encodeURIComponent(folderId)}&name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        body: file,
      });
      if (!res.ok) {
        setStatus(res.status === 413 ? t("tooLarge") : t("error"));
        break;
      }
    }
    setBusy(false);
    await load(folderId);
  }

  async function openNode(node: NodeItem) {
    if (node.kind === "folder") {
      if (node.locked || node.protected) {
        const check = await fetch(`/api/nodes?parentId=${encodeURIComponent(node.id)}`);
        if (check.status === 423 || (await check.clone().json()).folder?.locked) {
          setDialog({ kind: "unlock", node });
          return;
        }
      }
      setStack((prev) => (folder ? [...prev, folder] : prev));
      setQuery("");
      await load(node.id);
      return;
    }
    if (/\.(txt|md|csv|json)$/i.test(node.name)) {
      const res = await fetch(`/api/files/${node.id}`);
      const text = await res.text();
      setEditor({ node, text });
      return;
    }
    if (/\.(docx|xlsx|pptx)$/i.test(node.name)) {
      router.push(`/office/${node.id}`);
      return;
    }
    const link = document.createElement("a");
    link.href = `/api/files/${node.id}?download=1`;
    link.click();
  }

  async function saveEditor() {
    if (!editor || !folderId) return;
    setStatus(t("saving"));
    await fetch(`/api/files?parentId=${encodeURIComponent(folderId)}&name=${encodeURIComponent(editor.node.name)}`, {
      method: "POST",
      body: editor.text,
    });
    setStatus("");
    setEditor(null);
    await load(folderId);
  }

  async function goTo(index: number) {
    if (index < 0) {
      setStack([]);
      setQuery("");
      await load(rootId);
      return;
    }
    const target = stack[index];
    setStack((items) => items.slice(0, index));
    setQuery("");
    await load(target.id);
  }

  const crumbs = [...stack, folder].filter((item, index, items): item is NodeItem => {
    if (!item) return false;
    return items.findIndex((other) => other?.id === item.id) === index;
  });

  return (
    <div
      className="flex min-h-screen bg-background"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void uploadFiles(event.dataTransfer.files);
      }}
    >
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-card md:flex">
        <div className="px-5 py-5">
          <p className="text-lg font-semibold tracking-tight">{t("appName")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("tagline")}</p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          <button
            className="rounded-lg bg-accent px-3 py-2 text-left text-sm font-medium"
            onClick={() => void goTo(-1)}
          >
            {t("root")}
          </button>
          <Link href="/downloads" className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted">
            {t("downloads")}
          </Link>
        </nav>
        <div className="border-t px-4 py-4">
          <UserMenu username={username} onLogout={onLogout} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:px-6">
          <div className="min-w-0">
            <p className="text-sm font-semibold md:hidden">{t("appName")}</p>
            <nav className="flex flex-wrap items-center gap-1 text-sm">
              {crumbs.map((item, index) => (
                <span key={item.id} className="flex items-center gap-1">
                  {index > 0 ? <span className="text-muted-foreground">/</span> : null}
                  <button
                    className={index === crumbs.length - 1 ? "font-medium" : "text-muted-foreground hover:text-foreground"}
                    onClick={() => {
                      if (index === crumbs.length - 1) return;
                      void goTo(index === 0 ? -1 : index);
                    }}
                  >
                    {item.parentId ? item.name : t("root")}
                  </button>
                </span>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 md:hidden">
            <Link href="/downloads" className="text-sm text-muted-foreground">{t("downloads")}</Link>
            <UserMenu username={username} onLogout={onLogout} />
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button />}>{t("newItem")}</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => { setField(""); setDialog({ kind: "folder" }); }}>{t("newFolder")}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setField(""); setStatus(""); setDialog({ kind: "file" }); }}>{t("newFile")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm">
            <Upload className="size-3.5" />
            {busy ? t("loading") : t("upload")}
            <input className="hidden" type="file" multiple onChange={(e) => void uploadFiles(e.target.files)} />
          </label>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} />
          </div>
        </div>

        {status ? <p className="px-4 pb-2 text-sm text-destructive md:px-6">{status}</p> : null}

        <div className={`mx-4 mb-4 flex-1 overflow-hidden rounded-2xl border bg-card md:mx-6 ${dragging ? "ring-2 ring-primary" : ""}`}>
          {dragging ? <p className="border-b px-4 py-2 text-sm text-muted-foreground">{t("dropHint")}</p> : null}
          {folder?.locked ? (
            <div className="flex flex-col items-start gap-3 px-5 py-10">
              <Lock className="size-5 text-muted-foreground" />
              <p>{t("locked")}</p>
              <Button onClick={() => setDialog({ kind: "unlock", node: folder })}>{t("unlock")}</Button>
            </div>
          ) : visible.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="font-medium">{query ? t("noResults") : t("empty")}</p>
              {!query ? <p className="mt-1 text-sm text-muted-foreground">{t("emptyHint")}</p> : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">{t("name")}</th>
                    <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("modified")}</th>
                    <th className="hidden px-4 py-2 font-medium md:table-cell">{t("size")}</th>
                    <th className="px-4 py-2 text-right font-medium">{t("actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((node) => (
                    <tr key={node.id} className="border-b last:border-0 hover:bg-muted/60">
                      <td className="px-4 py-2.5">
                        <button className="flex items-center gap-2 text-left" onClick={() => void openNode(node)}>
                          <NodeGlyph node={node} />
                          <span className="font-medium">{node.name}</span>
                          {node.protected ? <Lock className="size-3.5 text-muted-foreground" /> : null}
                        </button>
                      </td>
                      <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{formatWhen(node.updatedAt, locale)}</td>
                      <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{node.kind === "file" ? formatSize(node.size) : "—"}</td>
                      <td className="px-4 py-2.5 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={t("actions")} />}>
                            <MoreHorizontal className="size-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {node.kind === "file" ? (
                              <DropdownMenuItem onClick={() => {
                                const link = document.createElement("a");
                                link.href = `/api/files/${node.id}?download=1`;
                                link.click();
                              }}>{t("download")}</DropdownMenuItem>
                            ) : null}
                            <DropdownMenuItem onClick={() => { setField(node.name); setDialog({ kind: "rename", node }); }}>{t("rename")}</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => { setField(""); setDialog({ kind: "share", node }); }}>{t("share")}</DropdownMenuItem>
                            {node.kind === "folder" ? (
                              <DropdownMenuItem onClick={() => { setField(""); setDialog({ kind: "protect", node }); }}>{t("protect")}</DropdownMenuItem>
                            ) : null}
                            <DropdownMenuItem variant="destructive" onClick={() => setDialog({ kind: "delete", node })}>{t("delete")}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) { setDialog(null); setStatus(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog?.kind === "folder" ? t("newFolder") : dialog?.kind === "file" ? t("newFile") : dialog?.kind === "rename" ? t("rename") : dialog?.kind === "share" ? t("share") : dialog?.kind === "protect" ? t("protect") : dialog?.kind === "delete" ? t("delete") : t("unlock")}
            </DialogTitle>
          </DialogHeader>
          {dialog?.kind === "share" ? (
            <ShareForm node={dialog.node!} onDone={() => setDialog(null)} />
          ) : dialog?.kind === "delete" ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{t("confirmDelete")}</p>
              <p className="font-medium">{dialog.node?.name}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDialog(null)}>{t("cancel")}</Button>
                <Button variant="destructive" onClick={async () => {
                  if (!dialog.node) return;
                  await fetch(`/api/nodes/${dialog.node.id}`, { method: "DELETE" });
                  setDialog(null);
                  await load(folderId);
                }}>{t("delete")}</Button>
              </div>
            </div>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={async (event) => {
              event.preventDefault();
              if (!dialog) return;
              if (dialog.kind === "folder") await createFolder();
              if (dialog.kind === "file") await createFile();
              if (dialog.kind === "rename" && dialog.node) {
                await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: field }) });
                setDialog(null);
                await load(folderId);
              }
              if (dialog.kind === "unlock" && dialog.node) {
                const res = await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ unlock: field }) });
                if (!res.ok) { setStatus(res.status === 429 ? t("tooMany") : t("badLogin")); return; }
                setDialog(null);
                if (dialog.node.id === folderId) await load(folderId);
                else {
                  setStack((prev) => (folder ? [...prev, folder] : prev));
                  await load(dialog.node!.id);
                }
              }
              if (dialog.kind === "protect" && dialog.node) {
                await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: field || null }) });
                setDialog(null);
                await load(folderId);
              }
            }}>
              <Input
                type={dialog?.kind === "folder" || dialog?.kind === "file" || dialog?.kind === "rename" ? "text" : "password"}
                value={field}
                onChange={(e) => setField(e.target.value)}
                placeholder={dialog?.kind === "protect" || dialog?.kind === "unlock" ? t("folderPassword") : t("name")}
              />
              {dialog?.kind === "protect" && dialog.node?.protected ? (
                <Button type="button" variant="outline" onClick={async () => {
                  await fetch(`/api/nodes/${dialog.node!.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: null }) });
                  setDialog(null);
                  await load(folderId);
                }}>{t("removePassword")}</Button>
              ) : null}
              {status ? <p className="text-sm text-destructive">{status}</p> : null}
              <Button type="submit">{dialog?.kind === "folder" || dialog?.kind === "file" ? t("create") : t("save")}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {editor ? (
        <div className="fixed inset-0 z-40 flex flex-col bg-background">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <p className="font-medium">{editor.node.name}</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditor(null)}>{t("cancel")}</Button>
              <Button onClick={() => void saveEditor()}>{t("save")}</Button>
            </div>
          </div>
          <textarea className="min-h-0 flex-1 bg-card p-4 font-mono text-sm outline-none" value={editor.text} onChange={(e) => setEditor({ ...editor, text: e.target.value })} />
        </div>
      ) : null}
    </div>
  );
}

function ShareForm({ node, onDone }: { node: NodeItem; onDone: () => void }) {
  const { t } = useI18n();
  const [permission, setPermission] = useState<"read" | "edit">("read");
  const [password, setPassword] = useState("");
  const [link, setLink] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{node.name}</p>
      <div className="flex gap-2">
        <Button type="button" variant={permission === "read" ? "default" : "outline"} onClick={() => setPermission("read")}>{t("shareRead")}</Button>
        <Button type="button" variant={permission === "edit" ? "default" : "outline"} onClick={() => setPermission("edit")}>{t("shareEdit")}</Button>
      </div>
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("sharePassword")} />
      <Button type="button" onClick={async () => {
        const res = await fetch("/api/shares", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ nodeId: node.id, permission, password: password || undefined }),
        });
        const data = await res.json();
        if (res.ok) setLink(`${window.location.origin}/s/${data.token}`);
      }}>{t("share")}</Button>
      {link ? (
        <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(link); }}>{t("copyLink")}</Button>
      ) : null}
      {link ? <p className="break-all text-sm">{link}</p> : null}
      <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
    </div>
  );
}
