import { createEncryptionSession } from "@/lib/authEncryption";
import { clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { json } from "@/lib/http";

export async function GET(request: Request) {
  const key = `${clientAddress(request)}:encryption-session`;
  if (await tooManyAttempts(key, 60)) return json({ error: "too_many" }, 429);
  await noteFailure(key);
  try {
    return json(createEncryptionSession());
  } catch {
    return json({ error: "error" }, 500);
  }
}
