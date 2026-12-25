#!/usr/bin/env node
import { createConnection } from "node:net";
import { stdin, stdout, stderr, exit } from "node:process";

function unlockPath() {
  if (process.platform === "win32") return "\\\\.\\pipe\\tscloud-master";
  return "/tmp/tscloud-master.sock";
}

function askHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (chunk) => {
        data += chunk;
      });
      stdin.on("end", () => resolve(data.replace(/\r?\n$/, "")));
      stdin.on("error", reject);
      return;
    }
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\n" || char === "\r" || char === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          stdout.write("\n");
          exit(1);
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

function send(password) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(unlockPath());
    let buf = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => {
      socket.write(`${JSON.stringify({ password })}\n`);
    });
    socket.on("data", (chunk) => {
      buf += chunk;
    });
    socket.on("end", () => {
      try {
        resolve(JSON.parse(buf.trim() || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    socket.on("error", reject);
  });
}

const password = await askHidden("Unlock password: ");
if (!password) {
  stderr.write("Password required.\n");
  exit(1);
}

try {
  const result = await send(password);
  if (result.ok) {
    stdout.write("TSCloud unlocked.\n");
    exit(0);
  }
  if (result.error === "too_many") stderr.write("Too many attempts. Try again later.\n");
  else if (result.error === "not_locked") stderr.write("TSCloud is not waiting for an unlock password.\n");
  else stderr.write("Unlock failed.\n");
  exit(1);
} catch {
  stderr.write("Could not reach the TSCloud unlock channel. Is the server running?\n");
  exit(1);
}
