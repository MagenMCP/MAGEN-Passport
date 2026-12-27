// Local test server: node serve.mjs <folder> <port>. Sends the CORS header hosts send.
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { resolve, extname, sep } from "node:path";
const root = resolve(process.argv[2]), port = Number(process.argv[3]);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  const f = resolve(root, "." + p);
  if (!f.startsWith(root + sep)) { r.writeHead(403).end(); return; }
  try { const d = await readFile(f); r.writeHead(200, { "Content-Type": types[extname(f)] || "text/plain", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache" }).end(d); }
  catch { r.writeHead(404, { "Access-Control-Allow-Origin": "*" }).end("Not found"); }
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
