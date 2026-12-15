// Control de Caídos y Puntos de Control con Código QR - Alfa Transportes S.A.
// - QR de viaje en la tirilla 80mm (llegada a terminal)
// - QR fijos en puntos de control (el conductor los escanea con su celular)
// - Cálculo de caídos / adelantos contra la hora programada
// - Sincronización celular -> panel (Firebase Realtime Database por REST, opcional)

(function () {
  const CFG_KEY = "alfa_control_cfg_v1";
  const CHK_PREFIX = "alfa_checkins_v1_";
  const JUS_PREFIX = "alfa_just_v1_";
  const OUTBOX_KEY = "alfa_checkin_outbox_v1";
  const DEFAULT_CFG = { lateTol: 2, earlyTol: 1, valuePerMin: 0, baseUrl: "", cloudUrl: "", dispatchPhone: "" };

  let bc = null;
  try {
    if ("BroadcastChannel" in window) bc = new BroadcastChannel("alfa_control_channel_v1");
  } catch (e) {}
  const listeners = [];

  function notify() {
    listeners.forEach((cb) => {
      try {
        cb();
      } catch (e) {}
    });
  }
  function onChange(cb) {
    listeners.push(cb);
    if (bc) bc.onmessage = () => notify();
    window.addEventListener("storage", (ev) => {
      if (ev.key && (ev.key.startsWith(CHK_PREFIX) || ev.key.startsWith(JUS_PREFIX))) notify();
    });
  }

  // ---------- Configuración ----------
  function getCfg() {
    try {
      return Object.assign({}, DEFAULT_CFG, JSON.parse(localStorage.getItem(CFG_KEY) || "{}"));
    } catch (e) {
      return Object.assign({}, DEFAULT_CFG);
    }
  }
  function setCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  }

  // ---------- Utilidades de tiempo ----------
  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function nowMinOfDay() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }
  function minToHm(m) {
    const t = Math.max(0, Math.floor(m));
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  }
  function hmToMin(hm) {
    const p = String(hm).split(":");
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  // ---------- QR ----------
  function getQr() {
    return window.qrcode || (typeof globalThis !== "undefined" ? globalThis.qrcode : null);
  }
  // Devuelve un SVG escalable dentro de un contenedor del tamaño pedido (en mm)
  function qrSvg(text, mm) {
    const q = getQr();
    if (!q) return "";
    try {
      const qr = q(0, "M");
      qr.addData(String(text), "Byte");
      qr.make();
      let svg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      svg = svg.replace("<svg ", '<svg style="width:100%;height:100%;display:block" ');
      return `<div style="width:${mm}mm;height:${mm}mm;margin:0 auto;background:#fff;">${svg}</div>`;
    } catch (e) {
      return "";
    }
  }

  const ROUTE_CODES = {
    "DIRECTO UFPS": "11",
    "ERMITA": "13",
    "NUEVA ESPAÑA": "17",
    "HATILLO": "19",
    "CIRCUNVALAR UFPS": "16",
    "450_LAGOS": "15",
    "JUAN XXIII": "18",
    "AGUAS CLARAS": "10",
    "LLANO": "14"
  };

  function tripPayload(dateStr, uid) {
    return `ALFA|T|${dateStr}|${uid}`;
  }
  // Si hay URL base de la app publicada, el QR del punto abre la app directo con la cámara nativa del celular
  function pointPayload(code, idx) {
    const raw = `ALFA|P|${code}|${idx}`;
    const base = (getCfg().baseUrl || "").trim().replace(/\/+$/, "");
    return base ? `${base}/conductor_scan.html?cp=${encodeURIComponent(raw)}` : raw;
  }

  function parseScan(text) {
    if (!text) return null;
    let raw = String(text).trim();
    const m = raw.match(/[?&]cp=([^&]+)/);
    if (m) {
      try {
        raw = decodeURIComponent(m[1]);
      } catch (e) {
        raw = m[1];
      }
    }
    const p = raw.split("|");
    if (p[0] !== "ALFA") return null;
    if (p[1] === "T" && p.length >= 4) return { kind: "T", date: p[2], uid: p.slice(3).join("|") };
    if (p[1] === "P" && p.length >= 4) return { kind: "P", code: p[2], idx: parseInt(p[3], 10) };
    return null;
  }

  // ---------- Lecturas (check-ins) ----------
  function loadCheckins(date) {
    try {
      return JSON.parse(localStorage.getItem(CHK_PREFIX + date) || "[]");
    } catch (e) {
      return [];
    }
  }
  function saveCheckins(date, list) {
    try {
      localStorage.setItem(CHK_PREFIX + date, JSON.stringify(list));
    } catch (e) {}
  }

  // Registra una lectura. Evita duplicados (mismo punto / viaje dentro de 3 minutos)
  function addCheckin(date, c) {
    const list = loadCheckins(date);
    const key = c.kind === "T" ? `T|${c.uid}` : `P|${c.interno}|${c.code}|${c.idx}`;
    const dup = list.find((x) => {
      const k = x.kind === "T" ? `T|${x.uid}` : `P|${x.interno}|${x.code}|${x.idx}`;
      return k === key && Math.abs(x.min - c.min) < 3;
    });
    if (dup) return { ok: false, dup: true, existing: dup };
    c.id = `${key}|${Math.round(c.min * 60)}`;
    c.ts = c.ts || Date.now();
    list.push(c);
    saveCheckins(date, list);
    pushCheckin(date, c);
    if (bc) bc.postMessage({ t: "chk" });
    notify();
    return { ok: true, checkin: c };
  }

  function recordPointScan(interno, code, idx, minOfDay, date, src) {
    return addCheckin(date || todayISO(), {
      kind: "P",
      interno: String(interno),
      code: String(code),
      idx: Number(idx),
      min: minOfDay == null ? nowMinOfDay() : minOfDay,
      src: src || "celular"
    });
  }
  function recordTripArrival(uid, interno, minOfDay, date, src) {
    return addCheckin(date || todayISO(), {
      kind: "T",
      uid: String(uid),
      interno: String(interno || ""),
      min: minOfDay == null ? nowMinOfDay() : minOfDay,
      src: src || "tirilla"
    });
  }
  function removeCheckin(date, id) {
    saveCheckins(date, loadCheckins(date).filter((x) => x.id !== id));
    notify();
  }

  // ---------- Justificaciones ----------
  function loadJust(date) {
    try {
      return JSON.parse(localStorage.getItem(JUS_PREFIX + date) || "{}");
    } catch (e) {
      return {};
    }
  }
  function setJust(date, uid, reason) {
    const m = loadJust(date);
    if (reason) m[uid] = reason;
    else delete m[uid];
    try {
      localStorage.setItem(JUS_PREFIX + date, JSON.stringify(m));
    } catch (e) {}
    notify();
  }

  // ---------- Nube (Firebase Realtime Database por REST) ----------
  function cloudBase() {
    return (getCfg().cloudUrl || "").trim().replace(/\/+$/, "");
  }
  async function cloudReq(method, path, body) {
    const base = cloudBase();
    if (!base) return { ok: false, off: true };
    try {
      const r = await fetch(`${base}/${path}.json`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      if (!r.ok) return { ok: false };
      return { ok: true, data: await r.json() };
    } catch (e) {
      return { ok: false };
    }
  }
  function safeKey(id) {
    return String(id).replace(/[.#$\[\]\/]/g, "_");
  }
  async function pushCheckin(date, c) {
    if (!cloudBase()) return;
    const r = await cloudReq("PUT", `checkins/${date}/${safeKey(c.id)}`, c);
    if (!r.ok) {
      try {
        const box = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
        box.push({ date, c });
        localStorage.setItem(OUTBOX_KEY, JSON.stringify(box));
      } catch (e) {}
    }
  }
  async function flushOutbox() {
    if (!cloudBase()) return 0;
    let box = [];
    try {
      box = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
    } catch (e) {}
    if (!box.length) return 0;
    const rest = [];
    for (const it of box) {
      const r = await cloudReq("PUT", `checkins/${it.date}/${safeKey(it.c.id)}`, it.c);
      if (!r.ok) rest.push(it);
    }
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(rest));
    } catch (e) {}
    return box.length - rest.length;
  }
  // Trae las lecturas de todos los celulares y las mezcla con las locales. true = hubo cambios
  async function pullCheckins(date) {
    const r = await cloudReq("GET", `checkins/${date}`);
    if (!r.ok || !r.data) return false;
    const list = loadCheckins(date);
    const have = new Set(list.map((x) => x.id));
    let changed = false;
    Object.values(r.data).forEach((c) => {
      if (c && c.id && !have.has(c.id)) {
        list.push(c);
        have.add(c.id);
        changed = true;
      }
    });
    if (changed) {
      saveCheckins(date, list);
      notify();
    }
    return changed;
  }

  // Versión compacta del plan para evaluar (y para publicarla a los celulares)
  function compactTrips(plan) {
    return (plan.dispatches || []).map((d) => ({
      u: d.uid,
      i: String(d.interno),
      p: d.placa,
      r: d.route,
      c: d.routeCode || ROUTE_CODES[d.route] || "99",
      s: d.startMin,
      e: d.endMin,
      k: (d.checkpoints || []).map((cp) => [cp.label, hmToMin(cp.hm)])
    }));
  }
  let publishTimer = null;
  function publishPlan(date, plan) {
    if (!cloudBase()) return;
    clearTimeout(publishTimer);
    publishTimer = setTimeout(() => {
      cloudReq("PUT", `plans/${date}`, { updated: Date.now(), trips: compactTrips(plan) });
    }, 1500);
  }
  async function fetchPlan(date) {
    const r = await cloudReq("GET", `plans/${date}`);
    return r.ok && r.data ? r.data.trips || [] : null;
  }

  // ---------- Evaluación de caídos / adelantos ----------
  function classify(delay, cfg) {
    if (delay > cfg.lateTol) return "CAIDO";
    if (delay < -cfg.earlyTol) return "ADELANTADO";
    return "OK";
  }

  function evaluate(trips, checkins, cfg, just, nowMin) {
    cfg = cfg || getCfg();
    just = just || {};
    const points = checkins.filter((c) => c.kind === "P");
    const arrivals = checkins.filter((c) => c.kind === "T");

    const rows = trips.map((t) => ({
      trip: t,
      cps: t.k.map((k, idx) => ({ idx, label: k[0], exp: k[1], act: null, delay: null, status: null })),
      arrival: null,
      final: null,
      status: "PROGRAMADA",
      lateMin: 0,
      earlyMin: 0,
      cost: 0,
      justified: just[t.u] || ""
    }));

    // Cada lectura de punto se asigna al viaje del mismo vehículo/ruta con hora esperada más cercana
    points.forEach((p) => {
      let best = null;
      rows.forEach((row) => {
        const t = row.trip;
        if (t.i !== String(p.interno) || t.c !== String(p.code)) return;
        const cp = row.cps[p.idx];
        if (!cp) return;
        if (p.min < t.s - 20 || p.min > t.e + 25) return;
        const dist = Math.abs(p.min - cp.exp);
        if (!best || dist < best.dist) best = { cp, dist };
      });
      if (best) {
        if (best.cp.act === null || Math.abs(p.min - best.cp.exp) < Math.abs(best.cp.act - best.cp.exp)) {
          best.cp.act = p.min;
        }
      }
    });

    rows.forEach((row) => {
      const t = row.trip;
      row.cps.forEach((cp) => {
        if (cp.act !== null) {
          cp.delay = Math.floor(cp.act) - cp.exp;
          cp.status = classify(cp.delay, cfg);
        }
      });

      // Llegada a terminal: QR de la tirilla, o el último punto si está instalado como QR
      const arr = arrivals.find((a) => a.uid === t.u);
      if (arr) {
        const d = Math.floor(arr.min) - t.e;
        row.arrival = { exp: t.e, act: arr.min, delay: d, status: classify(d, cfg), src: arr.src };
      }

      let measured = null;
      if (row.arrival) measured = row.arrival;
      else {
        for (let i = row.cps.length - 1; i >= 0; i--) {
          if (row.cps[i].act !== null) {
            measured = row.cps[i];
            break;
          }
        }
      }

      if (measured) {
        row.final = measured.delay;
        row.status = classify(measured.delay, cfg);
        if (row.status === "CAIDO") row.lateMin = measured.delay;
        if (row.status === "ADELANTADO") row.earlyMin = -measured.delay;
        if (row.status === "CAIDO" && !row.justified) row.cost = row.lateMin * (cfg.valuePerMin || 0);
      } else if (nowMin != null) {
        if (nowMin < t.s) row.status = "PROGRAMADA";
        else if (nowMin > t.e + 15) row.status = "SIN_REGISTRO";
        else row.status = "EN_RUTA";
      }
    });
    return rows;
  }

  function summarize(rows) {
    const byVeh = {};
    const total = { measured: 0, ok: 0, late: 0, early: 0, lateMin: 0, earlyMin: 0, cost: 0, noReg: 0 };
    rows.forEach((r) => {
      const k = r.trip.i;
      byVeh[k] = byVeh[k] || {
        interno: k,
        placa: r.trip.p,
        measured: 0,
        ok: 0,
        late: 0,
        early: 0,
        lateMin: 0,
        earlyMin: 0,
        cost: 0,
        noReg: 0
      };
      const v = byVeh[k];
      if (r.status === "SIN_REGISTRO") {
        v.noReg++;
        total.noReg++;
      }
      if (["OK", "CAIDO", "ADELANTADO"].includes(r.status)) {
        v.measured++;
        total.measured++;
        if (r.status === "OK") {
          v.ok++;
          total.ok++;
        }
        if (r.status === "CAIDO") {
          v.late++;
          total.late++;
          if (!r.justified) {
            v.lateMin += r.lateMin;
            total.lateMin += r.lateMin;
          }
        }
        if (r.status === "ADELANTADO") {
          v.early++;
          total.early++;
          v.earlyMin += r.earlyMin;
          total.earlyMin += r.earlyMin;
        }
        v.cost += r.cost;
        total.cost += r.cost;
      }
    });
    const vehicles = Object.values(byVeh).sort((a, b) => b.lateMin - a.lateMin || b.late - a.late);
    return { total, vehicles };
  }

  window.AlfaControl = {
    ROUTE_CODES,
    getCfg,
    setCfg,
    todayISO,
    nowMinOfDay,
    minToHm,
    hmToMin,
    qrSvg,
    tripPayload,
    pointPayload,
    parseScan,
    loadCheckins,
    addCheckin,
    recordPointScan,
    recordTripArrival,
    removeCheckin,
    loadJust,
    setJust,
    pushCheckin,
    flushOutbox,
    pullCheckins,
    publishPlan,
    fetchPlan,
    compactTrips,
    evaluate,
    summarize,
    onChange,
    cloudEnabled: () => Boolean(cloudBase())
  };
})();
