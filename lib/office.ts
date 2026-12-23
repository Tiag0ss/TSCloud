import { SignJWT, jwtVerify } from "jose";
import { officeExt } from "./guard";
import { errorMessage, logger } from "./logger";
import type { NodeRow } from "./nodes";
import { officeRuntime } from "./officeSettings";

async function secretBytes() {
  const runtime = await officeRuntime();
  if (!runtime) throw new Error("ONLYOFFICE_JWT_SECRET is not set");
  return new TextEncoder().encode(runtime.jwtSecret);
}

export async function officeConfigured() {
  return Boolean(await officeRuntime());
}

export async function signOfficeToken(payload: Record<string, unknown>, seconds = 300) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${seconds}s`)
    .sign(await secretBytes());
}

export async function verifyOfficeToken(token: string) {
  const { payload } = await jwtVerify(token, await secretBytes());
  return payload;
}

export function documentType(name: string) {
  const ext = officeExt(name);
  if (ext === "xlsx") return "cell";
  if (ext === "pptx") return "slide";
  return "word";
}

export async function editorConfig(node: NodeRow, username: string, editable: boolean) {
  const runtime = await officeRuntime();
  if (!runtime) throw new Error("ONLYOFFICE_JWT_SECRET is not set");
  const fileToken = await signOfficeToken({ nodeId: node.id, purpose: "file" }, 600);
  const callback = `${runtime.appInternalUrl}/api/office/callback?nodeId=${encodeURIComponent(node.id)}`;
  const config = {
    document: {
      fileType: officeExt(node.name),
      key: `${node.id}-${node.version}`,
      title: node.name,
      url: `${runtime.appInternalUrl}/api/office/file?token=${encodeURIComponent(fileToken)}`,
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
  const token = await new SignJWT(config)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("4h")
    .sign(await secretBytes());
  return { config: { ...config, token }, api: `${runtime.url}/web-apps/apps/api/documents/api.js` };
}

export async function onlyOfficeReachable() {
  const runtime = await officeRuntime();
  if (!runtime) return false;
  try {
    const res = await fetch(`${runtime.internalUrl}/healthcheck`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch (error) {
    logger.warn("onlyoffice unreachable", { error: errorMessage(error) });
    return false;
  }
}
