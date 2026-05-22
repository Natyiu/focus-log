const http = require("http");
const fs = require("fs");
const path = require("path");
const root = __dirname;
const initialPort = Number(process.env.PORT || 3000);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  let pathname = decodeURIComponent(requestUrl.pathname);
  if (pathname === "/") {
    pathname = "/index.html";
  }

  const filePath = path.join(root, pathname);
  const normalized = path.normalize(filePath);

  if (!normalized.startsWith(root)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(normalized, (error, data) => {
    if (error) {
      const fallbackPath = path.join(root, "index.html");
      fs.readFile(fallbackPath, (fallbackError, fallbackData) => {
        if (fallbackError) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not found");
          return;
        }

        res.writeHead(200, { "Content-Type": mimeTypes[".html"] });
        res.end(fallbackData);
      });
      return;
    }

    const contentType = mimeTypes[path.extname(normalized).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

let currentPort = initialPort;
let hasLogged = false;

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    currentPort += 1;
    server.listen(currentPort, "127.0.0.1");
    return;
  }

  throw error;
});

server.on("listening", () => {
  if (hasLogged) {
    return;
  }
  hasLogged = true;
  console.log(`Focus Mode running at http://127.0.0.1:${currentPort}`);
});

server.listen(currentPort, "127.0.0.1");
