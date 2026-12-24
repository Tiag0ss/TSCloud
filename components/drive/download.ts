function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function filenameFrom(header: string | null) {
  const match = header?.match(/filename\*=UTF-8''([^;]+)/i);
  if (!match?.[1]) return "download.zip";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return "download.zip";
  }
}

export function downloadFile(id: string) {
  const link = document.createElement("a");
  link.href = `/api/files/${id}?download=1`;
  link.click();
}

export async function downloadVaultFile(id: string, name: string, vaultId: string | null) {
  const { fetchVaultFile } = await import("@/lib/vaultClient");
  const bytes = await fetchVaultFile(id, vaultId);
  saveBlob(new Blob([bytes]), name);
}

export async function downloadArchive(ids: string[]) {
  const res = await fetch("/api/archive", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) return false;
  saveBlob(await res.blob(), filenameFrom(res.headers.get("content-disposition")));
  return true;
}

export async function downloadNodes(nodes: { id: string; kind: "folder" | "file" }[]) {
  if (nodes.length === 1 && nodes[0].kind === "file") {
    downloadFile(nodes[0].id);
    return true;
  }
  if (nodes.length === 0) return false;
  return downloadArchive(nodes.map((node) => node.id));
}
