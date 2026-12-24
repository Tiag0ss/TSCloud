import fs from "node:fs";
import http from "node:http";
import https from "node:https";

const certPath = process.env.TLS_CERT_PATH?.trim();
const keyPath = process.env.TLS_KEY_PATH?.trim();
const tlsPort = Number(process.env.TLS_PORT?.trim() || "8443");
const targetPort = Number(process.env.PORT?.trim() || process.env.APP_PORT?.trim() || "43127");

if (!certPath || !keyPath) {
  console.error("TLS_CERT_PATH and TLS_KEY_PATH are required");
  process.exit(1);
}
if (!Number.isInteger(tlsPort) || tlsPort < 1 || tlsPort > 65535) {
  console.error("TLS_PORT is invalid");
  process.exit(1);
}

const hopByHop = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
]);

function requestHeaders(req) {
  const headers = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (!hopByHop.has(name) && value !== undefined) headers[name] = value;
  }
  headers["x-forwarded-proto"] = "https";
  headers["x-forwarded-host"] = req.headers.host || "";
  const remote = req.socket.remoteAddress || "";
  const previous = typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"] : "";
  headers["x-forwarded-for"] = previous ? `${previous}, ${remote}` : remote;
  return headers;
}

const server = https.createServer(
  {
    cert: fs.readFileSync(certPath),
    key: fs.readFileSync(keyPath),
  },
  (req, res) => {
    const proxy = http.request(
      {
        hostname: "127.0.0.1",
        port: targetPort,
        path: req.url,
        method: req.method,
        headers: requestHeaders(req),
      },
      (pres) => {
        res.writeHead(pres.statusCode || 502, pres.headers);
        pres.pipe(res);
      },
    );
    proxy.on("error", (error) => {
      console.error("TLS proxy upstream error", error instanceof Error ? error.message : error);
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(proxy);
  },
);

server.listen(tlsPort, "0.0.0.0", () => {
  console.log(`TLS listening on ${tlsPort}`);
});
