import { access } from "node:fs/promises";
import path from "node:path";
import { json } from "@/lib/http";

async function present(name: string) {
  try {
    await access(path.join(process.cwd(), "public", "downloads", name));
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

export async function GET() {
  return json({
    linux: await present("TSCloud-x86_64.AppImage"),
    windows: await present("TSCloud-Setup.exe"),
  });
}
