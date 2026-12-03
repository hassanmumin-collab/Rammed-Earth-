// Production-like static server for the built site (dist). Compresses text files with brotli or gzip like a real static host does,
// so load-time tests measure what visitors would download. Usage: node scripts/serve-dist.mjs [port]
import { createServer } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve("dist");
const port = Number(process.argv[2] ?? 4321);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".woff2": "font/woff2" };
const compressible = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml"]);
const cache = new Map();

// Compress everything once at start-up, like a host that serves pre-compressed files, so timing tests do not include compression time.
async function warm(dir) {
  for (const name of await readdir(dir)) {
    const f = join(dir, name);
    if ((await stat(f)).isDirectory()) { await warm(f); continue; }
    if (!compressible.has(extname(f))) continue;
    const raw = await readFile(f);
    cache.set(`${f}|br`, brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
    cache.set(`${f}|gzip`, gzipSync(raw));
  }
}
await warm(root);

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = normalize(join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    let s = await stat(file).catch(() => null);
    if (s?.isDirectory()) { file = join(file, "index.html"); s = await stat(file).catch(() => null); }
    if (!s) { const nf = join(root, "404.html"); const body = await readFile(nf).catch(() => Buffer.from("Not found")); res.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end(body); return; }
    const ext = extname(file);
    const accept = String(req.headers["accept-encoding"] ?? "");
    const enc = compressible.has(ext) ? (accept.includes("br") ? "br" : accept.includes("gzip") ? "gzip" : "") : "";
    const key = `${file}|${enc}`;
    let body = cache.get(key);
    if (!body) {
      const raw = await readFile(file);
      body = enc === "br" ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : enc === "gzip" ? gzipSync(raw) : raw;
      cache.set(key, body);
    }
    const headers = { "content-type": types[ext] ?? "application/octet-stream", "content-length": body.length, vary: "accept-encoding", "accept-ranges": "bytes" };
    if (enc) headers["content-encoding"] = enc;
    // Byte ranges, so a browser can seek inside a video (hosts such as Netlify do this too).
    const range = !enc && /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    if (range) {
      let start = range[1] === "" ? body.length - Number(range[2]) : Number(range[1]);
      let end = range[1] === "" || range[2] === "" ? body.length - 1 : Number(range[2]);
      end = Math.min(end, body.length - 1);
      if (!(start >= 0 && start <= end)) { res.writeHead(416, { "content-range": `bytes */${body.length}` }).end(); return; }
      res.writeHead(206, { ...headers, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${body.length}` }).end(body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, headers).end(body);
  } catch (e) { res.writeHead(500).end(String(e)); }
}).listen(port, () => console.log(`serving dist on http://localhost:${port}`));
