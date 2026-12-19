import { userQuotaBytes, userStorageBytes } from "./users";

export class QuotaExceeded extends Error {
  constructor() {
    super("quota");
  }
}

export async function assertQuota(ownerId: string, extraBytes: number) {
  if (extraBytes <= 0) return;
  const quota = await userQuotaBytes(ownerId);
  if (quota === null) return;
  const used = await userStorageBytes(ownerId);
  if (used + extraBytes > quota) throw new QuotaExceeded();
}
