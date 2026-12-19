import { SignJWT, jwtVerify } from "jose";
import { appInternalUrl, onlyOfficeJwtSecret, onlyOfficeUrl } from "./config";
import { officeExt } from "./guard";
import type { NodeRow } from "./nodes";

function secret() {
  return new TextEncoder().encode(onlyOfficeJwtSecret());
}

export function officeConfigured() {
  try {
    onlyOfficeJwtSecret();
    return true;
  } catch {
    return false;
  }
}

export async function signOfficeToken(payload: Record<string, unknown>, seconds = 300) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${seconds}s`)
    .sign(secret());
}

export async function verifyOfficeToken(token: string) {
  const { payload } = await jwtVerify(token, secret());
  return payload;
}

export function documentType(name: string) {
  const ext = officeExt(name);
  if (ext === "xlsx") return "cell";
  if (ext === "pptx") return "slide";
  return "word";
}

export async function editorConfig(node: NodeRow, username: string, editable: boolean) {
  const fileToken = await signOfficeToken({ nodeId: node.id, purpose: "file" }, 600);
  const callback = `${appInternalUrl()}/api/office/callback?nodeId=${encodeURIComponent(node.id)}`;
  const config = {
    document: {
      fileType: officeExt(node.name),
      key: `${node.id}-${node.version}`,
      title: node.name,
      url: `${appInternalUrl()}/api/office/file?token=${encodeURIComponent(fileToken)}`,
      permissions: { edit: editable, download: true },
    },
    documentType: documentType(node.name),
    editorConfig: {
      callbackUrl: callback,
      lang: "pt",
      user: { id: node.ownerId, name: username },
      mode: editable ? "edit" : "view",
    },
  };
  const token = await new SignJWT(config).setProtectedHeader({ alg: "HS256" }).sign(secret());
  return { config: { ...config, token }, api: `${onlyOfficeUrl()}/web-apps/apps/api/documents/api.js` };
}

export async function onlyOfficeReachable() {
  try {
    const res = await fetch(`${onlyOfficeUrl()}/healthcheck`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}
