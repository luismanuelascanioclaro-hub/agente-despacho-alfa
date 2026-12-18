// Copiloto de Despacho en Tiempo Real (Fase 1)
// Analiza GPS real + puntos de control + horarios para detectar retrasos y sugerir relevos.
(function () {
  const TERMINAL_COORDS = { lat: 8.2345, lng: -73.3555 };
  const dismissedIds = new Set();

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
      if (dismissedIds.has(alertId)) continue;

      const severity = delayMin >= 10 ? "CRITICO" : delayMin >= 5 ? "MODERADO" : "LEVE";
      const candidate = delayMin >= 5 ? findBestReliefCandidate(cards, gpsMap, nextTrip, interno) : null;

      alerts.push({
        id: alertId,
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

  function renderPanel(alerts) {
    const el = document.getElementById("dispatch-copilot-panel");
    if (!el) return;

    if (!alerts.length) {
      el.innerHTML = `
        <div class="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span class="text-base">🧠</span>
            <div>
              <div class="text-xs font-black text-emerald-300">Copiloto de Despacho IA · En Vivo</div>
              <div class="text-[11px] text-slate-400">Sin retrasos críticos detectados en los vehículos con GPS activo.</div>
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-black border border-emerald-500/30">● OPERACIÓN NORMAL</span>
        </div>`;
      return;
    }

    el.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="text-xs font-black text-amber-300">🧠 Copiloto de Despacho IA · ${alerts.length} alerta(s) en vivo</div>
          <span class="text-[10px] text-slate-400">Razonamiento automático GPS + Horario</span>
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
      renderPanel(alerts);
    } catch (_) {}
  }

  window.AlfaCopilot = {
    evaluate,
    tick,
    dismiss(id) {
      dismissedIds.add(id);
      tick();
    }
  };

  setInterval(tick, 10000);
  setTimeout(tick, 2000);
})();
