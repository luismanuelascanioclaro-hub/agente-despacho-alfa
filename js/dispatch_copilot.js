// Copiloto de Despacho en Tiempo Real (Fase 1 + Fase 2: Memoria y Aprendizaje)
// Analiza GPS real + puntos de control + horarios, y aprende tiempos reales por ruta/hora.
(function () {
  const TERMINAL_COORDS = { lat: 8.2345, lng: -73.3555 };
  const LEARNING_KEY = "alfa_copilot_learning_v1";
  const AUTO_MODE_KEY = "alfa_copilot_auto_mode_v1";
  const dismissedIds = new Set();
  const recordedToday = new Set();
  const autoExecutedIds = new Set();

  function isAutoMode() {
    try {
      return localStorage.getItem(AUTO_MODE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function loadLearning() {
    try {
      return JSON.parse(localStorage.getItem(LEARNING_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function saveLearning(mem) {
    try {
      localStorage.setItem(LEARNING_KEY, JSON.stringify(mem));
      if (typeof location !== "undefined" && location.protocol.startsWith("http")) {
        fetch("/api/rtdb/copilot_learning.json", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mem)
        }).catch(() => {});
      }
    } catch (_) {}
  }

  function makePatternKey(routeName, startHm) {
    const hour = String(startHm || "00:00").split(":")[0].padStart(2, "0");
    return `${String(routeName || "RUTA").trim().toUpperCase()}|${hour}`;
  }

  function recordObservation(routeName, startHm, delayMin, obsId) {
    if (recordedToday.has(obsId)) return;
    recordedToday.add(obsId);
    const mem = loadLearning();
    const key = makePatternKey(routeName, startHm);
    const cur = mem[key] || { samples: 0, avgDelayMin: 0, dismissed: 0 };
    const n = cur.samples + 1;
    const avg = cur.samples === 0 ? delayMin : Number((cur.avgDelayMin * 0.75 + delayMin * 0.25).toFixed(1));
    mem[key] = { ...cur, samples: n, avgDelayMin: avg, lastUpdated: Date.now() };
    saveLearning(mem);
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getNowMinutes() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }

  function hmToMin(hm) {
    if (!hm || !hm.includes(":")) return null;
    const [h, m] = hm.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  }

  function findBestReliefCandidate(cards, gpsMap, targetTrip, excludeInterno) {
    const startMin = hmToMin(targetTrip.startHm);
    if (startMin === null) return null;
    for (const c of cards) {
      const interno = String(c.vehicle && c.vehicle.interno || "");
      if (!interno || interno === String(excludeInterno)) continue;
      const pos = gpsMap[interno];
      const atTerminal = pos && haversineKm(pos.lat, pos.lng, TERMINAL_COORDS.lat, TERMINAL_COORDS.lng) <= 0.45;
      const hasConflict = (c.trips || []).some((t) => {
        const ts = hmToMin(t.startHm);
        const te = hmToMin(t.endHm) || (ts !== null ? ts + 45 : null);
        return ts !== null && Math.abs(ts - startMin) < 35 || (ts !== null && te !== null && startMin >= ts && startMin <= te);
      });
      if (!hasConflict && (atTerminal || !pos)) {
        return { interno, atTerminal: Boolean(atTerminal) };
      }
    }
    return null;
  }

  function evaluate(cards, gpsMap) {
    const nowMin = getNowMinutes();
    const alerts = [];
    if (!Array.isArray(cards) || !cards.length || !gpsMap) return alerts;

    for (const c of cards) {
      const interno = String(c.vehicle && c.vehicle.interno || "");
      const pos = gpsMap[interno];
      if (!pos || !Number.isFinite(Number(pos.lat)) || !Number.isFinite(Number(pos.lng))) continue;

      const nextTrip = (c.trips || []).find((t) => {
        const s = hmToMin(t.startHm);
        return s !== null && s >= nowMin - 5 && s <= nowMin + 30;
      });
      if (!nextTrip) continue;

      const startMin = hmToMin(nextTrip.startHm);
      const distKm = haversineKm(Number(pos.lat), Number(pos.lng), TERMINAL_COORDS.lat, TERMINAL_COORDS.lng);
      if (distKm <= 0.35) continue; // Ya está en terminal

      const speedKmh = Math.max(Number(pos.speed || 0), 18);
      const etaMin = (distKm / speedKmh) * 60;
      const delayMin = Math.round(nowMin + etaMin - startMin);

      if (delayMin < 2) continue;

      const alertId = `${interno}_${nextTrip.startHm}`;
      const patternKey = makePatternKey(nextTrip.routeName, nextTrip.startHm);
      recordObservation(nextTrip.routeName, nextTrip.startHm, delayMin, alertId);

      const mem = loadLearning();
      const learned = mem[patternKey];
      const extraTol = learned && learned.samples >= 3 && learned.avgDelayMin >= 3
        ? Math.min(4, Math.round(learned.avgDelayMin * 0.5))
        : 0;
      if (delayMin < 2 + extraTol) continue;

      if (dismissedIds.has(alertId)) continue;

      const severity = delayMin >= 10 ? "CRITICO" : delayMin >= 5 ? "MODERADO" : "LEVE";
      const candidate = delayMin >= 5 ? findBestReliefCandidate(cards, gpsMap, nextTrip, interno) : null;

      alerts.push({
        id: alertId,
        patternKey,
        learnedAvg: learned && learned.samples >= 3 ? learned.avgDelayMin : null,
        interno,
        placa: c.vehicle.placa || "",
        trip: nextTrip,
        distKm: distKm.toFixed(1),
        delayMin,
        severity,
        candidate
      });
    }

    const order = { CRITICO: 0, MODERADO: 1, LEVE: 2 };
    alerts.sort((a, b) => order[a.severity] - order[b.severity] || b.delayMin - a.delayMin);
    return alerts;
  }

  async function executeRelief(a) {
    if (!a || !a.candidate || autoExecutedIds.has(a.id)) return false;
    autoExecutedIds.add(a.id);
    try {
      if (window.AlfaFreeTripsPool) {
        const dateStr = window.AlfaFreeTripsPool.getTodayStr();
        const poolId = window.AlfaFreeTripsPool.makeTripKey(a.interno, a.trip);
        await window.AlfaFreeTripsPool.savePoolItem(dateStr, poolId, {
          id: poolId,
          fromInterno: String(a.interno),
          routeName: a.trip.routeName || "",
          startHm: a.trip.startHm || "",
          endHm: a.trip.endHm || "",
          reason: `Auto-Relevo IA (+${a.delayMin}m)`,
          status: "ASIGNADO",
          assignedTo: String(a.candidate.interno),
          assignedAt: Date.now()
        });
      }
      dismissedIds.add(a.id);
      return true;
    } catch (_) {
      return false;
    }
  }

  function renderPanel(alerts) {
    const el = document.getElementById("dispatch-copilot-panel");
    if (!el) return;
    const autoOn = isAutoMode();
    const modeBtn = `
      <button onclick="AlfaCopilot.toggleAutoMode()"
              class="px-2.5 py-1 rounded-full text-[10px] font-black border ${
                autoOn
                  ? "bg-purple-600/30 text-purple-200 border-purple-400/60"
                  : "bg-slate-800 text-slate-300 border-slate-700"
              }">
        ${autoOn ? "🤖 Piloto Automático: ON" : "🧑‍✈️ Modo Copiloto"}
      </button>`;

    if (!alerts.length) {
      el.innerHTML = `
        <div class="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span class="text-base">🧠</span>
            <div>
              <div class="text-xs font-black text-emerald-300">Copiloto de Despacho IA · En Vivo</div>
              <div class="text-[11px] text-slate-400">Sin retrasos críticos detectados en los vehículos con GPS activo.</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            ${modeBtn}
            <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-black border border-emerald-500/30">● OPERACIÓN NORMAL</span>
          </div>
        </div>`;
      return;
    }

    el.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-black text-amber-300">🧠 Copiloto de Despacho IA · ${alerts.length} alerta(s) en vivo</div>
          <div class="flex items-center gap-2">${modeBtn}</div>
        </div>
        <div class="space-y-2">
          ${alerts.slice(0, 5).map((a) => {
            const badge = a.severity === "CRITICO"
              ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
              : a.severity === "MODERADO"
              ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
              : "bg-sky-500/20 text-sky-300 border-sky-500/40";
            const msg = a.candidate
              ? `Sugerencia: Relevar turno ${a.trip.startHm} (${a.trip.routeName}) con <strong>#${a.candidate.interno}</strong>${a.candidate.atTerminal ? " (en terminal)" : ""}.`
              : `A ${a.distKm} km de terminal · posible retraso de +${a.delayMin} min para salida ${a.trip.startHm}.`;
            return `
              <div class="p-2.5 rounded-xl bg-slate-950 border ${badge} flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs">
                  <span class="font-black text-white">#${a.interno}</span>
                  <span class="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-black border ${badge}">${a.severity} +${a.delayMin}m</span>
                  <div class="text-[11px] text-slate-300 mt-0.5">${msg}</div>
                </div>
                <button onclick="AlfaCopilot.dismiss('${a.id}')"
                        class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold">
                  ✓ Entendido
                </button>
              </div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function tick() {
    try {
      const snapRaw = localStorage.getItem("alfa_active_cards_v1");
      const snap = snapRaw ? JSON.parse(snapRaw) : null;
      const cards = (snap && snap.cards) || [];
      const gpsMap = (window.AlfaGpsTracker && window.AlfaGpsTracker.getLastPositions && window.AlfaGpsTracker.getLastPositions()) || {};
      const alerts = evaluate(cards, gpsMap);
      if (isAutoMode()) {
        for (const a of alerts) {
          if (a.severity === "CRITICO" && a.candidate) {
            executeRelief(a);
          }
        }
      }
      renderPanel(alerts);
    } catch (_) {}
  }

  window.AlfaCopilot = {
    evaluate,
    tick,
    toggleAutoMode() {
      try {
        localStorage.setItem(AUTO_MODE_KEY, isAutoMode() ? "0" : "1");
      } catch (_) {}
      tick();
    },
    dismiss(id) {
      dismissedIds.add(id);
      tick();
    }
  };

  setInterval(tick, 10000);
  setTimeout(tick, 2000);
})();
