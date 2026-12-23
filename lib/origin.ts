import { appInternalUrl } from "./config";
import { trustProxy } from "./proxy";

export function requestOrigin(request: Request) {
  const forwardedHost = trustProxy() ? request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() : "";
  const host = forwardedHost || request.headers.get("host")?.trim() || "";
  if (!host || !/^[A-Za-z0-9.:\[\]-]+$/.test(host)) return appInternalUrl();
  const forwardedProto = trustProxy() ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() : "";
  const proto = forwardedProto === "https" || new URL(request.url).protocol === "https:" ? "https" : "http";
  return `${proto}://${host}`;
}
