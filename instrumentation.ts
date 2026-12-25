export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { migrate } = await import("./lib/schema");
    const { ensureDataDir } = await import("./lib/crypto");
    const { initMasterKey } = await import("./lib/masterKey");
    const { startUnlockServer } = await import("./lib/masterUnlock");
    await migrate();
    await ensureDataDir();
    await initMasterKey();
    await startUnlockServer();
  }
}
