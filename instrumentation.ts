export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { migrate } = await import("./lib/schema");
    const { masterKey, ensureDataDir } = await import("./lib/crypto");
    await migrate();
    await masterKey();
    await ensureDataDir();
  }
}
