const crypto = require("crypto");
// Servidor Cloud de Producción (Render.com) - Agente de Despacho y Recaudos Alfa Transportes S.A.
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const os = require("os");

const PORT = parseInt(process.env.PORT || "3000", 10);
const ROOT_DIR = __dirname;
const DATA_DIR = process.env.RENDER_DISK_PATH || path.join(ROOT_DIR, "cloud_data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const SNAPSHOT_FILE = path.join(DATA_DIR, "live_snapshot.json");
const RTDB_FILE = path.join(DATA_DIR, "rtdb.json");

let liveSnapshot = null;
let rtdbTree = {};

try {
  if (fs.existsSync(SNAPSHOT_FILE)) {
    liveSnapshot = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
  }
} catch (e) {}

try {
  if (fs.existsSync(RTDB_FILE)) {
    rtdbTree = JSON.parse(fs.readFileSync(RTDB_FILE, "utf8")) || {};
  }
} catch (e) {}

let rtdbSaveTimer = null;
function scheduleRtdbSave() {
  if (rtdbSaveTimer) return;
  rtdbSaveTimer = setTimeout(() => {
    rtdbSaveTimer = null;
    try {
      fs.writeFileSync(RTDB_FILE, JSON.stringify(rtdbTree), "utf8");
    } catch (e) {}
  }, 1500);
}

let snapSaveTimer = null;
function scheduleSnapshotSave() {
  if (snapSaveTimer) return;
  snapSaveTimer = setTimeout(() => {
    snapSaveTimer = null;
    if (!liveSnapshot) return;
    try {
      fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(liveSnapshot), "utf8");
    } catch (e) {}
  }, 1500);
}

// Clientes SSE conectados (Pantalla TV Sala + Celulares Conductores)
const sseClients = new Set();
setInterval(() => {
  for (const res of sseClients) {
    try { res.write(": heartbeat\n\n"); } catch (e) { sseClients.delete(res); }
  }
}, 20000);

function broadcastSnapshot(snap) {
  const payload = "data: " + JSON.stringify(snap) + "\n\n";
  for (const res of sseClients) {
    try { res.write(payload); } catch (e) { sseClients.delete(res); }
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg"]);

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function sendJson(res, status, data) {
  setCors(res);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 8 * 1024 * 1024) {
        reject(new Error("Payload excede 8MB"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

// Operaciones estilo Firebase Realtime Database sobre rtdbTree
function getAtPath(segs) {
  let cur = rtdbTree;
  for (const s of segs) {
    if (cur === null || typeof cur !== "object" || !(s in cur)) return null;
    cur = cur[s];
  }
  return cur === undefined ? null : cur;
}

function setAtPath(segs, val) {
  if (segs.length === 0) {
    rtdbTree = (val && typeof val === "object") ? val : {};
    return rtdbTree;
  }
  let cur = rtdbTree;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i];
    if (!cur[s] || typeof cur[s] !== "object") cur[s] = {};
    cur = cur[s];
  }
  const last = segs[segs.length - 1];
  if (val === null) delete cur[last];
  else cur[last] = val;
  return val;
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const parsedUrl = new URL(req.url || "/", "http://localhost");
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // 1. Healthcheck para Render
  if (req.method === "GET" && pathname === "/api/local-ip") {
    const nets = os.networkInterfaces();
    let ip = "";
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === "IPv4" && !net.internal) {
          ip = net.address;
          break;
        }
      }
      if (ip) break;
    }
    return sendJson(res, 200, { ok: true, ip });
  }

  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "agente-despacho-alfa",
      uptimeSec: Math.round(process.uptime()),
      sseClients: sseClients.size,
      hasLiveSnapshot: Boolean(liveSnapshot),
      timestamp: new Date().toISOString()
    });
  }


  // 1b. Respaldo incremental para sincronizar Render -> Servidor Local cada minuto si hubo cambios
  if (req.method === "GET" && pathname === "/api/cloud-backup") {
    const payloadObj = { liveSnapshot, rtdbTree };
    const rawStr = JSON.stringify(payloadObj);
    const hash = crypto.createHash("sha256").update(rawStr).digest("hex").slice(0, 16);
    const since = parsedUrl.searchParams.get("since") || "";
    if (since && since === hash) {
      return sendJson(res, 200, { ok: true, changed: false, hash });
    }
    return sendJson(res, 200, {
      ok: true,
      changed: true,
      hash,
      updatedAt: new Date().toISOString(),
      liveSnapshot,
      rtdbTree
    });
  }

  // 2. Sincronización en Vivo (Pantalla TV Sala + Vista Móvil Conductores)
  if (pathname === "/api/live-snapshot") {
    if (req.method === "GET") {
      return sendJson(res, 200, liveSnapshot || { ok: true, empty: true });
    }
    if (req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        if (body && typeof body === "object") {
          liveSnapshot = body;
          scheduleSnapshotSave();
          broadcastSnapshot(liveSnapshot);
        }
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }
  }

  if (req.method === "GET" && pathname === "/api/live-stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write(": connected\n\n");
    if (liveSnapshot) {
      res.write("data: " + JSON.stringify(liveSnapshot) + "\n\n");
    }
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  // 3. Endpoint GPS Cloud compatible con Firebase Realtime Database REST (/api/rtdb/*.json)
  if (pathname.startsWith("/api/rtdb/")) {
    const rel = pathname.slice("/api/rtdb/".length).replace(/\.json$/i, "");
    const segs = rel.split("/").filter(Boolean);

    if (req.method === "GET") {
      return sendJson(res, 200, getAtPath(segs));
    }
    if (req.method === "DELETE") {
      setAtPath(segs, null);
      scheduleRtdbSave();
      return sendJson(res, 200, null);
    }
    try {
      const body = await readJsonBody(req);
      if (req.method === "PUT") {
        setAtPath(segs, body);
        scheduleRtdbSave();
        return sendJson(res, 200, body);
      }
      if (req.method === "PATCH") {
        const existing = getAtPath(segs);
        const merged = Object.assign({}, (existing && typeof existing === "object") ? existing : {}, body || {});
        setAtPath(segs, merged);
        scheduleRtdbSave();
        return sendJson(res, 200, merged);
      }
      if (req.method === "POST") {
        const id = "k_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
        setAtPath([...segs, id], body);
        scheduleRtdbSave();
        return sendJson(res, 200, { name: id });
      }
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 4. Servidor de Archivos Estáticos (Agente Despacho + Pantalla TV + Conductores + Recaudos)
  let relPath = pathname;
  if (relPath === "/" || relPath === "") relPath = "/index.html";
  if (relPath === "/recaudos" || relPath === "/recaudos/") relPath = "/recaudos/admin.html";
  if (relPath === "/tv") relPath = "/pantalla_tv.html";
  if (relPath === "/conductor") relPath = "/vista_conductor.html";
  if (relPath === "/gps-conductor") relPath = "/APP_CONDUCTOR_ALFA.html";

  // Evitar acceso a carpetas privadas o sesiones locales
  if (relPath.startsWith("/wa_bridge/") || relPath.startsWith("/cloud_data/") || relPath.startsWith("/.git")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  const safeRel = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, "").replace(/^[\/\\]+/, "");
  let filePath = path.join(ROOT_DIR, safeRel);

  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    const idxAdmin = path.join(filePath, "admin.html");
    const idxHtml = path.join(filePath, "index.html");
    filePath = fs.existsSync(idxHtml) ? idxHtml : idxAdmin;
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Archivo no encontrado: " + pathname);
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const acceptEncoding = String(req.headers["accept-encoding"] || "");

  const headers = {
    "Content-Type": contentType,
    "Cache-Control": "no-cache, must-revalidate"
  };

  if (COMPRESSIBLE.has(ext) && acceptEncoding.includes("gzip")) {
    headers["Content-Encoding"] = "gzip";
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(zlib.createGzip()).pipe(res);
  } else {
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("==============================================================");
  console.log("  AGENTE INTELIGENTE DE DESPACHO Y RECAUDOS - ALFA S.A.");
  console.log("  Servidor Cloud Render activo en puerto: " + PORT);
  console.log("  • Panel Principal:   http://localhost:" + PORT + "/");
  console.log("  • Pantalla TV Sala:  http://localhost:" + PORT + "/pantalla_tv.html");
  console.log("  • Vista Conductor:   http://localhost:" + PORT + "/vista_conductor.html");
  console.log("  • App GPS Conductor: http://localhost:" + PORT + "/APP_CONDUCTOR_ALFA.html");
  console.log("  • Recaudos y Póliza: http://localhost:" + PORT + "/recaudos/admin.html");
  console.log("==============================================================");
});
