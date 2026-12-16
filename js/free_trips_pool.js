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

  // Aplica viajes cedidos y reasignados a la lista de viajes de un vehículo, manteniendo orden cronológico
  function applyPoolToVehicleTrips(interno, baseTrips, poolMap) {
    const myInt = String(interno);
    const items = Object.values(poolMap || {});
    const cededKeys = new Set();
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
    applyPoolToVehicleTrips
  };
})();
