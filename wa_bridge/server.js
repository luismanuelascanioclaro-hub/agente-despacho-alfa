// Puente Local de Envio Directo de WhatsApp - Alfa Transportes S.A.
// Corre en http://127.0.0.1:3845 usando Chrome/Edge en modo invisible (headless)
// Permite enviar tarjetas individuales o en lote una por una sin abrir WhatsApp.

const http = require("http");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
const { Client, LocalAuth } = require("whatsapp-web.js");

const PORT = 3845;
const AUTH_DIR = path.join(__dirname, "auth_session");

let client = null;
let connState = "STARTING"; // STARTING | QR | AUTHENTICATED | CONNECTED | DISCONNECTED
let qrDataUrl = null;
let qrSeq = 0;
let qrUpdatedAt = "";
let connectedUser = null;

// Estado del lote en curso (envio uno por uno)
let batchState = {
  running: false,
  cancelRequested: false,
  total: 0,
  processed: 0,
  sent: 0,
  failed: 0,
  currentLabel: "",
  delayMs: 4000,
  results: [] // { cardId, interno, phone, ok, error, at }
};

function findSystemBrowser() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function cleanColPhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && digits.startsWith("3")) {
    digits = "57" + digits;
  }
  return digits;
}

function nowHm() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startWhatsApp() {
  connState = "STARTING";
  qrDataUrl = null;
  connectedUser = null;

  const executablePath = findSystemBrowser();
  console.log("[ALFA-WA] Iniciando motor invisible con navegador:", executablePath || "Chromium integrado");

  client = new Client({
    authStrategy: new LocalAuth({ dataPath: AUTH_DIR }),
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    puppeteer: {
      headless: "new",
      executablePath,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-blink-features=AutomationControlled",
        "--window-size=1280,800"
      ]
    }
  });

  client.on("qr", async (qr) => {
    connState = "QR";
    connectedUser = null;
    qrSeq += 1;
    qrUpdatedAt = nowHm();
    try {
      qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
    } catch (e) {
      qrDataUrl = null;
    }
    console.log(`[ALFA-WA] QR #${qrSeq} listo (${qrUpdatedAt}). Escanealo en '4. WhatsApp Conductores'.`);
  });

  client.on("authenticated", () => {
    connState = "AUTHENTICATED";
    qrDataUrl = null;
    console.log("[ALFA-WA] Celular autenticado! Cargando chats y finalizando conexion...");
  });

  client.on("ready", () => {
    connState = "CONNECTED";
    qrDataUrl = null;
    const info = client.info || {};
    connectedUser = {
      phone: info.wid && info.wid.user ? info.wid.user : "",
      name: info.pushname || "Despacho Alfa"
    };
    console.log(`[ALFA-WA] CONECTADO correctamente como +${connectedUser.phone} (${connectedUser.name})`);
  });

  client.on("auth_failure", (msg) => {
    connState = "DISCONNECTED";
    connectedUser = null;
    console.error("[ALFA-WA] Fallo de autenticacion:", msg);
  });

  client.on("disconnected", (reason) => {
    connState = "DISCONNECTED";
    connectedUser = null;
    qrDataUrl = null;
    console.log("[ALFA-WA] Desconectado:", reason, "- Reiniciando en 4s...");
    setTimeout(() => {
      try {
        client.destroy();
      } catch (e) {}
      startWhatsApp();
    }, 4000);
  });

  client.initialize().catch((err) => {
    console.error("[ALFA-WA] Error inicializando cliente:", err.message || err);
    connState = "DISCONNECTED";
  });
}

async function sendSingleMessage(phoneRaw, message) {
  if (!client || connState !== "CONNECTED") {
    throw new Error("Puente WhatsApp no esta conectado. Escanee el QR primero.");
  }
  const digits = cleanColPhone(phoneRaw);
  if (!digits || digits.length < 10) {
    throw new Error("Numero de telefono invalido o vacio.");
  }

  const numberId = await client.getNumberId(digits);
  if (!numberId || !numberId._serialized) {
    throw new Error(`El numero +${digits} no tiene WhatsApp activo.`);
  }

  await client.sendMessage(numberId._serialized, String(message || ""));
  return { ok: true, phone: digits, at: nowHm() };
}

async function runBatchWorker(items, delayMs) {
  batchState = {
    running: true,
    cancelRequested: false,
    total: items.length,
    processed: 0,
    sent: 0,
    failed: 0,
    currentLabel: "",
    delayMs: Math.max(2000, Math.min(20000, Number(delayMs) || 4000)),
    results: []
  };

  for (let i = 0; i < items.length; i++) {
    if (batchState.cancelRequested) {
      console.log("[ALFA-WA] Lote cancelado por el despachador.");
      break;
    }
    const it = items[i];
    batchState.currentLabel = `${it.cardId || ""} #${it.interno || ""} (${it.phone || ""})`;

    try {
      const res = await sendSingleMessage(it.phone, it.message);
      batchState.sent++;
      batchState.results.push({
        cardId: it.cardId || "",
        interno: it.interno || "",
        phone: res.phone,
        ok: true,
        at: res.at
      });
      console.log(`[ALFA-WA] [${i + 1}/${items.length}] Enviado a ${batchState.currentLabel}`);
    } catch (err) {
      batchState.failed++;
      batchState.results.push({
        cardId: it.cardId || "",
        interno: it.interno || "",
        phone: it.phone || "",
        ok: false,
        error: err.message || String(err),
        at: nowHm()
      });
      console.log(`[ALFA-WA] [${i + 1}/${items.length}] Error en ${batchState.currentLabel}: ${err.message}`);
    }

    batchState.processed++;

    if (i < items.length - 1 && !batchState.cancelRequested) {
      // Pausa anti-bloqueo con leve variacion natural (+0 a +800ms)
      const jitter = Math.floor(Math.random() * 800);
      await sleep(batchState.delayMs + jitter);
    }
  }

  batchState.running = false;
  batchState.currentLabel = "";
  console.log(`[ALFA-WA] Lote finalizado: ${batchState.sent} enviados, ${batchState.failed} con error.`);
}

function sendJson(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Private-Network": "true"
  });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) reject(new Error("Payload demasiado grande"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(new Error("JSON invalido"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Private-Network": "true"
    });
    return res.end();
  }

  const url = (req.url || "").split("?")[0];

  if (req.method === "GET" && url === "/status") {
    return sendJson(res, 200, {
      ok: true,
      status: connState,
      ready: connState === "CONNECTED",
      user: connectedUser,
      qrDataUrl,
      qrSeq,
      qrUpdatedAt,
      batch: {
        running: batchState.running,
        total: batchState.total,
        processed: batchState.processed,
        sent: batchState.sent,
        failed: batchState.failed,
        currentLabel: batchState.currentLabel,
        delayMs: batchState.delayMs
      }
    });
  }

  if (req.method === "GET" && url === "/batch-status") {
    return sendJson(res, 200, { ok: true, batch: batchState });
  }

  if (req.method === "POST" && url === "/send") {
    try {
      const body = await readBody(req);
      const result = await sendSingleMessage(body.phone, body.message);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.method === "POST" && url === "/send-batch") {
    try {
      if (batchState.running) {
        return sendJson(res, 409, { ok: false, error: "Ya hay un envio masivo en curso." });
      }
      if (connState !== "CONNECTED") {
        return sendJson(res, 400, { ok: false, error: "Puente WhatsApp no conectado. Escanee el QR primero." });
      }
      const body = await readBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) {
        return sendJson(res, 400, { ok: false, error: "No hay tarjetas con telefono valido para enviar." });
      }
      const delayMs = Number(body.delayMs) || 4000;
      runBatchWorker(items, delayMs);
      return sendJson(res, 200, { ok: true, started: true, total: items.length, delayMs });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || String(err) });
    }
  }

  if (req.method === "POST" && url === "/cancel-batch") {
    batchState.cancelRequested = true;
    return sendJson(res, 200, { ok: true, cancelling: true });
  }

  if (req.method === "POST" && url === "/logout") {
    try {
      if (client) await client.logout();
    } catch (e) {}
    try {
      if (client) await client.destroy();
    } catch (e) {}
    try {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    } catch (e) {}
    connState = "DISCONNECTED";
    connectedUser = null;
    qrDataUrl = null;
    setTimeout(startWhatsApp, 1500);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { ok: false, error: "Ruta no encontrada" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("==========================================================");
  console.log("  PUENTE WHATSAPP DIRECTO - ALFA TRANSPORTES S.A.");
  console.log(`  Escuchando en http://127.0.0.1:${PORT}`);
  console.log("  No cierre esta ventana mientras envie tarjetas directas.");
  console.log("==========================================================");
  startWhatsApp();
});
