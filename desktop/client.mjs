#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { login } from "./lib/api.mjs";
import { loadAccounts, saveAccounts } from "./lib/config.mjs";
import { defaultFolder } from "./lib/paths.mjs";
import { createRuntime } from "./lib/runtime.mjs";

const rl = readline.createInterface({ input, output });

async function ask(label, fallback = "") {
  const value = (await rl.question(fallback ? `${label} [${fallback}]: ` : `${label}: `)).trim();
  return value || fallback;
}

async function askSecret(label) {
  rl.pause();
  output.write(`${label}: `);
  const tty = Boolean(input.isTTY);
  if (tty) input.setRawMode(true);
  let value = "";
  await new Promise((resolve) => {
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\n" || ch === "\r") {
          input.off("data", onData);
          if (tty) input.setRawMode(false);
          output.write("\n");
          resolve();
          return;
        }
        if (ch === "\u0003") process.exit(1);
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    input.on("data", onData);
  });
  rl.resume();
  return value;
}

async function addFromPrompt(accounts) {
  const server = (await ask("Servidor", "http://127.0.0.1:43127")).replace(/\/$/, "");
  const name = await ask("Nome");
  const username = await ask("Utilizador ou email");
  const password = await askSecret("Palavra-passe");
  const folder = path.resolve(await ask("Pasta local", defaultFolder(name)));
  const mode = (await ask("Modo (drive/pasta)", "drive")) === "pasta" ? "folder" : "drive";
  let session;
  try {
    session = await login(server, username, password, name);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "totp_required") throw error;
    const totp = await ask("Código de autenticação");
    session = await login(server, username, password, name, { challenge: error.challenge, totp });
  }
  accounts.push({
    id: randomUUID(),
    name,
    server,
    username,
    token: session.token,
    folder,
    mode,
  });
  await saveAccounts(accounts);
}

async function main() {
  const headless = process.argv.includes("--headless");
  const accounts = await loadAccounts();
  if (!accounts.length && !headless) {
    await addFromPrompt(accounts);
  }
  if (!accounts.length) {
    console.error("Não há contas configuradas.");
    process.exit(1);
  }
  const runtime = createRuntime((line) => console.log(line));
  for (const account of accounts) {
    await runtime.start(account);
  }
  console.log("TSCloud a sincronizar. Prima Ctrl+C para sair.");
  const stop = async () => {
    await runtime.stopAll();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
