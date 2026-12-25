import { clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { json, refuseCrossSite } from "@/lib/http";
import { commitInstall, prepareInstall, readMasterKeyStatus } from "@/lib/masterKey";
import { migrate } from "@/lib/schema";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET() {
  await migrate();
  const status = await readMasterKeyStatus();
  return json({
    setupRequired: status.setupRequired,
    locked: status.locked,
    hasExistingData: status.hasExistingData,
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const status = await readMasterKeyStatus();
  if (!status.setupRequired) return json({ error: "setup_closed" }, 409);

  const attemptKey = `${clientAddress(request)}:setup`;
  if (await tooManyAttempts(attemptKey, 20)) return json({ error: "too_many" }, 429);

  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  const action = readString(raw.action);

  if (action === "prepare") {
    const mode = readString(raw.mode);
    if (mode !== "generate" && mode !== "restore") return json({ error: "invalid" }, 400);
    const result = await prepareInstall(mode, readString(raw.restoreKey) ?? "");
    if ("error" in result) {
      await noteFailure(attemptKey);
      const code = result.error === "existing_data" ? 409 : result.error === "setup_closed" ? 409 : 400;
      return json({ error: result.error }, code);
    }
    return json(result);
  }

  if (action === "commit") {
    const password = readString(raw.password) ?? "";
    const confirm = readString(raw.confirm) ?? "";
    const protect = raw.protect !== false;
    const result = await commitInstall(password, confirm, raw.backupSaved === true, protect);
    if ("error" in result) {
      await noteFailure(attemptKey);
      const code = result.error === "setup_closed" ? 409 : 400;
      return json({ error: result.error }, code);
    }
    return json({ ok: true, locked: result.locked });
  }

  await noteFailure(attemptKey);
  return json({ error: "invalid" }, 400);
}
