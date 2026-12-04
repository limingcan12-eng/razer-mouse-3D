import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {createServer} from "node:http";
import {extname, resolve, sep} from "node:path";

const production = process.argv.includes("--dist");
const root = production ? resolve(import.meta.dirname, "dist") : import.meta.dirname;
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};
const routes = new Set(["/index.html", "/style.css", "/viewer.js", "/motion.js"]);
const port = Number(process.env.PORT || (production ? 4173 : 5173));

function videoRange(range, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && end < size
    ? {start, end}
    : null;
}

const server = createServer(async (request, response) => {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.writeHead(405, {Allow: "GET, HEAD"}).end();
    return;
  }

  try {
    let route = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (route === "/") route = "/index.html";
    const known = routes.has(route) || /^\/assets\/[\w.-]+$/.test(route) ||
      /^\/vendor\/(three|gsap)\/[\w./-]+\.js$/.test(route);
    if (!known || route.split("/").includes("..")) {
      response.writeHead(404).end();
      return;
    }
    const developmentRoute = route.replace(
      /^\/vendor\/three\/(three\.(?:module|core)\.js)$/,
      "/vendor/three/build/$1",
    );
    const servedRoute = production ? route : developmentRoute.replace(/^\/vendor\//, "/node_modules/");
    const file = resolve(root, "." + servedRoute);
    const metadata = await stat(file);
    if (!file.startsWith(root + sep) || !metadata.isFile()) {
      response.writeHead(404).end();
      return;
    }
    const extension = extname(file);
    const headers = {
      "Content-Type": mime[extension] || "application/octet-stream",
      "Content-Length": metadata.size,
      "X-Content-Type-Options": "nosniff",
    };
    let range;
    if (extension === ".mp4") {
      headers["Accept-Ranges"] = "bytes";
      if (request.headers.range) {
        range = videoRange(request.headers.range, metadata.size);
        if (!range) {
          response.writeHead(416, {"Content-Range": `bytes */${metadata.size}`}).end();
          return;
        }
        headers["Content-Range"] = `bytes ${range.start}-${range.end}/${metadata.size}`;
        headers["Content-Length"] = range.end - range.start + 1;
      }
    }
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === "HEAD") response.end();
    else createReadStream(file, range).on("error", () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Local viewer: http://127.0.0.1:${port}/`);
});
