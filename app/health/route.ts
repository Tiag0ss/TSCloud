import { readMasterKeyStatus } from "@/lib/masterKey";

export async function GET() {
  const status = await readMasterKeyStatus();
  return Response.json(
    { ok: true, locked: status.locked, setupRequired: status.setupRequired },
    { headers: { "cache-control": "no-store" } },
  );
}
