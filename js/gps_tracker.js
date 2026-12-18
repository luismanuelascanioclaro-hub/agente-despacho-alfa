// Motor de Ubicacion GPS en Tiempo Real (Ocaña, N. de S.) - Alfa Transportes S.A.
// Soporta 3 fuentes:
//   1) FIREBASE: Firebase Realtime Database (Plan Spark gratis hasta 100 conexiones simultaneas)
//   2) TRACCAR:  Servidor Traccar Open-Source (App Traccar Client / GPS fisicos 4G GT06)
//   3) SIM:      Simulador en vivo basado en la programacion actual del dia

(function () {
  const CFG_KEY = "alfa_gps_cfg_v1";
  const OCANA_CENTER = [8.2377, -73.3560];

  // Coordenadas aproximadas de puntos de control clave en Ocaña, N. de S.
  const LANDMARKS = {
    TERMINAL: { name: "Terminal / Despacho", lat: 8.2315, lng: -73.3518, radiusM: 220 },
    HOSPITAL: { name: "Hospital Emiro Quintero", lat: 8.2348, lng: -73.3549, radiusM: 180 },
    PARQUE: { name: "Parque 29 de Mayo", lat: 8.2377, lng: -73.3560, radiusM: 180 },
    MERCADO: { name: "Mercado Público", lat: 8.2398, lng: -73.3585, radiusM: 180 },
    UFPS: { name: "UFPS Ocaña (La Primavera)", lat: 8.2356, lng: -73.3204, radiusM: 260 },
    CIRCUNVALAR: { name: "Av. Circunvalar", lat: 8.2442, lng: -73.3445, radiusM: 200 },
    ERMITA: { name: "La Ermita", lat: 8.2595, lng: -73.3768, radiusM: 250 },
    NUEVA_ESPANA: { name: "Nueva España", lat: 8.2512, lng: -73.3610, radiusM: 220 },
    HATILLO: { name: "El Hatillo", lat: 8.2125, lng: -73.3845, radiusM: 300 },
    AGUAS_CLARAS: { name: "Aguas Claras", lat: 8.2885, lng: -73.3465, radiusM: 320 },
    LLANO: { name: "El Llano / Cristo Rey", lat: 8.2255, lng: -73.3645, radiusM: 220 },
    JUAN_XXIII: { name: "Juan XXIII", lat: 8.2485, lng: -73.3490, radiusM: 220 },
    LAGOS: { name: "450 Años / Los Lagos", lat: 8.2215, lng: -73.3420, radiusM: 220 }
  };

  // Corredores geograficos por ruta (ida y regreso) para el simulador y visualizacion
  const ROUTE_PATHS = {
    "DIRECTO UFPS": [LANDMARKS.TERMINAL, LANDMARKS.HOSPITAL, LANDMARKS.PARQUE, LANDMARKS.UFPS, LANDMARKS.PARQUE, LANDMARKS.TERMINAL],
    "CIRCUNVALAR UFPS": [LANDMARKS.TERMINAL, LANDMARKS.CIRCUNVALAR, LANDMARKS.UFPS, LANDMARKS.CIRCUNVALAR, LANDMARKS.TERMINAL],
    "ERMITA": [LANDMARKS.TERMINAL, LANDMARKS.PARQUE, LANDMARKS.MERCADO, LANDMARKS.ERMITA, LANDMARKS.PARQUE, LANDMARKS.TERMINAL],
    "NUEVA ESPAÑA": [LANDMARKS.TERMINAL, LANDMARKS.PARQUE, LANDMARKS.NUEVA_ESPANA, LANDMARKS.PARQUE, LANDMARKS.TERMINAL],
    "HATILLO": [LANDMARKS.TERMINAL, LANDMARKS.LLANO, LANDMARKS.HATILLO, LANDMARKS.LLANO, LANDMARKS.TERMINAL],
    "AGUAS CLARAS": [LANDMARKS.TERMINAL, LANDMARKS.PARQUE, LANDMARKS.CIRCUNVALAR, LANDMARKS.AGUAS_CLARAS, LANDMARKS.CIRCUNVALAR, LANDMARKS.TERMINAL],
    "LLANO": [LANDMARKS.TERMINAL, LANDMARKS.PARQUE, LANDMARKS.LLANO, LANDMARKS.PARQUE, LANDMARKS.TERMINAL],
    "JUAN XXIII": [LANDMARKS.TERMINAL, LANDMARKS.PARQUE, LANDMARKS.JUAN_XXIII, LANDMARKS.PARQUE, LANDMARKS.TERMINAL],
    "450_LAGOS": [LANDMARKS.TERMINAL, LANDMARKS.LAGOS, LANDMARKS.PARQUE, LANDMARKS.TERMINAL]
  };

  function getCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        mode: (parsed.mode && parsed.mode !== "SIM") ? parsed.mode : "FIREBASE", // "SIM" | "FIREBASE" | "TRACCAR"
        firebaseUrl: parsed.firebaseUrl || ((typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)) ? (window.location.origin + "/api/rtdb") : ""),
        firebaseAuth: parsed.firebaseAuth || "",
        traccarUrl: parsed.traccarUrl || "",
        traccarUser: parsed.traccarUser || "",
        traccarPass: parsed.traccarPass || "",
        autoGeofence: parsed.autoGeofence !== false,
        showGeofences: parsed.showGeofences !== false
      };
    } catch (e) {
      return {
        mode: "FIREBASE",
        firebaseUrl: (typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)) ? (window.location.origin + "/api/rtdb") : "",
        firebaseAuth: "",
        traccarUrl: "",
        traccarUser: "",
        traccarPass: "",
        autoGeofence: true,
        showGeofences: true
      };
    }
  }

  function saveCfg(partial) {
    const next = { ...getCfg(), ...(partial || {}) };
    if (next.firebaseUrl) {
      next.firebaseUrl = next.firebaseUrl.trim().replace(/\/+$/, "");
    }
    if (next.traccarUrl) {
      next.traccarUrl = next.traccarUrl.trim().replace(/\/+$/, "");
    }
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  }


  const CUSTOM_LM_KEY = "alfa_custom_landmarks_v1";

  function getEffectiveLandmarks() {
    let custom = {};
    try {
      custom = JSON.parse(localStorage.getItem(CUSTOM_LM_KEY) || "{}") || {};
    } catch (e) {}
    const merged = {};
    Object.keys(custom).forEach((k) => {
      if (custom[k] && !custom[k]._deleted && typeof custom[k].lat === "number" && typeof custom[k].lng === "number") {
        merged[k] = { id: k, obligatorio: true, ...custom[k] };
      }
    });
    return merged;
  }

  async function saveCustomLandmark(lmObj) {
    let custom = {};
    try { custom = JSON.parse(localStorage.getItem(CUSTOM_LM_KEY) || "{}") || {}; } catch (e) {}
    const id = lmObj.id || ("CP_" + Date.now());
    custom[id] = { ...lmObj, id };
    try { localStorage.setItem(CUSTOM_LM_KEY, JSON.stringify(custom)); } catch (e) {}
    if (typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)) {
      try {
        await fetch("/api/rtdb/puntos_control/" + encodeURIComponent(id) + ".json", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(custom[id])
        });
      } catch (e) {}
    }
    return custom[id];
  }

  async function syncLandmarksFromCloud() {
    if (typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)) {
      try {
        const res = await fetch("/api/rtdb/puntos_control.json", { cache: "no-store" });
        if (res.ok) {
          const remote = await res.json();
          if (remote && typeof remote === "object") {
            let custom = {};
            try { custom = JSON.parse(localStorage.getItem(CUSTOM_LM_KEY) || "{}") || {}; } catch (e) {}
            const next = Object.assign({}, custom, remote);
            try { localStorage.setItem(CUSTOM_LM_KEY, JSON.stringify(next)); } catch (e) {}
          }
        }
      } catch (e) {}
    }
    return getEffectiveLandmarks();
  }

  // Distancia Haversine en metros entre 2 coordenadas
  function distanceMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Interpola la posicion sobre un corredor para el modo Simulador
  function interpolatePath(points, progress) {
    if (!points || points.length === 0) return { lat: OCANA_CENTER[0], lng: OCANA_CENTER[1] };
    if (points.length === 1) return { lat: points[0].lat, lng: points[0].lng };
    const p = Math.max(0, Math.min(1, progress));
    const totalSegs = points.length - 1;
    const scaled = p * totalSegs;
    const idx = Math.min(totalSegs - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const a = points[idx];
    const b = points[idx + 1];
    return {
      lat: a.lat + (b.lat - a.lat) * localT,
      lng: a.lng + (b.lng - a.lng) * localT
    };
  }

  // Genera posiciones simuladas realistas usando la programacion del dia y el reloj actual
  function buildSimulatedPositions(plan, minNowFloat) {
    return {};
    const out = {};
    if (!plan || !plan.cards) return out;
    const nowMs = Date.now();

    plan.cards.forEach((card, idx) => {
      const interno = String(card.vehicle.interno);
      const activeTrip = card.trips.find((t) => minNowFloat >= t.startMin && minNowFloat < t.endMin);

      if (card.isBrokenDown) {
        // Carro varado: quieto en un punto del corredor
        const lastT = card.trips[card.trips.length - 1];
        const path = (lastT && ROUTE_PATHS[lastT.route]) || ROUTE_PATHS["DIRECTO UFPS"];
        const pos = interpolatePath(path, 0.35 + ((idx % 5) * 0.08));
        out[interno] = {
          interno,
          lat: pos.lat,
          lng: pos.lng,
          speed: 0,
          ts: nowMs,
          source: "SIM",
          status: "VARADO"
        };
        return;
      }

      if (activeTrip) {
        const path = ROUTE_PATHS[activeTrip.route] || ROUTE_PATHS["DIRECTO UFPS"];
        const dur = Math.max(1, activeTrip.endMin - activeTrip.startMin);
        const progress = (minNowFloat - activeTrip.startMin) / dur;
        const pos = interpolatePath(path, progress);
        // Pequeno desplazamiento para que no se monten dos buses identicos
        const jitterLat = ((idx % 7) - 3) * 0.00012;
        const jitterLng = ((idx % 5) - 2) * 0.00012;
        out[interno] = {
          interno,
          lat: pos.lat + jitterLat,
          lng: pos.lng + jitterLng,
          speed: 22 + ((idx * 7) % 18),
          ts: nowMs,
          source: "SIM",
          status: "EN_RUTA"
        };
      } else {
        // Estacionado en Terminal / Despacho esperando turno
        const angle = (idx / Math.max(1, plan.cards.length)) * Math.PI * 2;
        const r = 0.0006 + (idx % 3) * 0.00025;
        out[interno] = {
          interno,
          lat: LANDMARKS.TERMINAL.lat + Math.cos(angle) * r,
          lng: LANDMARKS.TERMINAL.lng + Math.sin(angle) * r,
          speed: 0,
          ts: nowMs,
          source: "SIM",
          status: "TERMINAL"
        };
      }
    });
    return out;
  }

  // Lee posiciones reales desde Firebase Realtime Database (REST API gratuita)
  async function fetchFirebasePositions(cfg) {
    if (!cfg.firebaseUrl) {
      return { ok: false, error: "Configure la URL de Firebase Realtime Database.", positions: {} };
    }
    const authQ = cfg.firebaseAuth ? `?auth=${encodeURIComponent(cfg.firebaseAuth)}` : "";
    const url = `${cfg.firebaseUrl}/flota_gps.json${authQ}`;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        return { ok: false, error: `Firebase HTTP ${res.status} (verifique URL y reglas de lectura/escritura).`, positions: {} };
      }
      const data = await res.json();
      const positions = {};
      if (data && typeof data === "object") {
        Object.keys(data).forEach((interno) => {
          const v = data[interno];
          if (v && typeof v.lat === "number" && typeof v.lng === "number") {
            positions[String(interno)] = {
              interno: String(interno),
              lat: v.lat,
              lng: v.lng,
              speed: Number(v.speed || 0),
              accuracy: Number(v.accuracy || 0),
              ts: Number(v.ts || Date.now()),
              source: "FIREBASE"
            };
          }
        });
      }
      return { ok: true, positions };
    } catch (err) {
      return { ok: false, error: "Sin conexión a Firebase: " + (err.message || err), positions: {} };
    }
  }

  // Lee posiciones reales desde servidor Traccar (API REST)
  async function fetchTraccarPositions(cfg) {
    if (!cfg.traccarUrl || !cfg.traccarUser) {
      return { ok: false, error: "Configure URL y usuario de Traccar.", positions: {} };
    }
    const headers = {
      Authorization: "Basic " + btoa(`${cfg.traccarUser}:${cfg.traccarPass || ""}`)
    };
    try {
      const [devRes, posRes] = await Promise.all([
        fetch(`${cfg.traccarUrl}/api/devices`, { headers }),
        fetch(`${cfg.traccarUrl}/api/positions`, { headers })
      ]);
      if (!devRes.ok || !posRes.ok) {
        return { ok: false, error: `Traccar HTTP ${devRes.status}/${posRes.status}`, positions: {} };
      }
      const devices = await devRes.json();
      const posList = await posRes.json();
      const devById = {};
      (devices || []).forEach((d) => {
        // Extraer interno del uniqueId o nombre (ej. "502" o "ALFA-502")
        const match = String(d.uniqueId || d.name || "").match(/\d{3}/);
        devById[d.id] = match ? match[0] : String(d.name || d.id);
      });
      const positions = {};
      (posList || []).forEach((p) => {
        const interno = devById[p.deviceId];
        if (!interno) return;
        positions[interno] = {
          interno,
          lat: Number(p.latitude),
          lng: Number(p.longitude),
          speed: Math.round(Number(p.speed || 0) * 1.852), // nudos -> km/h
          ts: p.fixTime ? Date.parse(p.fixTime) : Date.now(),
          source: "TRACCAR"
        };
      });
      return { ok: true, positions };
    } catch (err) {
      return { ok: false, error: "Error conectando a Traccar: " + (err.message || err), positions: {} };
    }
  }

  // Detecta automaticamente si algun carro con GPS real entro a una geocerca de punto de control
  function checkAutoGeofences(plan, positions, dateStr, minNowFloat) {
    if (!window.AlfaControl || !plan || !positions) return 0;
    let hits = 0;
    const lmList = Object.values(getEffectiveLandmarks());

    plan.cards.forEach((card) => {
      const interno = String(card.vehicle.interno);
      const pos = positions[interno];
      if (!pos || pos.source === "SIM") return;
      // Solo GPS frescos (< 3 min)
      if (Date.now() - pos.ts > 180000) return;

      const trip = card.trips.find((t) => minNowFloat >= t.startMin - 5 && minNowFloat <= t.endMin + 20);
      if (!trip || !trip.checkpoints || !trip.checkpoints.length) return;

      trip.checkpoints.forEach((cp, cpIdx) => {
        const lbl = String(cp.label || "").toLowerCase();
        const lm = lmList.find((x) => {
          const n = x.name.toLowerCase();
          return (
            (lbl.includes("hospital") && n.includes("hospital")) ||
            (lbl.includes("parque") && n.includes("parque")) ||
            (lbl.includes("ufps") && n.includes("ufps")) ||
            (lbl.includes("ermita") && n.includes("ermita")) ||
            (lbl.includes("hatillo") && n.includes("hatillo")) ||
            (lbl.includes("aguas") && n.includes("aguas")) ||
            (lbl.includes("llano") && n.includes("llano")) ||
            (lbl.includes("españa") && n.includes("españa")) ||
            (lbl.includes("juan") && n.includes("juan")) ||
            (lbl.includes("terminal") && n.includes("terminal"))
          );
        });
        if (!lm) return;
        const dist = distanceMeters(pos.lat, pos.lng, lm.lat, lm.lng);
        if (dist <= lm.radiusM) {
          const res = window.AlfaControl.recordPointScan(
            interno,
            trip.routeCode || "99",
            cpIdx,
            Math.round(minNowFloat),
            dateStr,
            "gps_geofence"
          );
          if (res && res.ok) hits++;
        }
      });
    });
    return hits;
  }

  // Descarga recorridos offline y puntos de control GPS sincronizados desde celulares
  async function fetchFirebaseOfflineRoutes(cfg, dateStr) {
    if (!cfg || !cfg.firebaseUrl || !dateStr) {
      return { ok: false, routes: {}, checkpoints: {} };
    }
    const authQ = cfg.firebaseAuth ? `?auth=${encodeURIComponent(cfg.firebaseAuth)}` : "";
    try {
      const [recRes, cpRes] = await Promise.all([
        fetch(`${cfg.firebaseUrl}/flota_recorridos/${encodeURIComponent(dateStr)}.json${authQ}`, { cache: "no-store" }),
        fetch(`${cfg.firebaseUrl}/flota_puntos_gps/${encodeURIComponent(dateStr)}.json${authQ}`, { cache: "no-store" })
      ]);
      const routesRaw = recRes.ok ? (await recRes.json()) || {} : {};
      const cpsRaw = cpRes.ok ? (await cpRes.json()) || {} : {};

      const routes = {};
      Object.keys(routesRaw).forEach((interno) => {
        const obj = routesRaw[interno];
        if (obj && typeof obj === "object") {
          routes[String(interno)] = Object.values(obj).sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
        }
      });

      const checkpoints = {};
      Object.keys(cpsRaw).forEach((interno) => {
        const obj = cpsRaw[interno];
        if (obj && typeof obj === "object") {
          checkpoints[String(interno)] = Object.values(obj).sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
        }
      });

      try {
        localStorage.setItem("alfa_gps_history_v1_" + dateStr, JSON.stringify({ routes, checkpoints, syncedAt: Date.now() }));
      } catch (e) {}

      return { ok: recRes.ok || cpRes.ok, routes, checkpoints };
    } catch (err) {
      return { ok: false, error: err.message || String(err), routes: {}, checkpoints: {} };
    }
  }

  // Ingesta puntos de control grabados offline en celulares usando la hora EXACTA en que pasaron
  function ingestOfflineCheckpoints(plan, checkpointsByInterno, dateStr) {
    if (!window.AlfaControl || !plan || !checkpointsByInterno) return 0;
    let hits = 0;

    plan.cards.forEach((card) => {
      const interno = String(card.vehicle.interno);
      const events = checkpointsByInterno[interno];
      if (!Array.isArray(events) || !events.length) return;

      events.forEach((ev) => {
        const minEv = Number(ev.minOfDay);
        if (!Number.isFinite(minEv)) return;
        const cpName = String(ev.checkpoint || "").toLowerCase();
        const trip = card.trips.find((t) => minEv >= t.startMin - 10 && minEv <= t.endMin + 30);
        if (!trip || !trip.checkpoints || !trip.checkpoints.length) return;

        trip.checkpoints.forEach((cp, cpIdx) => {
          const lbl = String(cp.label || "").toLowerCase();
          const match =
            (lbl.includes("hospital") && cpName.includes("hospital")) ||
            (lbl.includes("parque") && cpName.includes("parque")) ||
            (lbl.includes("ufps") && cpName.includes("ufps")) ||
            (lbl.includes("ermita") && cpName.includes("ermita")) ||
            (lbl.includes("hatillo") && cpName.includes("hatillo")) ||
            (lbl.includes("aguas") && cpName.includes("aguas")) ||
            (lbl.includes("llano") && cpName.includes("llano")) ||
            (lbl.includes("españa") && cpName.includes("españa")) ||
            (lbl.includes("juan") && cpName.includes("juan")) ||
            (lbl.includes("terminal") && cpName.includes("terminal")) ||
            (lbl.includes("circunvalar") && cpName.includes("circunvalar")) ||
            (lbl.includes("mercado") && cpName.includes("mercado")) ||
            (lbl.includes("lagos") && cpName.includes("lagos"));
          if (!match) return;

          const res = window.AlfaControl.recordPointScan(
            interno,
            trip.routeCode || "99",
            cpIdx,
            Math.round(minEv),
            dateStr,
            "gps_offline_sync"
          );
          if (res && res.ok) hits++;
        });
      });
    });

    return hits;
  }

  // Envia una prueba de posicion a Firebase para verificar que la URL y reglas funcionan
  async function testFirebaseWrite(cfg) {
    if (!cfg.firebaseUrl) return { ok: false, error: "Escriba primero la URL de Firebase." };
    const authQ = cfg.firebaseAuth ? `?auth=${encodeURIComponent(cfg.firebaseAuth)}` : "";
    const url = `${cfg.firebaseUrl}/flota_gps/_test_despacho.json${authQ}`;
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ok: true, ts: Date.now(), from: "Agente Despacho Alfa" })
      });
      if (!res.ok) return { ok: false, error: `Firebase respondió HTTP ${res.status}. Revise las reglas de la base.` };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: "No se pudo conectar a Firebase: " + (err.message || err) };
    }
  }

  window.AlfaGpsTracker = {
    getEffectiveLandmarks,
    saveCustomLandmark,
    syncLandmarksFromCloud,
    OCANA_CENTER,
    LANDMARKS,
    ROUTE_PATHS,
    getCfg,
    saveCfg,
    distanceMeters,
    buildSimulatedPositions,
    fetchFirebasePositions,
    fetchFirebaseOfflineRoutes,
    ingestOfflineCheckpoints,
    fetchTraccarPositions,
    checkAutoGeofences,
    testFirebaseWrite
  };
  window.AlfaGPS = window.AlfaGpsTracker;
})();
