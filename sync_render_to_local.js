// Sincronizador Automático Render -> Servidor Local (cada 60 segundos, solo si hay cambios)
const https = require("https");
const fs = require("fs");
const path = require("path");

const RENDER_URL = "https://agente-despacho-alfa.onrender.com";
const DATA_DIR = path.join(__dirname, "cloud_data");
const SNAPSHOT_FILE = path.join(DATA_DIR, "live_snapshot.json");
const RTDB_FILE = path.join(DATA_DIR, "rtdb.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

let lastHash = "";

function checkAndSync() {
  const url = RENDER_URL + "/api/cloud-backup?since=" + encodeURIComponent(lastHash);
  https.get(url, (res) => {
    let raw = "";
    res.on("data", (c) => (raw += c));
    res.on("end", () => {
      try {
        const data = JSON.parse(raw);
        if (!data || !data.ok) return;
        const hm = new Date().toTimeString().slice(0, 8);
        if (!data.changed) {
          console.log("[" + hm + "] Sin cambios en Render (hash " + data.hash + ").");
          return;
        }
        lastHash = data.hash;
        if (data.liveSnapshot) {
          fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(data.liveSnapshot), "utf8");
        }
        if (data.rtdbTree) {
          fs.writeFileSync(RTDB_FILE, JSON.stringify(data.rtdbTree), "utf8");
        }
        console.log("[" + hm + "] ✅ Cambios descargados y guardados en cloud_data/ (hash " + data.hash + ").");
      } catch (e) {
        console.log("[SYNC] Respuesta no válida:", e.message);
      }
    });
  }).on("error", (err) => {
    console.log("[SYNC] Esperando conexión a Render:", err.message);
  });
}

console.log("==============================================================");
console.log("  SINCRONIZADOR AUTOMÁTICO RENDER -> PC LOCAL (Cada 60s)");
console.log("  Origen: " + RENDER_URL);
console.log("  Destino: " + DATA_DIR);
console.log("==============================================================");
checkAndSync();
setInterval(checkAndSync, 60000);
