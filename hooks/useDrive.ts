"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { findAnyFolderPath, isFolderTreeNode, type FolderTreeAction, type FolderTreeNode } from "@/components/FolderTree";
import { treeNodeToItem } from "@/components/drive/format";
import { downloadArchive } from "@/components/drive/download";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { useFolderLock } from "@/hooks/useFolderLock";
import { useI18n } from "@/lib/i18n/provider";
import { createVaultFolder, moveVaultNode, uploadVaultAware } from "@/lib/vaultActions";
import {
  fetchVaultFile,
  forgetAllVaultKeys,
  revealStoredVaultNames,
  revealTreeNames,
  revealVaultName,
  revealVaultNames,
  vaultIdFromCrumbs,
} from "@/lib/vaultClient";

const FOLDER_PARAM = "folder";
const HOME_ID = "home";
const FAVORITES_ID = "favorites";
const SHARED_ID = "shared";
const ADMIN_ID = "admin";
const ACTIVITY_ID = "activity";
const DEVELOPERS_ID = "developers";
const PROFILE_ID = "profile";
const TRASH_ID = "trash";
const FOLDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPanelFolder(id: string | null) {
  return id === ADMIN_ID || id === ACTIVITY_ID || id === DEVELOPERS_ID || id === PROFILE_ID;
}

function readFolderParam() {
  const value = new URLSearchParams(window.location.search).get(FOLDER_PARAM);
  if (value === HOME_ID || value === FAVORITES_ID || value === SHARED_ID || value === TRASH_ID || isPanelFolder(value)) return value;
  return value && FOLDER_ID.test(value) ? value : null;
}

function isVirtualFolder(id: string | null) {
  return id === FAVORITES_ID || id === SHARED_ID || id === TRASH_ID || isPanelFolder(id);
}

function writeFolderParam(id: string | null, _rootId: string | null, mode: "push" | "replace") {
  const url = new URL(window.location.href);
  if (!id || id === HOME_ID) url.searchParams.delete(FOLDER_PARAM);
  else url.searchParams.set(FOLDER_PARAM, id);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (current === next) return;
  window.history[mode === "push" ? "pushState" : "replaceState"](window.history.state, "", next);
}

function homeItem(): NodeItem {
  return {
    id: HOME_ID,
    parentId: null,
    kind: "folder",
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    home: true,
    access: "owner",
  };
}

function favoritesItem(): NodeItem {
  return {
    id: FAVORITES_ID,
    parentId: null,
    kind: "folder",
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    access: "read",
  };
}

function sharedItem(): NodeItem {
  return {
    id: SHARED_ID,
    parentId: null,
    kind: "folder",
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    access: "read",
    shared: true,
  };
}

function trashItem(): NodeItem {
  return {
    id: TRASH_ID,
    parentId: null,
    kind: "folder",
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    access: "owner",
  };
}

function panelItem(id: string): NodeItem {
  return {
    id,
    parentId: null,
    kind: "folder",
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    access: "read",
  };
}

export function useDrive() {
  const { t } = useI18n();
  const router = useRouter();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [rootId, setRootId] = useState<string | null>(null);
  const [folder, setFolder] = useState<NodeItem | null>(null);
  const [children, setChildren] = useState<NodeItem[]>([]);
  const [stack, setStack] = useState<NodeItem[]>([]);
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState<DriveDialog | null>(null);
  const [field, setField] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NodeItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<null | { node: NodeItem; text: string }>(null);
  const [tree, setTree] = useState<FolderTreeNode | null>(null);
  const [extraRoots, setExtraRoots] = useState<FolderTreeNode[]>([]);
  const [sharedTrees, setSharedTrees] = useState<FolderTreeNode[]>([]);
  const [sharedFiles, setSharedFiles] = useState<NodeItem[]>([]);
  const [favorites, setFavorites] = useState<NodeItem[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [navOpen, setNavOpen] = useState(false);
  const [historyNode, setHistoryNode] = useState<NodeItem | null>(null);
  const [preview, setPreview] = useState<NodeItem | null>(null);
  const folderIdRef = useRef<string | null>(null);
  const rootIdRef = useRef<string | null>(null);
  const skipPushRef = useRef(false);
  const loadSeqRef = useRef(0);

  const expandPath = useCallback((nextTree: FolderTreeNode | null | undefined, shared: FolderTreeNode[], id: string, roots: FolderTreeNode[] = []) => {
    const path = findAnyFolderPath(nextTree ?? null, shared, id, roots);
    if (!path) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const item of path) next.add(item.id);
      return next;
    });
  }, []);

  const loadTree = useCallback(async () => {
    const res = await fetch("/api/nodes/tree");
    const data = await res.json();
    if (res.status === 401) {
      window.location.reload();
      return { tree: null as FolderTreeNode | null, shared: [] as FolderTreeNode[], extraRoots: [] as FolderTreeNode[], sharedFiles: [] as NodeItem[] };
    }
    if (!res.ok) return { tree: null as FolderTreeNode | null, shared: [] as FolderTreeNode[], extraRoots: [] as FolderTreeNode[], sharedFiles: [] as NodeItem[] };
    const rawTree = isFolderTreeNode(data.tree) ? data.tree : null;
    const nextTree = rawTree ? await revealTreeNames(rawTree, null) : null;
    const shared = Array.isArray(data.shared)
      ? await Promise.all(data.shared.filter(isFolderTreeNode).map((node: FolderTreeNode) => revealTreeNames(node, null)))
      : [];
    const roots = Array.isArray(data.extraRoots)
      ? await Promise.all(data.extraRoots.filter(isFolderTreeNode).map((node: FolderTreeNode) => revealTreeNames(node, null)))
      : [];
    const files = Array.isArray(data.sharedFiles) ? await revealStoredVaultNames(data.sharedFiles as NodeItem[]) : [];
    setTree(nextTree);
    setExtraRoots(roots);
    setSharedTrees(shared);
    setSharedFiles(files);
    setRootId(data.rootId);
    return { tree: nextTree, shared, extraRoots: roots, sharedFiles: files };
  }, []);

  const loadFavorites = useCallback(async () => {
    const res = await fetch("/api/favorites");
    const data = await res.json();
    if (res.status === 401) {
      window.location.reload();
      return [] as NodeItem[];
    }
    if (!res.ok) return [] as NodeItem[];
    const items = Array.isArray(data.favorites) ? await revealStoredVaultNames(data.favorites as NodeItem[]) : [];
    setFavorites(items);
    if (folderIdRef.current === FAVORITES_ID) setChildren(items);
    return items;
  }, []);

  const load = useCallback(async (id?: string | null, quiet = false) => {
    const seq = quiet ? loadSeqRef.current : ++loadSeqRef.current;
    const stale = () => seq !== loadSeqRef.current;
    const previous = folderIdRef.current;
    if (!quiet && id) folderIdRef.current = id;
    if (id === FAVORITES_ID) {
      const items = await loadFavorites();
      if (stale()) return;
      if (!quiet) setStatus("");
      const push = !quiet && !skipPushRef.current && previous !== null && previous !== FAVORITES_ID;
      folderIdRef.current = FAVORITES_ID;
      setFolder(favoritesItem());
      setFolderId(FAVORITES_ID);
      setChildren(items);
      setStack([]);
      writeFolderParam(FAVORITES_ID, rootIdRef.current, push ? "push" : "replace");
      await loadTree();
      return;
    }
    if (id === TRASH_ID) {
      const res = await fetch("/api/trash");
      const data = await res.json();
      if (stale()) return;
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      if (!quiet) setStatus(res.ok ? "" : t("error"));
      const push = !quiet && !skipPushRef.current && previous !== null && previous !== TRASH_ID;
      folderIdRef.current = TRASH_ID;
      setFolder(trashItem());
      setFolderId(TRASH_ID);
      const items = Array.isArray(data.items) ? await revealStoredVaultNames(data.items as NodeItem[]) : [];
      if (stale()) return;
      setChildren(items);
      setStack([]);
      writeFolderParam(TRASH_ID, rootIdRef.current, push ? "push" : "replace");
      await loadTree();
      return;
    }
    if (id === SHARED_ID) {
      const nextTree = await loadTree();
      if (stale()) return;
      if (!quiet) setStatus("");
      const push = !quiet && !skipPushRef.current && previous !== null && previous !== SHARED_ID;
      folderIdRef.current = SHARED_ID;
      setFolder(sharedItem());
      setFolderId(SHARED_ID);
      setChildren([...nextTree.shared.map(treeNodeToItem), ...nextTree.sharedFiles]);
      setStack([]);
      writeFolderParam(SHARED_ID, rootIdRef.current, push ? "push" : "replace");
      return;
    }
    if (id && isPanelFolder(id)) {
      if (!quiet) setStatus("");
      const push = !quiet && !skipPushRef.current && previous !== null && previous !== id;
      folderIdRef.current = id;
      setFolder(panelItem(id));
      setFolderId(id);
      setChildren([]);
      setStack([]);
      writeFolderParam(id, rootIdRef.current, push ? "push" : "replace");
      await loadTree();
      return;
    }
    const target = !id || id === HOME_ID ? HOME_ID : id;
    const params = target === HOME_ID ? "?home=1" : `?parentId=${encodeURIComponent(target)}`;
    const res = await fetch(`/api/nodes${params}`);
    const data = await res.json();
    if (stale()) return;
    if (res.status === 401) {
      window.location.reload();
      return;
    }
    if (res.status === 423 && typeof data.folderId === "string" && data.folderId !== target) {
      await load(data.folderId, quiet);
      return;
    }
    if (!res.ok) {
      if (target !== HOME_ID) {
        writeFolderParam(null, rootIdRef.current, "replace");
        await load(HOME_ID, quiet);
        return;
      }
      if (!quiet) setStatus(t("error"));
      return;
    }
    if (!quiet) {
      setStatus("");
      await fetch("/api/nodes/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ parentId: data.folder.id }),
      });
      if (stale()) return;
    }
    const push = !quiet && !skipPushRef.current && previous !== null && previous !== data.folder.id && previous !== target;
    folderIdRef.current = data.folder.id;
    rootIdRef.current = data.rootId;
    setRootId(data.rootId);
    writeFolderParam(data.folder.id, data.rootId, push ? "push" : "replace");
    const nextTree = await loadTree();
    if (stale()) return;
    await loadFavorites();
    if (stale()) return;
    expandPath(nextTree.tree, nextTree.shared, data.folder.id, nextTree.extraRoots);
    const path = findAnyFolderPath(nextTree.tree, nextTree.shared, data.folder.id, nextTree.extraRoots);
    const crumbs = data.folder.home || data.folder.id === HOME_ID
      ? []
      : [homeItem(), ...(path ? path.map(treeNodeToItem) : [data.folder as NodeItem])];
    const vaultId = data.folder?.protected ? data.folder.id as string : vaultIdFromCrumbs(crumbs);
    const folder = await revealVaultName(data.folder as NodeItem, vaultId);
    const children = await revealVaultNames(
      Array.isArray(data.children) ? data.children as NodeItem[] : [],
      vaultId,
    );
    if (stale()) return;
    children.sort((left, right) => {
      if (left.kind !== right.kind) return left.kind === "folder" ? -1 : 1;
      return left.name.localeCompare(right.name, "pt");
    });
    setFolder(folder);
    setFolderId(folder.id);
    setChildren(children);
    if (data.folder.home || data.folder.id === HOME_ID) setStack([]);
    else setStack([homeItem(), ...(path ? path.slice(0, -1).map(treeNodeToItem) : [])]);
  }, [t, loadTree, loadFavorites, expandPath]);

  useEffect(() => {
    skipPushRef.current = true;
    void load(readFolderParam() ?? HOME_ID).finally(() => {
      skipPushRef.current = false;
    });
  }, [load]);

  useEffect(() => {
    const onPop = () => {
      skipPushRef.current = true;
      void load(readFolderParam() ?? HOME_ID).finally(() => {
        skipPushRef.current = false;
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [load]);

  useEffect(() => {
    const refresh = () => {
      const current = folderIdRef.current;
      if (document.visibilityState === "visible" && current) void load(current, true);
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

  const searchingAll = query.trim().length > 0;
  const visible = searchingAll ? results : children;

  function changeQuery(value: string) {
    setQuery(value);
    setSearching(value.trim().length > 0);
    if (!value.trim()) setResults([]);
  }

  useEffect(() => {
    const needle = query.trim();
    if (!needle || folderIdRef.current === TRASH_ID) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetch(`/api/nodes/search?q=${encodeURIComponent(needle)}`)
        .then((res) => res.json())
        .then(async (data) => {
          if (cancelled) return;
          const listed = Array.isArray(data.results) ? await revealStoredVaultNames(data.results as NodeItem[]) : [];
          if (cancelled) return;
          const needleLower = needle.toLocaleLowerCase("pt-PT");
          setResults(listed.filter((node) => node.name.toLocaleLowerCase("pt-PT").includes(needleLower)));
          setSearching(false);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setSearching(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function createFolder() {
    const parentId = dialog?.parentId || folderId;
    if (!field.trim() || !parentId || isVirtualFolder(parentId)) return;
    const vaultId = vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]);
    let res: Response;
    try {
      res = await createVaultFolder(parentId, field.trim(), folder?.inVault || folder?.protected ? vaultId || folder.id : null);
    } catch {
      setStatus(t("error"));
      return;
    }
    if (!res.ok) {
      setStatus(t("error"));
      return;
    }
    setDialog(null);
    setField("");
    await load(folderId ?? parentId);
  }

  async function createFile() {
    if (!folderId || folderId === HOME_ID || isVirtualFolder(folderId)) return;
    let name = field.trim();
    if (!name) return;
    const ext = dialog?.ext;
    if (ext) {
      if (!name.toLowerCase().endsWith(ext)) name = `${name.replace(/\.[^.]+$/, "")}${ext}`;
    } else if (!name.includes(".")) name = `${name}.txt`;
    const vaultId = vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]);
    if (vaultId && /\.(docx|xlsx|pptx)$/i.test(name)) {
      setStatus(t("vaultOfficeBlocked"));
      return;
    }
    if (vaultId) {
      const file = new File([""], name, { type: "text/plain" });
      const res = await uploadVaultAware(folderId, file, vaultId);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(data.error === "exists" ? t("fileExists") : t("error"));
        return;
      }
      setDialog(null);
      setField("");
      await load(folderId);
      if (data.node) await startEdit(data.node);
      return;
    }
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
    if (data.node) await startEdit(data.node);
  }

  async function uploadFiles(files: FileList | File[] | null, parentId?: string) {
    const target = parentId ?? folderId;
    if (!files || !target || target === HOME_ID || isVirtualFolder(target)) return;
    setBusy(true);
    setStatus("");
    const vaultId = vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]);
    for (const file of Array.from(files)) {
      let res: Response;
      try {
        res = await uploadVaultAware(target, file, vaultId);
      } catch {
        setStatus(t("error"));
        break;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setStatus(data.error === "quota" ? t("quotaExceeded") : res.status === 413 ? t("tooLarge") : t("error"));
        break;
      }
    }
    setBusy(false);
    await load(folderId);
  }

  async function moveNodes(ids: string[], parentId: string) {
    if (ids.length === 0 || ids.includes(parentId)) return;
    for (const id of ids) {
      const moving = children.find((node) => node.id === id) ?? results.find((node) => node.id === id);
      const vaultId = vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]);
      let res: Response;
      try {
        res = moving
          ? await moveVaultNode(moving, parentId, moving.nameSealed ? vaultId : null)
          : await fetch(`/api/nodes/${id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ parentId }),
            });
      } catch {
        setStatus(t("error"));
        break;
      }
      if (!res.ok) {
        setStatus(res.status === 409 ? t("fileExists") : t("error"));
        break;
      }
    }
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
      const path = findAnyFolderPath(tree, sharedTrees, node.id, extraRoots);
      if (path) setStack(path.slice(0, -1).map(treeNodeToItem));
      else setStack((prev) => (folder ? [...prev, folder] : prev));
      changeQuery("");
      await load(node.id);
      return;
    }
    if (folderId === FAVORITES_ID || folderId === SHARED_ID || node.shared) {
      if (query) changeQuery("");
    } else if ((node.parentId && node.parentId !== folderId) || (!node.parentId && folderId !== HOME_ID && node.kind === "file")) {
      const parent = node.parentId ?? HOME_ID;
      const path = node.parentId ? findAnyFolderPath(tree, sharedTrees, node.parentId, extraRoots) : null;
      if (path) setStack([homeItem(), ...path.slice(0, -1).map(treeNodeToItem)]);
      changeQuery("");
      await load(parent);
    } else if (query) {
      changeQuery("");
    }
    setPreview(node);
  }

  async function startEdit(node: NodeItem) {
    if (node.access === "read") return;
    if (folderId === FAVORITES_ID || folderId === SHARED_ID) {
      changeQuery("");
      await load(node.parentId ?? HOME_ID);
    } else if (node.parentId && node.parentId !== folderId) {
      const path = findAnyFolderPath(tree, sharedTrees, node.parentId, extraRoots);
      if (path) setStack(path.slice(0, -1).map(treeNodeToItem));
      changeQuery("");
      await load(node.parentId);
    }
    setPreview(null);
    if (/\.(txt|md|csv|json)$/i.test(node.name)) {
      try {
        const bytes = await fetchVaultFile(node.id, vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]));
        setEditor({ node, text: new TextDecoder().decode(bytes) });
      } catch {
        setStatus(t("error"));
      }
      return;
    }
    if (/\.(docx|xlsx|pptx)$/i.test(node.name)) {
      if (node.sealed || vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[])) {
        setStatus(t("vaultOfficeBlocked"));
        return;
      }
      router.push(`/office/${node.id}`);
    }
  }

  async function saveEditor() {
    if (!editor || !folderId) return;
    setStatus(t("saving"));
    const saved = editor.node;
    const file = new File([editor.text], saved.name, { type: saved.mime || "text/plain" });
    let res: Response;
    try {
      res = await uploadVaultAware(folderId, file, vaultIdFromCrumbs([...stack, folder].filter(Boolean) as NodeItem[]));
    } catch {
      setStatus(t("error"));
      return;
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setStatus(data.error === "quota" ? t("quotaExceeded") : t("error"));
      return;
    }
    setStatus("");
    setEditor(null);
    await load(folderId);
    setPreview(saved);
  }

  async function goTo(index: number) {
    if (index < 0) {
      setStack([]);
      changeQuery("");
      setNavOpen(false);
      await load(HOME_ID);
      return;
    }
    const target = stack[index];
    setStack((items) => items.slice(0, index));
    changeQuery("");
    setNavOpen(false);
    await load(target.id);
  }

  function toggleFolder(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function openTreeFolder(node: FolderTreeNode) {
    if (node.locked) {
      setDialog({ kind: "unlock", node: treeNodeToItem(node) });
      return;
    }
    const path = findAnyFolderPath(tree, sharedTrees, node.id, extraRoots);
    if (!path) return;
    setStack(path.slice(0, -1).map(treeNodeToItem));
    changeQuery("");
    setNavOpen(false);
    await load(node.id);
  }

  function runTreeAction(action: FolderTreeAction, node: FolderTreeNode) {
    const item = treeNodeToItem(node);
    if (action === "favorite") {
      void toggleFavorite(item);
      return;
    }
    if (action === "download") {
      if (node.locked) {
        setDialog({ kind: "unlock", node: item });
        return;
      }
      void downloadArchive([node.id]).then((ok) => {
        if (!ok) setStatus(t("error"));
      });
      return;
    }
    if (node.locked) {
      setDialog({ kind: "unlock", node: item });
      return;
    }
    if (action === "style") {
      setDialog({ kind: "style", node: item });
      return;
    }
    if (action === "move") {
      setDialog({ kind: "move", node: item, nodes: [item] });
      return;
    }
    if (action === "rename") {
      setField(node.name);
      setDialog({ kind: "rename", node: item });
      return;
    }
    if (action === "share") {
      if (item.protected || item.sealed || item.inVault) {
        setStatus(t("vaultShareBlocked"));
        return;
      }
      setField("");
      setDialog({ kind: "share", node: item });
      return;
    }
    if (action === "protect") {
      setField("");
      setDialog({ kind: "protect", node: item });
      return;
    }
    setDialog({ kind: "delete", node: item });
  }

  async function afterFolderMutation(deleted?: NodeItem) {
    if (deleted && folderId) {
      const currentPath = findAnyFolderPath(tree, sharedTrees, folderId, extraRoots);
      const deletedCurrent = currentPath?.some((item) => item.id === deleted.id);
      if (deletedCurrent) {
        const parentId = deleted.parentId ?? (deleted.root || !deleted.name ? rootId : HOME_ID);
        const parentPath = parentId && parentId !== HOME_ID ? findAnyFolderPath(tree, sharedTrees, parentId, extraRoots) : null;
        setStack(parentId === HOME_ID ? [] : [homeItem(), ...(parentPath ? parentPath.slice(0, -1).map(treeNodeToItem) : [])]);
        await load(parentId);
        return;
      }
    }
    await load(folderId);
  }

  async function toggleFavorite(node: NodeItem) {
    const starred = favorites.some((item) => item.id === node.id);
    const res = starred
      ? await fetch(`/api/favorites?nodeId=${encodeURIComponent(node.id)}`, { method: "DELETE" })
      : await fetch("/api/favorites", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ nodeId: node.id }),
        });
    if (!res.ok) {
      setStatus(t("error"));
      return;
    }
    await loadFavorites();
  }

  async function openHome() {
    changeQuery("");
    setNavOpen(false);
    await load(HOME_ID);
  }

  async function openFavorites() {
    changeQuery("");
    setNavOpen(false);
    await load(FAVORITES_ID);
  }

  async function openShared() {
    changeQuery("");
    setNavOpen(false);
    await load(SHARED_ID);
  }

  async function openTrash() {
    changeQuery("");
    setNavOpen(false);
    await load(TRASH_ID);
  }

  async function openAdmin() {
    changeQuery("");
    setNavOpen(false);
    await load(ADMIN_ID);
  }

  async function openActivity() {
    changeQuery("");
    setNavOpen(false);
    await load(ACTIVITY_ID);
  }

  async function openDevelopers() {
    changeQuery("");
    setNavOpen(false);
    await load(DEVELOPERS_ID);
  }

  async function openProfile() {
    changeQuery("");
    setNavOpen(false);
    await load(PROFILE_ID);
  }

  const favoriteIds = new Set(favorites.map((item) => item.id));

  const crumbs = [...stack, folder].filter((item, index, items): item is NodeItem => {
    if (!item) return false;
    return items.findIndex((other) => other?.id === item.id) === index;
  });
  const insideProtected = Boolean(folder && !folder.locked && crumbs.some((item) => item.protected));
  useFolderLock(insideProtected, () => {
    forgetAllVaultKeys();
    void fetch("/api/nodes/unlock", { method: "DELETE" }).then(() => {
      const id = folderIdRef.current;
      if (id) void load(id, true);
    });
  });

  return {
    folderId,
    folder,
    status,
    setStatus,
    dialog,
    setDialog,
    field,
    setField,
    query,
    setQuery: changeQuery,
    searching,
    dragging,
    setDragging,
    busy,
    editor,
    setEditor,
    tree,
    extraRoots,
    sharedTrees,
    sharedFiles,
    favorites,
    favoriteIds,
    setTree,
    setStack,
    expanded,
    navOpen,
    setNavOpen,
    historyNode,
    setHistoryNode,
    preview,
    setPreview,
    searchingAll,
    visible,
    crumbs,
    load,
    createFolder,
    createFile,
    uploadFiles,
    moveNodes,
    openNode,
    startEdit,
    saveEditor,
    goTo,
    toggleFolder,
    openTreeFolder,
    runTreeAction,
    afterFolderMutation,
    toggleFavorite,
    openHome,
    openFavorites,
    openShared,
    openTrash,
    openAdmin,
    openActivity,
    openDevelopers,
    openProfile,
  };
}
