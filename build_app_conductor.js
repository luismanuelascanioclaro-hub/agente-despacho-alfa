// Genera APP_CONDUCTOR_ALFA.html en un solo archivo autocontenido (CSS + jsQR + protocolo WhatsApp + rutas)
// Listo para enviarse de celular a celular por WhatsApp y funcionar 100% sin internet.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname);
const jsqrCode = fs.readFileSync(path.join(root, "js/vendor/jsQR.js"), "utf8");
const waProtoCode = fs.readFileSync(path.join(root, "js/wa_protocol.js"), "utf8");

// Cargar flota, rutas y puntos de control GPS oficiales para embeberlos en el archivo único
global.window = {};
require(path.join(root, "js/fleet_data.js"));
require(path.join(root, "js/master_schedules.js"));
require(path.join(root, "js/gps_tracker.js"));

const gpsLandmarks = Object.entries(window.AlfaGpsTracker.LANDMARKS || {}).map(([k, v]) => ({
  k,
  n: v.name,
  lat: v.lat,
  lng: v.lng,
  r: v.radiusM || 220
}));

const fleetMini = window.ALFA_FLEET_DEFAULT.map((v) => ({
  i: String(v.interno),
  p: v.placa,
  c: v.conductor
}));

const routeMap = {};
[...window.ALFA_ROUTES_CONFIG.DIRECTOS, ...window.ALFA_ROUTES_CONFIG.AGUAS_CLARAS].forEach((r) => {
  if (!routeMap[r.code]) {
    routeMap[r.code] = {
      id: r.id,
      color: r.color,
      cps: (r.checkpoints || []).map((cp) => cp.label)
    };
  }
});

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
  <title>App Conductor Alfa S.A. · Control QR</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
      background: #090d16;
      color: #f8fafc;
      padding-bottom: 36px;
    }
    .wrap { max-width: 480px; margin: 0 auto; padding: 14px; }
    .card {
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 20px;
      padding: 15px;
      margin-bottom: 14px;
    }
    .hero {
      background: linear-gradient(135deg, #1e3a8a 0%, #0f172a 55%, #064e3b 100%);
      border: 1px solid #334155;
    }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .small { font-size: 12px; color: #94a3b8; }
    .tiny { font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 800; letter-spacing: .4px; }
    h1 { margin: 2px 0 0; font-size: 19px; font-weight: 900; }
    h2 { margin: 0 0 10px; font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: .4px; }
    select, input, textarea {
      width: 100%;
      background: #030712;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 10px 12px;
      font-size: 14px;
      font-family: inherit;
    }
    textarea { min-height: 76px; resize: vertical; font-size: 12px; }
    .btn {
      display: block;
      width: 100%;
      border: 0;
      border-radius: 16px;
      padding: 14px;
      font-size: 15px;
      font-weight: 900;
      cursor: pointer;
      text-align: center;
      color: #fff;
    }
    .btn-green { background: #059669; }
    .btn-green:active { background: #047857; }
    .btn-blue { background: #2563eb; }
    .btn-blue:active { background: #1d4ed8; }
    .btn-dark { background: #1f2937; color: #e2e8f0; padding: 10px; font-size: 13px; }
    .btn-wa { background: #16a34a; }
    .btn-sm { padding: 9px 12px; font-size: 13px; border-radius: 12px; width: auto; display: inline-block; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .hidden { display: none !important; }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
    }
    .b-ok { background: #064e3b; color: #6ee7b7; border: 1px solid #10b981; }
    .b-late { background: #4c0519; color: #fda4af; border: 1px solid #f43f5e; }
    .b-early { background: #451a03; color: #fcd34d; border: 1px solid #f59e0b; }
    .b-info { background: #172554; color: #93c5fd; border: 1px solid #3b82f6; }
    .res-box { border-radius: 20px; padding: 15px; margin-bottom: 14px; border: 2px solid; }
    .trip-item {
      background: #030712;
      border: 1px solid #1e293b;
      border-radius: 14px;
      padding: 10px 12px;
      margin-bottom: 8px;
    }
    .cp-pill {
      display: inline-block;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 8px;
      padding: 3px 7px;
      font-size: 11px;
      margin: 3px 4px 0 0;
    }
    video { width: 100%; border-radius: 14px; background: #000; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="wrap">

    <!-- Encabezado -->
    <div class="card hero">
      <div class="row">
        <div>
          <div class="tiny" style="color:#34d399;">ALFA TRANSPORTES S.A. · OCAÑA</div>
          <h1>App Conductor · Control QR</h1>
        </div>
        <div style="text-align:right;">
          <div id="clock" class="mono" style="font-size:20px;font-weight:900;">00:00:00</div>
          <div id="today-lbl" class="small"></div>
        </div>
      </div>

      <div style="margin-top:12px;">
        <div class="tiny" style="margin-bottom:4px;color:#cbd5e1;">Mi número interno</div>
        <select id="sel-interno"></select>
      </div>
    </div>

    <!-- Resultado del último escaneo -->
    <div id="result-box" class="hidden"></div>

    <!-- Botón Principal de Escaneo QR (Foto funciona 100% offline en file:// y content://) -->
    <div class="card">
      <h2>1. Registrar paso por punto de control</h2>
      <label for="qr-photo-input" class="btn btn-green" style="margin-bottom:8px;">
        📷 ESCANEAR QR DEL PUNTO (CÁMARA)
      </label>
      <input id="qr-photo-input" type="file" accept="image/*" capture="environment" class="hidden">

      <div class="grid2" style="margin-bottom:8px;">
        <button id="btn-live-cam" class="btn btn-dark" type="button">🎥 Escáner en vivo</button>
        <button id="btn-toggle-manual" class="btn btn-dark" type="button">⌨ Código manual</button>
      </div>

      <div id="live-cam-wrap" class="hidden">
        <video id="live-video" muted playsinline></video>
        <button id="btn-stop-cam" class="btn btn-dark" style="margin-top:6px;" type="button">Cerrar cámara</button>
      </div>

      <div id="manual-wrap" class="hidden" style="margin-top:8px;">
        <div class="row">
          <input id="manual-code" placeholder="Ej: ALFA|P|13|2">
          <button id="btn-manual-ok" class="btn btn-blue btn-sm" type="button">OK</button>
        </div>
      </div>
      <div class="small" style="margin-top:6px;">
        Apunte al QR pegado en el punto de control y tome la foto. Funciona sin internet.
      </div>
    </div>

    <!-- Paso 2: Cargar Tarjeta del Día desde WhatsApp -->
    <div class="card">
      <div class="row" style="margin-bottom:6px;">
        <h2 style="margin:0;">2. Mi tarjeta del día (WhatsApp)</h2>
        <span id="card-status" class="badge b-info">Sin cargar</span>
      </div>
      <div id="card-paste-wrap">
        <textarea id="wa-card-input" placeholder="Pegue aquí el mensaje completo de su tarjeta que le enviaron por WhatsApp a las 5:00 AM..."></textarea>
        <button id="btn-load-card" class="btn btn-blue" style="margin-top:8px;padding:11px;font-size:14px;" type="button">
          📥 CARGAR MIS HORARIOS DE HOY
        </button>
      </div>
      <div id="my-schedule" style="margin-top:10px;"></div>
    </div>

    <!-- Paso 3: Mis registros de hoy y envío al despacho por WhatsApp -->
    <div class="card">
      <div class="row" style="margin-bottom:8px;">
        <h2 style="margin:0;">3. Enviar reportes al despacho</h2>
        <span id="scan-count" class="badge b-ok">0 lecturas</span>
      </div>
      <div class="small" style="margin-bottom:8px;">
        WhatsApp del despacho (opcional):
        <input id="dispatch-phone" type="tel" placeholder="3XX XXX XXXX" style="margin-top:4px;padding:8px 10px;font-size:13px;">
      </div>
      <button id="btn-send-wa" class="btn btn-wa" style="margin-bottom:8px;" type="button">
        📲 ENVIAR LECTURAS DE HOY POR WHATSAPP
      </button>
      <button id="btn-copy-wa" class="btn btn-dark" style="margin-bottom:10px;" type="button">
        📋 Copiar texto del reporte
      </button>
      <div id="history-list"></div>
    </div>

    <div class="card">
      <div class="row" style="margin-bottom:8px;">
        <h2 style="margin:0;">4. Rastreo GPS Automático y Recorridos</h2>
        <span id="gps-badge" class="badge b-info">Iniciando GPS...</span>
      </div>
      <div class="row" style="margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <span id="gps-net-badge" class="badge b-info">Verificando red...</span>
        <span id="gps-pending-badge" class="badge b-early">0 pendientes</span>
        <span id="gps-total-badge" class="badge b-ok">0 puntos hoy</span>
      </div>
      <div id="gps-status-txt" class="small" style="margin-bottom:8px;">
        El GPS se activa automáticamente al abrir la app y guarda el recorrido con hora y puntos de control aunque no haya internet.
      </div>
      <div id="gps-last-cp" class="trip-item hidden" style="margin-bottom:8px;font-size:12px;"></div>
      <div class="small" style="margin-bottom:8px;">
        URL Firebase del despacho (se guarda 1 sola vez para descarga automática):
        <input id="gps-fb-url" type="url" placeholder="https://tu-proyecto-default-rtdb.firebaseio.com" style="margin-top:4px;padding:8px 10px;font-size:12px;">
      </div>
      <div class="grid2" style="margin-bottom:8px;">
        <button id="btn-gps-sync" class="btn btn-green" style="padding:11px;font-size:13px;" type="button">
          🔄 SINCRONIZAR AHORA
        </button>
        <button id="btn-gps-toggle" class="btn btn-dark" style="padding:11px;font-size:13px;" type="button">
          📡 Reiniciar GPS
        </button>
      </div>
      <button id="btn-gps-wa" class="btn btn-dark" style="margin-bottom:8px;" type="button">
        📲 Enviar recorrido GPS de hoy por WhatsApp
      </button>
      <div id="gps-cp-list"></div>
    </div>

  </div>

  <!-- Librerías embebidas (100% offline) -->
  <script>${jsqrCode}</script>
  <script>${waProtoCode}</script>
  <script>
    (function () {
      const FLEET = ${JSON.stringify(fleetMini)};
      const ROUTES = ${JSON.stringify(routeMap)};
      const GPS_LANDMARKS = ${JSON.stringify(gpsLandmarks)};
      const KEY_INT = "alfa_app_interno_v1";
      const KEY_CARD = "alfa_app_card_v1";
      const KEY_SCANS = "alfa_app_scans_v1_";
      const KEY_DPHONE = "alfa_app_dphone_v1";
      const KEY_GPS_FB = "alfa_app_gps_fb_v1";
      const KEY_GPS_QUEUE = "alfa_app_gps_queue_v1";
      const KEY_GPS_DAY = "alfa_app_gps_day_v1_";

      let stopLive = null;
      let gpsWatchId = null;
      let gpsWakeLock = null;
      let gpsLastRecordMs = 0;
      let gpsLastLat = null;
      let gpsLastLng = null;
      let gpsSyncing = false;
      let gpsLastPushMs = 0;

      function todayISO() {
        const d = new Date();
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      }
      function nowMin() {
        const d = new Date();
        return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
      }
      function minToHm(m) {
        const t = Math.max(0, Math.floor(m));
        return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
      }
      function getPointMeta(code, idx) {
        const r = ROUTES[String(code)];
        return {
          route: r ? r.id : "Ruta " + code,
          color: r ? r.color : "#38bdf8",
          label: r && r.cps[idx] ? r.cps[idx] : "Punto " + (idx + 1)
        };
      }
      function loadCard() {
        try {
          const c = JSON.parse(localStorage.getItem(KEY_CARD) || "null");
          return c && c.date === todayISO() ? c : null;
        } catch (e) { return null; }
      }
      function loadScans() {
        try { return JSON.parse(localStorage.getItem(KEY_SCANS + todayISO()) || "[]"); }
        catch (e) { return []; }
      }
      function saveScans(list) {
        try { localStorage.setItem(KEY_SCANS + todayISO(), JSON.stringify(list)); } catch (e) {}
      }

      function parseQRText(text) {
        if (!text) return null;
        let raw = String(text).trim();
        const m = raw.match(/[?&]cp=([^&]+)/);
        if (m) {
          try { raw = decodeURIComponent(m[1]); } catch (e) { raw = m[1]; }
        }
        const p = raw.split("|");
        if (p[0] === "ALFA" && p[1] === "P" && p.length >= 4) {
          return { kind: "P", code: String(p[2]), idx: parseInt(p[3], 10) };
        }
        if (p[0] === "ALFA" && p[1] === "T") return { kind: "T" };
        return null;
      }

      function showResult(type, title, bigText, subText, sendBtnObj) {
        const box = document.getElementById("result-box");
        const styles = {
          ok: "background:#052e16;border-color:#10b981;color:#ecfdf5;",
          late: "background:#4c0519;border-color:#f43f5e;color:#fff1f2;",
          early: "background:#451a03;border-color:#f59e0b;color:#fffbeb;",
          info: "background:#172554;border-color:#3b82f6;color:#eff6ff;",
          err: "background:#450a0a;border-color:#ef4444;color:#fef2f2;"
        }[type] || "";
        box.className = "res-box";
        box.setAttribute("style", styles);
        box.innerHTML =
          '<div class="tiny" style="color:inherit;opacity:.85;">' + title + "</div>" +
          '<div style="font-size:22px;font-weight:900;margin-top:4px;">' + bigText + "</div>" +
          '<div style="font-size:13px;margin-top:4px;opacity:.92;">' + subText + "</div>" +
          (sendBtnObj
            ? '<button id="btn-send-last" class="btn btn-wa" style="margin-top:10px;padding:10px;font-size:13px;" type="button">📲 Enviar este paso por WhatsApp ahora</button>'
            : "");
        if (sendBtnObj) {
          document.getElementById("btn-send-last").onclick = function () { sendWhatsApp([sendBtnObj]); };
        }
        if (navigator.vibrate) navigator.vibrate(type === "err" ? [180, 80, 180] : 120);
      }

      function compareWithCard(card, code, idx, minAct) {
        if (!card || !card.trips || !card.trips.length) return null;
        let best = null;
        card.trips.forEach((t) => {
          if (String(t.c) !== String(code)) return;
          if (t.k[idx] === undefined) return;
          if (minAct < t.s - 20 || minAct > t.e + 25) return;
          const dist = Math.abs(minAct - t.k[idx]);
          if (!best || dist < best.dist) best = { exp: t.k[idx], dist };
        });
        if (!best) return null;
        const delay = Math.floor(minAct) - best.exp;
        const lateTol = card.lateTol != null ? card.lateTol : 2;
        const earlyTol = card.earlyTol != null ? card.earlyTol : 1;
        let status = "OK";
        if (delay > lateTol) status = "CAIDO";
        else if (delay < -earlyTol) status = "ADELANTADO";
        return { exp: best.exp, delay, status };
      }

      function registerPoint(rawText, src) {
        const interno = document.getElementById("sel-interno").value;
        const parsed = parseQRText(rawText);
        if (!parsed) {
          return showResult("err", "QR no reconocido", "Código no válido", "Asegúrese de fotografiar de frente el QR del punto de control de Alfa.");
        }
        if (parsed.kind === "T") {
          return showResult("info", "Ese es el QR de la tirilla", "Entréguelo en terminal", "Aquí solo se escanean los QR pegados en los puntos de control.");
        }
        if (!interno) {
          return showResult("err", "Falta su número interno", "Seleccione su carro", "Elija su número interno arriba antes de escanear.");
        }

        const now = nowMin();
        const scans = loadScans();
        const dup = scans.find((x) => x.interno === interno && x.code === parsed.code && x.idx === parsed.idx && Math.abs(x.min - now) < 3);
        const meta = getPointMeta(parsed.code, parsed.idx);
        if (dup) {
          return showResult("info", "Ya estaba registrado", meta.label, "Lectura previa a las " + minToHm(dup.min) + ". No se duplicó.", dup);
        }

        const rec = {
          date: todayISO(),
          interno: String(interno),
          code: parsed.code,
          idx: parsed.idx,
          min: Number(now.toFixed(2)),
          src: src || "qr"
        };
        scans.push(rec);
        saveScans(scans);

        const card = loadCard();
        const cmp = compareWithCard(card, rec.code, rec.idx, now);
        const hms = new Date().toTimeString().slice(0, 8);

        if (cmp) {
          const type = cmp.status === "OK" ? "ok" : cmp.status === "CAIDO" ? "late" : "early";
          const big = cmp.status === "OK" ? "✔ A TIEMPO" : cmp.status === "CAIDO" ? "⚠ CAÍDO " + cmp.delay + " MIN" : "⚡ ADELANTADO " + (-cmp.delay) + " MIN";
          showResult(type, meta.route + " · " + meta.label, big, "Programado: " + minToHm(cmp.exp) + " · Paso real: " + hms, rec);
        } else {
          showResult("ok", meta.route + " · Paso registrado", meta.label, "Hora registrada: " + hms + " (Interno #" + interno + ")", rec);
        }
        renderAll();
      }

      // Decodificar foto del QR con jsQR (funciona 100% offline en cualquier celular)
      function decodeImageFile(file) {
        const reader = new FileReader();
        reader.onload = function (ev) {
          const img = new Image();
          img.onload = function () {
            const maxDim = 1100;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const w = Math.round(img.width * scale);
            const h = Math.round(img.height * scale);
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);
            const data = ctx.getImageData(0, 0, w, h);
            const qr = window.jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" });
            if (qr && qr.data) {
              registerPoint(qr.data, "qr");
            } else {
              showResult("err", "No se pudo leer el QR", "Intente otra foto", "Acerque un poco más el celular, evite reflejos y enfoque el cuadro del QR.");
            }
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      }

      function buildReportText(list) {
        const interno = document.getElementById("sel-interno").value || (list[0] && list[0].interno) || "";
        const lines = [
          "⏱ *REPORTE PUNTOS DE CONTROL - ALFA S.A.*",
          "📅 *Fecha:* " + todayISO() + " · 🚌 *Interno #" + interno + "*",
          "━━━━━━━━━━━━━━━━━━━━"
        ];
        list.forEach((r) => {
          const m = getPointMeta(r.code, r.idx);
          lines.push("• *" + minToHm(r.min) + "* · " + m.route + " — " + m.label);
        });
        lines.push("━━━━━━━━━━━━━━━━━━━━");
        lines.push("_Código para el panel de despacho:_");
        list.forEach((r) => lines.push(window.AlfaWA.encodeReportLine(r)));
        return lines.join("\\n");
      }

      function sendWhatsApp(list) {
        if (!list.length) return showResult("info", "Sin lecturas", "Aún no ha escaneado puntos hoy", "Escanee un punto de control primero.");
        const txt = buildReportText(list);
        const phone = window.AlfaWA.cleanPhone(document.getElementById("dispatch-phone").value);
        const url = phone ? "https://wa.me/" + phone + "?text=" + encodeURIComponent(txt) : "https://wa.me/?text=" + encodeURIComponent(txt);
        window.open(url, "_blank");
      }

      function renderAll() {
        const card = loadCard();
        const scans = loadScans();
        const interno = document.getElementById("sel-interno").value;
        const myScans = interno ? scans.filter((s) => s.interno === interno) : scans;

        document.getElementById("scan-count").textContent = myScans.length + " lecturas";

        const st = document.getElementById("card-status");
        const sched = document.getElementById("my-schedule");
        if (card) {
          st.textContent = "✔ Cargada (" + card.trips.length + " vueltas)";
          st.className = "badge b-ok";
          sched.innerHTML = card.trips
            .map((t, idx) => {
              const r = ROUTES[String(t.c)] || { id: "Ruta " + t.c, color: "#38bdf8", cps: [] };
              const pills = t.k
                .map((km, ci) => {
                  const lbl = r.cps[ci] || "P" + (ci + 1);
                  const hit = myScans.find((s) => s.code === String(t.c) && s.idx === ci && Math.abs(s.min - km) < 25);
                  return '<span class="cp-pill" style="' + (hit ? "border-color:#10b981;color:#6ee7b7;" : "") + '">' + lbl + ": <b>" + (hit ? minToHm(hit.min) + " ✔" : minToHm(km)) + "</b></span>";
                })
                .join("");
              return '<div class="trip-item"><div class="row"><div><b>#' + (idx + 1) + '</b> <span style="color:' + r.color + ';font-weight:900;">' + r.id + '</span></div><div class="mono" style="font-weight:900;">' + minToHm(t.s) + " → " + minToHm(t.e) + "</div></div><div>" + pills + "</div></div>";
            })
            .join("");
        } else {
          st.textContent = "Sin cargar";
          st.className = "badge b-info";
          sched.innerHTML = "";
        }

        const hist = document.getElementById("history-list");
        hist.innerHTML = myScans.length
          ? myScans
              .slice()
              .reverse()
              .map((s) => {
                const m = getPointMeta(s.code, s.idx);
                return '<div class="trip-item row"><div><div style="font-weight:900;color:' + m.color + ';">' + m.route + '</div><div class="small">' + m.label + '</div></div><div class="mono" style="font-size:16px;font-weight:900;">' + minToHm(s.min) + "</div></div>";
              })
              .join("")
          : '<div class="small" style="text-align:center;padding:8px;">Todavía no hay registros hoy.</div>';
      }

      // Inicializar selector de flota
      const sel = document.getElementById("sel-interno");
      const savedInt = localStorage.getItem(KEY_INT) || "";
      sel.innerHTML =
        '<option value="">— Seleccione su interno —</option>' +
        FLEET.map((v) => '<option value="' + v.i + '" ' + (v.i === savedInt ? "selected" : "") + ">#" + v.i + " · " + v.p + " · " + v.c + "</option>").join("");
      sel.onchange = function () {
        localStorage.setItem(KEY_INT, sel.value);
        renderAll();
      };

      const dphone = document.getElementById("dispatch-phone");
      dphone.value = localStorage.getItem(KEY_DPHONE) || "";
      dphone.onchange = function () { localStorage.setItem(KEY_DPHONE, dphone.value.trim()); };

      document.getElementById("qr-photo-input").onchange = function (ev) {
        const f = ev.target.files && ev.target.files[0];
        if (f) decodeImageFile(f);
        ev.target.value = "";
      };

      document.getElementById("btn-toggle-manual").onclick = function () {
        document.getElementById("manual-wrap").classList.toggle("hidden");
      };
      document.getElementById("btn-manual-ok").onclick = function () {
        const v = document.getElementById("manual-code").value.trim();
        if (v) registerPoint(v, "manual");
        document.getElementById("manual-code").value = "";
      };

      document.getElementById("btn-load-card").onclick = function () {
        const raw = document.getElementById("wa-card-input").value;
        const parsed = window.AlfaWA.decodeCardLine(raw);
        if (!parsed) {
          return showResult("err", "No se encontró el código", "Tarjeta no reconocida", "Copie el mensaje completo de WhatsApp (incluyendo la última línea ALFA|C|...).");
        }
        localStorage.setItem(KEY_CARD, JSON.stringify(parsed));
        if (parsed.interno) {
          sel.value = parsed.interno;
          localStorage.setItem(KEY_INT, parsed.interno);
        }
        if (parsed.phone) {
          dphone.value = parsed.phone;
          localStorage.setItem(KEY_DPHONE, parsed.phone);
        }
        document.getElementById("wa-card-input").value = "";
        showResult("ok", "Tarjeta cargada", "Interno #" + parsed.interno + " (" + parsed.trips.length + " vueltas)", "Sus horarios de puntos de control quedaron listos para hoy.");
        renderAll();
      };

      document.getElementById("btn-send-wa").onclick = function () {
        const interno = sel.value;
        const list = loadScans().filter((s) => !interno || s.interno === interno);
        sendWhatsApp(list);
      };

      document.getElementById("btn-copy-wa").onclick = function () {
        const interno = sel.value;
        const list = loadScans().filter((s) => !interno || s.interno === interno);
        if (!list.length) return showResult("info", "Sin lecturas", "Nada para copiar", "Escanee primero un punto de control.");
        const txt = buildReportText(list);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => showResult("ok", "Copiado", "Reporte listo", "Péguelo en el WhatsApp del despacho."));
        } else {
          const ta = document.createElement("textarea");
          ta.value = txt;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          showResult("ok", "Copiado", "Reporte listo", "Péguelo en el WhatsApp del despacho.");
        }
      };

      // Escáner en vivo (funciona cuando el navegador permite cámara directa)
      document.getElementById("btn-live-cam").onclick = async function () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          return showResult("info", "Use el botón verde", "Cámara en vivo no disponible en archivo local", "Pulse el botón verde ESCANEAR QR DEL PUNTO: abre la cámara normal del celular sin problema.");
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
          const video = document.getElementById("live-video");
          video.srcObject = stream;
          await video.play();
          document.getElementById("live-cam-wrap").classList.remove("hidden");
          let active = true;
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          stopLive = function () {
            active = false;
            stream.getTracks().forEach((t) => t.stop());
            video.srcObject = null;
            document.getElementById("live-cam-wrap").classList.add("hidden");
          };
          (function loop() {
            if (!active) return;
            if (video.readyState >= 2) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
              if (qr && qr.data) {
                stopLive();
                return registerPoint(qr.data, "qr");
              }
            }
            setTimeout(loop, 260);
          })();
        } catch (e) {
          showResult("info", "Use el botón verde", "Cámara en vivo bloqueada", "Pulse el botón verde ESCANEAR QR DEL PUNTO (funciona 100% desde WhatsApp sin internet).");
        }
      };
      document.getElementById("btn-stop-cam").onclick = function () { if (stopLive) stopLive(); };

      // ---------- Rastreo GPS Automático Offline + Sincronización al Sistema Principal ----------
      const gpsUrlInput = document.getElementById("gps-fb-url");
      const gpsBadge = document.getElementById("gps-badge");
      const gpsNetBadge = document.getElementById("gps-net-badge");
      const gpsPendingBadge = document.getElementById("gps-pending-badge");
      const gpsTotalBadge = document.getElementById("gps-total-badge");
      const gpsStatusTxt = document.getElementById("gps-status-txt");
      const gpsLastCpEl = document.getElementById("gps-last-cp");
      const gpsCpListEl = document.getElementById("gps-cp-list");
      const gpsToggleBtn = document.getElementById("btn-gps-toggle");
      const gpsSyncBtn = document.getElementById("btn-gps-sync");
      const gpsWaBtn = document.getElementById("btn-gps-wa");

      // Permite recibir la URL Firebase también por parámetro ?fb=https://...
      try {
        const qp = new URLSearchParams(window.location.search);
        const fbParam = qp.get("fb");
        if (fbParam) localStorage.setItem(KEY_GPS_FB, fbParam.trim().replace(/\\/+$/, ""));
      } catch (e) {}

      gpsUrlInput.value = localStorage.getItem(KEY_GPS_FB) || "";
      gpsUrlInput.onchange = function () {
        const clean = gpsUrlInput.value.trim().replace(/\\/+$/, "");
        gpsUrlInput.value = clean;
        localStorage.setItem(KEY_GPS_FB, clean);
        if (clean && navigator.onLine) syncPendingGpsData(false);
      };

      function getCurrentInterno() {
        const el = document.getElementById("sel-interno");
        return el ? String(el.value || "").trim() : "";
      }

      function haversineMeters(lat1, lng1, lat2, lng2) {
        const R = 6371000;
        const toRad = (d) => (d * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLng = toRad(lng2 - lng1);
        const a =
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      }

      function detectCheckpoint(lat, lng) {
        let best = null;
        let bestDist = Infinity;
        for (let i = 0; i < GPS_LANDMARKS.length; i++) {
          const lm = GPS_LANDMARKS[i];
          const d = haversineMeters(lat, lng, lm.lat, lm.lng);
          if (d <= lm.r && d < bestDist) {
            best = lm;
            bestDist = d;
          }
        }
        return best ? { key: best.k, name: best.n, distM: Math.round(bestDist) } : null;
      }

      function loadGpsQueue() {
        try { return JSON.parse(localStorage.getItem(KEY_GPS_QUEUE) || "[]"); } catch (e) { return []; }
      }
      function saveGpsQueue(list) {
        // Conserva hasta 1500 puntos pendientes para proteger cuota de localStorage
        const trimmed = list.length > 1500 ? list.slice(list.length - 1500) : list;
        try { localStorage.setItem(KEY_GPS_QUEUE, JSON.stringify(trimmed)); } catch (e) {}
      }
      function loadTodayGpsLog() {
        try { return JSON.parse(localStorage.getItem(KEY_GPS_DAY + todayISO()) || "[]"); } catch (e) { return []; }
      }
      function saveTodayGpsLog(list) {
        const trimmed = list.length > 1500 ? list.slice(list.length - 1500) : list;
        try { localStorage.setItem(KEY_GPS_DAY + todayISO(), JSON.stringify(trimmed)); } catch (e) {}
      }

      function renderGpsDashboard() {
        const queue = loadGpsQueue();
        const dayLog = loadTodayGpsLog();
        const online = navigator.onLine !== false;

        gpsNetBadge.className = online ? "badge b-ok" : "badge b-late";
        gpsNetBadge.textContent = online ? "🌐 Con internet" : "📵 Sin internet (guardando offline)";

        gpsPendingBadge.className = queue.length > 0 ? "badge b-early" : "badge b-ok";
        gpsPendingBadge.textContent = queue.length + " pendientes";
        gpsTotalBadge.textContent = dayLog.length + " puntos hoy";

        const cpEvents = dayLog.filter((p) => p.cpHit);
        if (cpEvents.length > 0) {
          const last = cpEvents[cpEvents.length - 1];
          gpsLastCpEl.classList.remove("hidden");
          gpsLastCpEl.innerHTML =
            "<strong>📍 Último punto de control (GPS):</strong> " +
            last.checkpoint + " · <span class='mono'>" + last.time + "</span>" +
            (last.synced ? " <span class='badge b-ok'>Subido</span>" : " <span class='badge b-early'>En celular</span>");

          const recent = cpEvents.slice(-6).reverse();
          gpsCpListEl.innerHTML =
            "<div class='tiny' style='margin:6px 0;'>Puntos de control registrados por GPS hoy (" + cpEvents.length + "):</div>" +
            recent.map((e) =>
              "<div class='trip-item' style='padding:7px 10px;font-size:12px;'>" +
              "<div class='row'><strong>📍 " + e.checkpoint + "</strong><span class='mono'>" + e.time + "</span></div>" +
              "<div class='small'>Int #" + e.interno + " · " + e.speed + " km/h · " +
              (e.synced ? "✅ Descargado al sistema" : "⏳ Pendiente de internet") + "</div></div>"
            ).join("");
        } else {
          gpsLastCpEl.classList.add("hidden");
          gpsCpListEl.innerHTML = "";
        }
      }

      async function recordGpsPoint(pos) {
        const now = Date.now();
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const speed = pos.coords.speed && pos.coords.speed > 0 ? Math.round(pos.coords.speed * 3.6) : 0;
        const accuracy = Math.round(pos.coords.accuracy || 0);
        const interno = getCurrentInterno() || "SIN_INT";
        const cp = detectCheckpoint(lat, lng);

        const movedM = (gpsLastLat !== null && gpsLastLng !== null)
          ? haversineMeters(gpsLastLat, gpsLastLng, lat, lng)
          : 999;

        // Guarda cada 12 segundos, o si se movió >= 25m, o si acaba de entrar a un punto de control
        const dayLog = loadTodayGpsLog();
        const lastCpSame = cp && dayLog.slice().reverse().find((x) => x.cpHit && x.checkpointKey === cp.key);
        const isNewCpHit = Boolean(cp && (!lastCpSame || (now - lastCpSame.ts) >= 180000));

        if (!isNewCpHit && (now - gpsLastRecordMs < 12000) && movedM < 25) {
          return;
        }

        gpsLastRecordMs = now;
        gpsLastLat = lat;
        gpsLastLng = lng;

        const d = new Date(now);
        const timeStr = d.toTimeString().slice(0, 8);
        const minOfDay = Number((d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60).toFixed(2));
        const dateStr = todayISO();

        const entry = {
          id: "g_" + now + "_" + Math.floor(Math.random() * 1000),
          date: dateStr,
          interno,
          lat,
          lng,
          speed,
          accuracy,
          ts: now,
          time: timeStr,
          minOfDay,
          checkpoint: cp ? cp.name : null,
          checkpointKey: cp ? cp.key : null,
          cpHit: isNewCpHit,
          synced: false
        };

        const queue = loadGpsQueue();
        queue.push(entry);
        saveGpsQueue(queue);

        dayLog.push(entry);
        saveTodayGpsLog(dayLog);

        gpsBadge.className = "badge b-ok";
        gpsBadge.textContent = navigator.onLine ? "GPS Activo" : "Guardando Offline";
        gpsStatusTxt.textContent =
          "🛰️ " + timeStr + " · Int #" + interno + " · " + speed + " km/h (±" + accuracy + "m)" +
          (cp ? " · 📍 " + cp.name : "");

        renderGpsDashboard();

        if (navigator.onLine) {
          syncPendingGpsData(false);
        }
      }

      async function syncPendingGpsData(manualTrigger) {
        if (gpsSyncing) return;
        const baseUrl = gpsUrlInput.value.trim().replace(/\\/+$/, "");
        const queue = loadGpsQueue();
        if (!baseUrl) {
          if (manualTrigger) {
            gpsStatusTxt.textContent = "⚠️ Pegue la URL de Firebase del despacho para descargar automáticamente (o use el botón de WhatsApp).";
          }
          renderGpsDashboard();
          return;
        }
        if (!navigator.onLine) {
          if (manualTrigger) {
            gpsStatusTxt.textContent = "📵 Sin internet. Sus " + queue.length + " puntos siguen seguros en el celular y subirán al reconectar.";
          }
          renderGpsDashboard();
          return;
        }
        if (queue.length === 0) {
          if (manualTrigger) gpsStatusTxt.textContent = "✅ Todo el recorrido de hoy ya está sincronizado en el sistema principal.";
          renderGpsDashboard();
          return;
        }

        gpsSyncing = true;
        gpsBadge.className = "badge b-info";
        gpsBadge.textContent = "Sincronizando...";

        try {
          // Agrupar por fecha e interno para subir en lote
          const groups = {};
          const cpGroups = {};
          const latestByInterno = {};

          queue.forEach((pt) => {
            const gKey = pt.date + "|" + pt.interno;
            if (!groups[gKey]) groups[gKey] = { date: pt.date, interno: pt.interno, map: {} };
            groups[gKey].map[pt.id] = {
              lat: pt.lat,
              lng: pt.lng,
              speed: pt.speed,
              accuracy: pt.accuracy,
              ts: pt.ts,
              time: pt.time,
              minOfDay: pt.minOfDay,
              checkpoint: pt.checkpoint || "",
              checkpointKey: pt.checkpointKey || "",
              cpHit: Boolean(pt.cpHit)
            };

            if (pt.cpHit && pt.checkpointKey) {
              if (!cpGroups[gKey]) cpGroups[gKey] = { date: pt.date, interno: pt.interno, map: {} };
              cpGroups[gKey].map[pt.id] = {
                interno: pt.interno,
                date: pt.date,
                ts: pt.ts,
                time: pt.time,
                minOfDay: pt.minOfDay,
                checkpoint: pt.checkpoint,
                checkpointKey: pt.checkpointKey,
                lat: pt.lat,
                lng: pt.lng,
                speed: pt.speed
              };
            }

            if (!latestByInterno[pt.interno] || pt.ts >= latestByInterno[pt.interno].ts) {
              latestByInterno[pt.interno] = pt;
            }
          });

          const uploadedIds = new Set();

          // 1. Subir historial de recorridos por lote
          for (const gKey of Object.keys(groups)) {
            const g = groups[gKey];
            const res = await fetch(
              baseUrl + "/flota_recorridos/" + encodeURIComponent(g.date) + "/" + encodeURIComponent(g.interno) + ".json",
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(g.map)
              }
            );
            if (res.ok) {
              Object.keys(g.map).forEach((id) => uploadedIds.add(id));
            }
          }

          // 2. Subir eventos de puntos de control detectados por GPS
          for (const gKey of Object.keys(cpGroups)) {
            const g = cpGroups[gKey];
            await fetch(
              baseUrl + "/flota_puntos_gps/" + encodeURIComponent(g.date) + "/" + encodeURIComponent(g.interno) + ".json",
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(g.map)
              }
            );
          }

          // 3. Actualizar posición en vivo del vehículo
          for (const interno of Object.keys(latestByInterno)) {
            const last = latestByInterno[interno];
            await fetch(baseUrl + "/flota_gps/" + encodeURIComponent(interno) + ".json", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lat: last.lat,
                lng: last.lng,
                speed: last.speed,
                accuracy: last.accuracy,
                ts: last.ts,
                time: last.time,
                checkpoint: last.checkpoint || "",
                checkpointKey: last.checkpointKey || ""
              })
            });
          }

          if (uploadedIds.size > 0) {
            const remaining = loadGpsQueue().filter((pt) => !uploadedIds.has(pt.id));
            saveGpsQueue(remaining);

            const dayLog = loadTodayGpsLog().map((pt) =>
              uploadedIds.has(pt.id) ? Object.assign({}, pt, { synced: true }) : pt
            );
            saveTodayGpsLog(dayLog);

            gpsBadge.className = "badge b-ok";
            gpsBadge.textContent = "Sincronizado";
            gpsStatusTxt.textContent =
              "✅ " + uploadedIds.size + " puntos descargados al sistema principal (" + new Date().toTimeString().slice(0, 8) + ").";
          } else {
            gpsBadge.className = "badge b-early";
            gpsBadge.textContent = "Pendiente";
            gpsStatusTxt.textContent = "No se pudo subir aún. Se reintentará automáticamente al estabilizarse el internet.";
          }
        } catch (e) {
          gpsBadge.className = "badge b-early";
          gpsBadge.textContent = "Offline";
          gpsStatusTxt.textContent = "Sin conexión estable. Los datos siguen guardados en el celular.";
        } finally {
          gpsSyncing = false;
          renderGpsDashboard();
        }
      }

      async function startGpsTracking(isAuto) {
        if (!navigator.geolocation) {
          gpsBadge.className = "badge b-late";
          gpsBadge.textContent = "Sin GPS";
          gpsStatusTxt.textContent = "Este navegador no soporta geolocalización. Abra la app en Chrome o Safari.";
          return;
        }
        if (gpsWatchId !== null) {
          navigator.geolocation.clearWatch(gpsWatchId);
          gpsWatchId = null;
        }
        gpsBadge.className = "badge b-info";
        gpsBadge.textContent = "Buscando GPS...";
        gpsStatusTxt.textContent = isAuto
          ? "GPS iniciado automáticamente. Esperando señal satelital (funciona sin internet)..."
          : "Reiniciando señal satelital GPS...";

        if (navigator.wakeLock && navigator.wakeLock.request) {
          try { gpsWakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
        }

        gpsWatchId = navigator.geolocation.watchPosition(
          (pos) => recordGpsPoint(pos),
          (err) => {
            gpsBadge.className = "badge b-late";
            gpsBadge.textContent = "Permiso GPS";
            gpsStatusTxt.textContent =
              "⚠️ Active la Ubicación (GPS) y permita el acceso al navegador (" + (err.message || err.code) + ").";
          },
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
        );
      }

      gpsToggleBtn.onclick = function () { startGpsTracking(false); };
      gpsSyncBtn.onclick = function () { syncPendingGpsData(true); };

      gpsWaBtn.onclick = function () {
        const dayLog = loadTodayGpsLog();
        const interno = getCurrentInterno() || "SIN_INT";
        const cps = dayLog.filter((p) => p.cpHit);
        if (!dayLog.length) {
          return showResult("info", "Sin recorrido aún", "No hay puntos GPS grabados hoy", "Mantenga la app abierta con el GPS activo.");
        }
        const lines = [
          "🛰️ *RECORRIDO GPS ALFA TRANSPORTES*",
          "Vehículo: Int #" + interno + " · Fecha: " + todayISO(),
          "Total puntos grabados: " + dayLog.length + " · Puntos de control: " + cps.length,
          ""
        ];
        if (cps.length) {
          lines.push("*PASO POR PUNTOS DE CONTROL:*");
          cps.forEach((c) => {
            lines.push("• " + c.time + " — " + c.checkpoint + " (" + c.speed + " km/h)");
          });
        } else {
          const last = dayLog[dayLog.length - 1];
          lines.push("Última ubicación: " + last.time + " (" + last.lat + ", " + last.lng + ")");
        }
        const phone = (document.getElementById("dispatch-phone").value || "").replace(/\\D/g, "");
        const base = phone ? "https://wa.me/57" + phone.replace(/^57/, "") : "https://wa.me/";
        window.open(base + "?text=" + encodeURIComponent(lines.join("\\n")), "_blank");
      };

      // Sincroniza automáticamente apenas el celular recupere internet
      window.addEventListener("online", function () {
        renderGpsDashboard();
        syncPendingGpsData(false);
      });
      window.addEventListener("offline", function () {
        renderGpsDashboard();
      });
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) {
          if (gpsWatchId === null) startGpsTracking(true);
          if (navigator.onLine) syncPendingGpsData(false);
        }
      });

      function tick() {
        document.getElementById("clock").textContent = new Date().toTimeString().slice(0, 8);
        document.getElementById("today-lbl").textContent = todayISO();
      }
      tick();
      setInterval(tick, 1000);
      setInterval(function () {
        if (navigator.onLine) syncPendingGpsData(false);
      }, 20000);

      renderAll();
      renderGpsDashboard();
      // ACCESO AUTOMÁTICO AL GPS SIEMPRE QUE SE ABRE LA APP
      startGpsTracking(true);
    })();
  </script>
</body>
</html>
`;

const outPath = path.join(root, "APP_CONDUCTOR_ALFA.html");
fs.writeFileSync(outPath, html, "utf8");
console.log("Generado:", outPath, Math.round(fs.statSync(outPath).size / 1024) + " KB");
