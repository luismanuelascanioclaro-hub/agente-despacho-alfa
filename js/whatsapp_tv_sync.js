// Módulo de Mensajería WhatsApp para Conductores y Sincronización en Vivo con Pantalla TV / Vista Móvil

(function () {
  const LIVE_SNAPSHOT_KEY = "alfa_live_snapshot_v1";
  const WA_SENT_PREFIX = "alfa_wa_sent_v1_";
  let bc = null;
  try {
    if ("BroadcastChannel" in window) {
      bc = new BroadcastChannel("alfa_dispatch_live_channel_v1");
    }
  } catch (e) {}

  function cleanPhone(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length === 10 && digits.startsWith("3")) {
      return "57" + digits;
    }
    return digits;
  }

  function buildCardWhatsAppText(card, meta) {
    const { dateStr = "", modalityLabel = "", shiftLabel = "" } = meta || {};
    const lines = [
      `🚌 *ALFA TRANSPORTES S.A. - OCAÑA*`,
      `📋 *TARJETA OFICIAL DE RECORRIDOS*`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `📅 *Fecha:* ${dateStr}`,
      `🛣️ *Modalidad:* ${modalityLabel}`,
      `🕒 *Jornada:* ${shiftLabel}`,
      `🔢 *VEHÍCULO INTERNO:* #${card.vehicle.interno} (${card.vehicle.placa})`,
      `🏷️ *TARJETA ASIGNADA:* ${card.cardId}`,
      `👤 *Conductor:* ${card.vehicle.conductor}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `*HORARIOS DE SALIDA (${card.trips.length} VUELTAS):*`
    ];

    card.trips.forEach((t) => {
      const hookNote = t.isHookedAC ? " _(Engancha Llano)_" : "";
      lines.push(`${t.tripNumber}. *${t.startHm}* ➔ *${t.route}* _(Fin: ${t.endHm})_${hookNote}`);
      if (t.checkpoints && t.checkpoints.length) {
        lines.push(`   📍 ${t.checkpoints.map((cp) => `${cp.label} ${cp.hm}`).join(" · ")}`);
      }
    });

    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`✅ _Por favor estar en despacho 5 min antes de cada salida._`);

    // Línea de código para la App del Conductor (horarios de cada punto de control)
    if (window.AlfaWA) {
      const cfg = window.AlfaControl ? window.AlfaControl.getCfg() : { lateTol: 2, earlyTol: 1, dispatchPhone: "" };
      const toMin = (hm) => {
        const p = String(hm).split(":");
        return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
      };
      const code = window.AlfaWA.encodeCardLine({
        date: dateStr,
        interno: card.vehicle.interno,
        phone: cfg.dispatchPhone || "",
        lateTol: cfg.lateTol,
        earlyTol: cfg.earlyTol,
        trips: card.trips.map((t) => ({
          c: t.routeCode || "99",
          s: t.startMin,
          e: t.endMin,
          k: (t.checkpoints || []).map((cp) => toMin(cp.hm))
        }))
      });
      lines.push(``);
      lines.push(`📲 _App del Conductor: copie todo este mensaje y péguelo en la app._`);
      lines.push(code);
    }
    return lines.join("\n");
  }

  function buildTripReminderWhatsAppText(trip, meta) {
    const { dateStr = "", modalityLabel = "" } = meta || {};
    const nextTxt = trip.nextRoute
      ? `\n⏭️ *Siguiente turno:* ${trip.nextHm} - ${trip.nextRoute}`
      : `\n🏁 _Último recorrido de su jornada._`;

    return [
      `🔔 *LLAMADO A DESPACHO - ALFA S.A.*`,
      `📅 ${dateStr} | ${modalityLabel}`,
      `🚌 *INTERNO #${trip.interno}* (${trip.placa}) · *Tarjeta ${trip.cardId}*`,
      `🛣️ *RUTA:* ${trip.route} _(Vuelta ${trip.tripNumber}/${trip.totalCardTrips})_`,
      `⏰ *HORA DE SALIDA:* *${trip.startHm}* (${trip.startAmPm})`,
      `🏁 *Llegada est.:* ${trip.endHm}${nextTxt}`
    ].join("\n");
  }

  function buildGroupRosterWhatsAppText(plan, meta) {
    const { dateStr = "", modalityLabel = "", shiftLabel = "" } = meta || {};
    const lines = [
      `📢 *PROGRAMACIÓN GENERAL DEL DÍA - ALFA S.A.*`,
      `📅 *Fecha:* ${dateStr}`,
      `🛣️ *Modalidad:* ${modalityLabel} (${plan.cards.length} Vehículos)`,
      `🕒 *Jornada:* ${shiftLabel}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `*ORDEN DE TARJETAS Y 1RA SALIDA:*`
    ];

    plan.cards.forEach((c) => {
      const first = c.trips[0];
      const firstTxt = first ? `${first.startHm} (${first.route})` : "Sin turno";
      lines.push(`• *${c.cardId}* ➔ *Int #${c.vehicle.interno}* (${c.vehicle.placa}) | 1ra: *${firstTxt}*`);
    });

    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`📊 _Total salidas programadas hoy: ${plan.audit.totalAssigned} viajes._`);
    return lines.join("\n");
  }

  function openWhatsAppLink(rawPhone, text) {
    const phone = cleanPhone(rawPhone);
    const encoded = encodeURIComponent(text);
    const url = phone
      ? `https://wa.me/${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  }

  function getSentStatusMap(dateStr, modality, shiftType) {
    try {
      const raw = localStorage.getItem(`${WA_SENT_PREFIX}${dateStr}_${modality}_${shiftType}`);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function markCardSent(dateStr, modality, shiftType, cardId, hm) {
    try {
      const key = `${WA_SENT_PREFIX}${dateStr}_${modality}_${shiftType}`;
      const map = getSentStatusMap(dateStr, modality, shiftType);
      map[cardId] = hm;
      localStorage.setItem(key, JSON.stringify(map));
    } catch (e) {}
  }

  const IS_HTTP_CLOUD = typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol);
  let _lastCloudPushTs = 0;
  let _lastCloudSig = "";
  let _pendingCloudTimer = null;

  function _pushSnapshotToCloud(payload) {
    if (!IS_HTTP_CLOUD || typeof fetch === "undefined") return;
    const sig = JSON.stringify({
      d: payload && payload.dateStr,
      m: payload && payload.modalityLabel,
      c: payload && payload.cards ? payload.cards.length : 0,
      call: payload && payload.lastCall ? payload.lastCall.id || payload.lastCall.tripKey || payload.lastCall.startHm : ""
    });
    const now = Date.now();
    const urgent = sig !== _lastCloudSig;
    if (!urgent && now - _lastCloudPushTs < 2000) {
      if (!_pendingCloudTimer) {
        _pendingCloudTimer = setTimeout(() => {
          _pendingCloudTimer = null;
          _pushSnapshotToCloud(readLiveSnapshot() || payload);
        }, 2000);
      }
      return;
    }
    _lastCloudSig = sig;
    _lastCloudPushTs = now;
    fetch("/api/live-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).catch(() => {});
  }

  // Publica el estado en tiempo real hacia pantalla_tv.html y vista_conductor.html (Local + Nube Render)
  function publishLiveSnapshot(payload) {
    try {
      const serialized = JSON.stringify(payload);
      localStorage.setItem(LIVE_SNAPSHOT_KEY, serialized);
      if (bc) bc.postMessage(payload);
      _pushSnapshotToCloud(payload);
    } catch (e) {}
  }

  function readLiveSnapshot() {
    try {
      const raw = localStorage.getItem(LIVE_SNAPSHOT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function subscribeLiveSnapshot(callback) {
    if (bc) {
      bc.onmessage = (ev) => {
        if (ev && ev.data) callback(ev.data);
      };
    }
    window.addEventListener("storage", (ev) => {
      if (ev.key === LIVE_SNAPSHOT_KEY && ev.newValue) {
        try {
          callback(JSON.parse(ev.newValue));
        } catch (e) {}
      }
    });

    if (IS_HTTP_CLOUD && typeof fetch !== "undefined") {
      const pullOnce = () => {
        fetch("/api/live-snapshot", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((snap) => {
            if (snap && snap.cards && snap.cards.length) {
              try { localStorage.setItem(LIVE_SNAPSHOT_KEY, JSON.stringify(snap)); } catch (e) {}
              callback(snap);
            }
          })
          .catch(() => {});
      };
      pullOnce();

      if (typeof EventSource !== "undefined") {
        try {
          const es = new EventSource("/api/live-stream");
          es.onmessage = (ev) => {
            try {
              const snap = JSON.parse(ev.data);
              if (snap && snap.cards) {
                try { localStorage.setItem(LIVE_SNAPSHOT_KEY, JSON.stringify(snap)); } catch (e) {}
                callback(snap);
              }
            } catch (e) {}
          };
        } catch (e) {}
      }
      setInterval(pullOnce, 4000);
    }
  }

  const BRIDGE_URL = "http://127.0.0.1:3845";

  async function bridgeFetch(endpoint, options = {}, timeoutMs = 4000) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(`${BRIDGE_URL}${endpoint}`, {
        ...options,
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
        signal: ctrl ? ctrl.signal : undefined
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || `HTTP ${res.status}`, ...data };
      }
      return data;
    } catch (err) {
      return { ok: false, offline: true, error: "Puente local apagado. Ejecute INICIAR_PUENTE_WHATSAPP.bat" };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const bridge = {
    url: BRIDGE_URL,
    status: () => bridgeFetch("/status", { method: "GET" }, 2500),
    batchStatus: () => bridgeFetch("/batch-status", { method: "GET" }, 2500),
    sendOne: (phone, message) =>
      bridgeFetch("/send", { method: "POST", body: JSON.stringify({ phone, message }) }, 25000),
    sendBatch: (items, delayMs = 4000) =>
      bridgeFetch("/send-batch", { method: "POST", body: JSON.stringify({ items, delayMs }) }, 10000),
    cancelBatch: () => bridgeFetch("/cancel-batch", { method: "POST" }, 4000),
    logout: () => bridgeFetch("/logout", { method: "POST" }, 6000)
  };

  window.AlfaWhatsAppTV = {
    cleanPhone,
    buildCardWhatsAppText,
    buildTripReminderWhatsAppText,
    buildGroupRosterWhatsAppText,
    openWhatsAppLink,
    copyToClipboard,
    getSentStatusMap,
    markCardSent,
    publishLiveSnapshot,
    readLiveSnapshot,
    subscribeLiveSnapshot,
    bridge
  };
})();
