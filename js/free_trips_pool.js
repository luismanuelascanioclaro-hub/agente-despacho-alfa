// Motor Compartido de Viajes Libres, Cesión por Taller y Reasignación (Microbuses 500)
(function () {
  const LOCAL_POOL_KEY = "alfa_free_trips_pool_v1_";
  const IS_HTTP = typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol);

  function getTodayStr() {
    return new Date().toISOString().slice(0, 10);
  }

  function makeTripKey(fromInterno, trip) {
    return String(fromInterno) + "_" + String(trip.startMin) + "_" + String(trip.route || "").replace(/[^A-Z0-9]/gi, "").slice(0, 12);
  }

  async function loadPool(dateStr) {
    const d = dateStr || getTodayStr();
    const localKey = LOCAL_POOL_KEY + d;
    let map = {};
    try {
      const raw = localStorage.getItem(localKey);
      if (raw) map = JSON.parse(raw) || {};
    } catch (e) {}

    if (IS_HTTP && typeof fetch !== "undefined") {
      try {
        const res = await fetch("/api/rtdb/viajes_libres/" + encodeURIComponent(d) + ".json", { cache: "no-store" });
        if (res.ok) {
          const remote = await res.json();
          if (remote && typeof remote === "object") {
            map = Object.assign({}, map, remote);
            try { localStorage.setItem(localKey, JSON.stringify(map)); } catch (e) {}
          }
        }
      } catch (e) {}
    }
    return map;
  }

  async function savePoolItem(dateStr, itemId, item) {
    const d = dateStr || getTodayStr();
    const localKey = LOCAL_POOL_KEY + d;
    let map = {};
    try {
      const raw = localStorage.getItem(localKey);
      if (raw) map = JSON.parse(raw) || {};
    } catch (e) {}
    map[itemId] = item;
    try { localStorage.setItem(localKey, JSON.stringify(map)); } catch (e) {}

    if (IS_HTTP && typeof fetch !== "undefined") {
      try {
        await fetch("/api/rtdb/viajes_libres/" + encodeURIComponent(d) + "/" + encodeURIComponent(itemId) + ".json", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item)
        });
      } catch (e) {}
    }
    return item;
  }

  // Valida si un vehículo puede tomar el viaje sin cruzarse con sus propios viajes activos
  function canVehicleTakeTrip(candidateTrips, freeTripItem) {
    const s = Number(freeTripItem.trip.startMin);
    const e = Number(freeTripItem.trip.endMin);
    const minNow = new Date().getHours() * 60 + new Date().getMinutes();
    if (s < minNow - 5) {
      return { ok: false, reason: "La hora de salida (" + freeTripItem.trip.startHm + ") ya pasó." };
    }
    for (const t of (candidateTrips || [])) {
      if (t._ceded) continue;
      // Margen de 2 minutos entre llegada y siguiente salida
      if (!(e + 2 <= t.startMin || s >= t.endMin + 2)) {
        return { ok: false, reason: "Se cruza con su viaje #" + t.tripNumber + " (" + t.startHm + "–" + t.endHm + ")." };
      }
    }
    return { ok: true, reason: "Horario compatible" };
  }


  // Busca si un microbús tiene hueco libre O cuál es su viaje más cercano en tiempo que puede cambiarse sin afectar otros viajes
  function findNearestSwappableTrip(candidateTrips, freeTripItem) {
    const direct = canVehicleTakeTrip(candidateTrips, freeTripItem);
    if (direct.ok) {
      return { ok: true, mode: "FREE_SLOT", diffMin: 0, swapTrip: null, label: "✅ Hueco libre (sin quitar viajes)" };
    }
    const s = Number(freeTripItem.trip.startMin);
    const e = Number(freeTripItem.trip.endMin);
    const minNow = new Date().getHours() * 60 + new Date().getMinutes();
    if (s < minNow - 5) return { ok: false, reason: "Hora ya pasó" };

    // Evaluar cada viaje futuro del candidato para ver si reemplazándolo por el viaje libre NO se cruza con los demás
    const candidates = [];
    for (const t of (candidateTrips || [])) {
      if (t._ceded) continue;
      if (Number(t.startMin) < minNow - 5) continue;
      const others = (candidateTrips || []).filter((o) => o !== t && !o._ceded);
      let conflict = false;
      for (const o of others) {
        if (!(e + 2 <= o.startMin || s >= o.endMin + 2)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) {
        const diff = Math.abs(Number(t.startMin) - s);
        candidates.push({
          ok: true,
          mode: "SWAP_NEAREST",
          diffMin: diff,
          swapTrip: t,
          label: "🔄 Cambia su " + t.startHm + " (" + t.route + ", diff " + diff + " min)"
        });
      }
    }
    if (!candidates.length) return { ok: false, reason: "Afecta otros viajes" };
    candidates.sort((a, b) => a.diffMin - b.diffMin);
    return candidates[0];
  }

  // Aplica viajes cedidos y reasignados a la lista de viajes de un vehículo, manteniendo orden cronológico
  function applyPoolToVehicleTrips(interno, baseTrips, poolMap) {
    const myInt = String(interno);
    const items = Object.values(poolMap || {});
    const cededKeys = new Set();
    const swappedOutKeys = new Set();
    items.forEach((it) => {
      if (it && it.status === "ASIGNADO" && String(it.assignedTo) === myInt && it.swappedOutPoolId) {
        swappedOutKeys.add(it.swappedOutPoolId);
      }
    });
    const cededInfo = {};

    items.forEach((it) => {
      if (!it || !it.trip) return;
      if (String(it.fromInterno) === myInt && (it.status === "LIBRE" || it.status === "SOLICITADO" || it.status === "ASIGNADO")) {
        cededKeys.add(it.id);
        cededInfo[it.id] = it;
      }
    });

    const result = [];
    (baseTrips || []).forEach((t) => {
      const k = makeTripKey(myInt, t);
      if (swappedOutKeys.has(k)) return;
      if (cededKeys.has(k)) {
        const info = cededInfo[k];
        result.push({
          ...t,
          _poolId: k,
          _ceded: true,
          _cededReason: info.reason || "Taller",
          _assignedTo: info.assignedTo || null
        });
      } else {
        result.push({ ...t, _poolId: k });
      }
    });

    // Insertar viajes reasignados hacia este vehículo
    items.forEach((it) => {
      if (!it || !it.trip) return;
      if (it.status === "ASIGNADO" && String(it.assignedTo) === myInt) {
        result.push({
          ...it.trip,
          _poolId: it.id,
          _reassignedFrom: it.fromInterno
        });
      }
    });

    // Ordenar estrictamente por hora de salida (startMin) y renumerar
    result.sort((a, b) => Number(a.startMin) - Number(b.startMin));
    result.forEach((t, idx) => {
      t.tripNumber = idx + 1;
    });
    return result;
  }

  window.AlfaFreeTripsPool = {
    getTodayStr,
    makeTripKey,
    loadPool,
    savePoolItem,
    canVehicleTakeTrip,
    findNearestSwappableTrip,
    applyPoolToVehicleTrips
  };
})();
