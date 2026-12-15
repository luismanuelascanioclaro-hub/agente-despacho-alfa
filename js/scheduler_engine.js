// Motor Algorítmico del Agente de Asignación, Reglas Operativas y Auditoría - Alfa S.A.

(function () {
  const DURATIONS = {
    "DIRECTO UFPS": 57,
    "DIRECTO UFPSO": 57,
    "NUEVA ESPAÑA": 68,
    "ERMITA": 73,
    "HATILLO": 95,
    "CIRCUNVALAR UFPS": 45,
    "450_LAGOS": 75,
    "AGUAS CLARAS": 107,
    "LLANO": 56,
    "JUAN XXIII": 75
  };

  const DEFAULT_FREQS = {
    "DIRECTO UFPS": 4,
    "NUEVA ESPAÑA": 10,
    "ERMITA": 16,
    "HATILLO": 25,
    "CIRCUNVALAR UFPS": 10,
    "450_LAGOS": 30,
    "AGUAS CLARAS": 12,
    "LLANO": 12,
    "JUAN XXIII": 8
  };

  let activeRouteOverrides = {};

  function getEffectiveDuration(routeId, overrides) {
    const ov = (overrides || activeRouteOverrides || {})[routeId];
    if (ov && Number(ov.duration) >= 10) return Math.round(Number(ov.duration));
    return DURATIONS[routeId] || 60;
  }

  function getEffectiveFreq(routeId, overrides) {
    const ov = (overrides || activeRouteOverrides || {})[routeId];
    if (ov && Number(ov.freq) >= 2) return Math.round(Number(ov.freq));
    return DEFAULT_FREQS[routeId] || 15;
  }

  function hasCustomRouteParams(modality, enabledRoutesSet, overrides) {
    const ovMap = overrides || {};
    const configs = window.ALFA_ROUTES_CONFIG[modality] || [];
    for (const rc of configs) {
      if (!enabledRoutesSet.has(rc.id)) continue;
      const ov = ovMap[rc.id];
      if (!ov) continue;
      if (ov.duration && Number(ov.duration) !== rc.duration) return true;
      if (ov.freq && Number(ov.freq) !== (DEFAULT_FREQS[rc.id] || 15)) return true;
    }
    return false;
  }

  function hmToMin(hm) {
    if (!hm || typeof hm !== "string") return 0;
    const parts = hm.trim().split(":");
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
  }

  function minToHm(mins) {
    const m = Math.max(0, Math.round(mins));
    const hh = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function formatAmPm(hm) {
    const mins = hmToMin(hm);
    let h = Math.floor(mins / 60);
    const m = String(mins % 60).padStart(2, "0");
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, "0")}:${m} ${ampm}`;
  }

  function getRouteMeta(modality, routeId, overrides) {
    const list = window.ALFA_ROUTES_CONFIG[modality] || [];
    const baseFound =
      list.find((r) => r.id === routeId) ||
      [...window.ALFA_ROUTES_CONFIG.DIRECTOS, ...window.ALFA_ROUTES_CONFIG.AGUAS_CLARAS].find(
        (r) => r.id === routeId
      ) || {
        id: routeId,
        code: "99",
        name: routeId,
        duration: DURATIONS[routeId] || 60,
        color: "#64748b",
        checkpoints: [
          { label: "Salida Terminal", offset: 0 },
          { label: "Punto Medio", offset: Math.round((DURATIONS[routeId] || 60) / 2) },
          { label: "Retorno Terminal", offset: DURATIONS[routeId] || 60 }
        ]
      };

    const effDur = getEffectiveDuration(routeId, overrides);
    if (effDur === baseFound.duration) return baseFound;

    const ratio = effDur / (baseFound.duration || 60);
    const scaledCps = (baseFound.checkpoints || []).map((cp, idx, arr) => ({
      label: cp.label,
      offset: idx === 0 ? 0 : idx === arr.length - 1 ? effDur : Math.round(cp.offset * ratio)
    }));
    return { ...baseFound, duration: effDur, checkpoints: scaledCps };
  }

  // Construye el pool oficial de salidas según modalidad, rutas habilitadas, frecuencias y ventana horaria
  function buildTripPool(modality, shiftType, enabledRoutesSet, customStartMin, customEndMin, routeOverrides) {
    const pool = [];
    const isSabManana = shiftType === "SAB_MANANA";
    const isSabTarde = shiftType === "SAB_TARDE";

    let minTime = 0;
    let maxTime = 24 * 60;
    if (isSabManana) {
      minTime = hmToMin("05:00");
      maxTime = hmToMin("13:34");
    } else if (isSabTarde) {
      minTime = hmToMin("13:35");
      maxTime = hmToMin("20:00");
    } else if (shiftType === "PERSONALIZADO") {
      minTime = customStartMin ?? hmToMin("05:00");
      maxTime = customEndMin ?? hmToMin("19:36");
    }

    const inWindow = (m) => m >= minTime && m <= maxTime;

    if (modality === "DIRECTOS") {
      // 1. DIRECTO UFPS: 05:12 a 18:52 cada freq min (defecto 4)
      if (enabledRoutesSet.has("DIRECTO UFPS")) {
        const fDir = getEffectiveFreq("DIRECTO UFPS", routeOverrides);
        for (let m = hmToMin("05:12"); m <= hmToMin("18:52"); m += fDir) {
          if (inWindow(m)) pool.push({ r: "DIRECTO UFPS", m });
        }
      }

      // 2. NUEVA ESPAÑA
      if (enabledRoutesSet.has("NUEVA ESPAÑA")) {
        const fNe = getEffectiveFreq("NUEVA ESPAÑA", routeOverrides);
        if (fNe !== DEFAULT_FREQS["NUEVA ESPAÑA"]) {
          for (let m = hmToMin("05:14"); m <= hmToMin("17:34"); m += fNe) {
            if (inWindow(m)) pool.push({ r: "NUEVA ESPAÑA", m });
          }
        } else {
          const neList = isSabTarde
            ? [
                "13:44", "14:04", "14:24", "14:44",
                "15:04", "15:14", "15:24", "15:34", "15:44", "15:54",
                "16:04", "16:14", "16:24", "16:34", "16:44", "16:54",
                "17:04", "17:14", "17:24", "17:34"
              ]
            : [
                "05:14", "05:24", "05:34", "05:44",
                "06:34",
                "07:04", "07:14", "07:24", "07:34", "07:44",
                "08:04", "08:24", "08:44", "09:04",
                "09:14", "09:24", "09:34", "09:44", "09:54",
                "10:14", "10:34", "10:54",
                "11:04", "11:14", "11:24", "11:34", "11:44",
                "13:04", "13:14", "13:24", "13:34", "13:44",
                "14:24", "14:44",
                "15:04", "15:14", "15:24", "15:34", "15:44",
                "16:24", "16:44",
                "17:04", "17:14", "17:24", "17:34"
              ];
          neList.forEach((h) => {
            const m = hmToMin(h);
            if (inWindow(m)) pool.push({ r: "NUEVA ESPAÑA", m });
          });
        }
      }

      // 3. CIRCUNVALAR UFPS
      if (enabledRoutesSet.has("CIRCUNVALAR UFPS")) {
        const fCirc = getEffectiveFreq("CIRCUNVALAR UFPS", routeOverrides);
        const blocks = [
          ["05:33", "05:53"], ["07:18", "07:38"], ["09:18", "09:38"],
          ["11:18", "11:38"], ["13:18", "13:38"], ["15:18", "15:38"], ["17:18", "17:38"]
        ];
        blocks.forEach(([bStart, bEnd]) => {
          for (let m = hmToMin(bStart); m <= hmToMin(bEnd); m += fCirc) {
            if (inWindow(m)) pool.push({ r: "CIRCUNVALAR UFPS", m });
          }
        });
      }

      // 4. ERMITA: 05:30 a 17:46 (o 18:18 en Sáb Tarde) cada freq min (defecto 16)
      if (enabledRoutesSet.has("ERMITA")) {
        const fErm = getEffectiveFreq("ERMITA", routeOverrides);
        const ermEnd = isSabTarde ? hmToMin("18:18") : hmToMin("17:46");
        for (let m = hmToMin("05:30"); m <= ermEnd; m += fErm) {
          if (inWindow(m)) pool.push({ r: "ERMITA", m });
        }
      }

      // 5. HATILLO: 05:20-11:35 y 12:50-17:00 cada freq min (defecto 25)
      if (enabledRoutesSet.has("HATILLO")) {
        const fHat = getEffectiveFreq("HATILLO", routeOverrides);
        for (let m = hmToMin("05:20"); m <= hmToMin("11:35"); m += fHat) {
          if (inWindow(m)) pool.push({ r: "HATILLO", m });
        }
        for (let m = hmToMin("12:50"); m <= hmToMin("17:00"); m += fHat) {
          if (inWindow(m)) pool.push({ r: "HATILLO", m });
        }
      }

      // 6. 450_LAGOS (solo si el usuario la activa manualmente)
      if (enabledRoutesSet.has("450_LAGOS")) {
        const fLag = getEffectiveFreq("450_LAGOS", routeOverrides);
        if (fLag !== DEFAULT_FREQS["450_LAGOS"]) {
          for (let m = hmToMin("06:30"); m <= hmToMin("14:30"); m += fLag) {
            if (inWindow(m)) pool.push({ r: "450_LAGOS", m });
          }
        } else {
          const lagosTimes = [
            "06:30", "07:00", "07:30", "08:00", "08:30",
            "09:00", "09:30", "10:00", "10:30", "11:30",
            "12:15", "13:30", "14:00", "14:30"
          ];
          lagosTimes.forEach((h) => {
            const m = hmToMin(h);
            if (inWindow(m)) pool.push({ r: "450_LAGOS", m });
          });
        }
      }
    } else {
      // MODALIDAD AGUAS CLARAS
      // 1. AGUAS CLARAS (05:22 - 16:58 cada freq min; defecto 12m saltando 09:22, 12:10, 16:34)
      if (enabledRoutesSet.has("AGUAS CLARAS")) {
        const fAC = getEffectiveFreq("AGUAS CLARAS", routeOverrides);
        const skipAC = fAC === 12 ? new Set([hmToMin("09:22"), hmToMin("12:10"), hmToMin("16:34")]) : new Set();
        for (let m = hmToMin("05:22"); m <= hmToMin("16:58"); m += fAC) {
          if (!skipAC.has(m) && inWindow(m)) {
            pool.push({ r: "AGUAS CLARAS", m });
          }
        }
      }

      // 2. LLANO matutino aislado (05:28 a 06:52 cada freq min; o día completo si AC está apagada)
      if (enabledRoutesSet.has("LLANO")) {
        const fLl = getEffectiveFreq("LLANO", routeOverrides);
        if (enabledRoutesSet.has("AGUAS CLARAS")) {
          for (let m = hmToMin("05:28"); m <= hmToMin("06:52"); m += fLl) {
            if (inWindow(m)) pool.push({ r: "LLANO", m });
          }
        } else {
          for (let m = hmToMin("05:28"); m <= hmToMin("18:40"); m += fLl) {
            if (inWindow(m)) pool.push({ r: "LLANO", m });
          }
        }
      }

      // 3. JUAN XXIII dinámico (defecto 6m pico / 8m valle, o cada freq min si se edita)
      if (enabledRoutesSet.has("JUAN XXIII")) {
        const fJ = getEffectiveFreq("JUAN XXIII", routeOverrides);
        let jm = hmToMin("05:12");
        const jEnd = hmToMin("18:56");
        while (jm <= jEnd) {
          if (inWindow(jm)) pool.push({ r: "JUAN XXIII", m: jm });
          if (fJ !== DEFAULT_FREQS["JUAN XXIII"]) {
            jm += fJ;
          } else {
            const hh = Math.floor(jm / 60);
            const mm = jm % 60;
            if ([5, 7, 9, 11, 13, 15, 17].includes(hh) && mm >= 12 && mm < 36) {
              jm += 6;
            } else {
              jm += 8;
            }
          }
        }
      }

      // 4. NUEVA ESPAÑA
      if (enabledRoutesSet.has("NUEVA ESPAÑA")) {
        const fNe = getEffectiveFreq("NUEVA ESPAÑA", routeOverrides);
        if (fNe !== DEFAULT_FREQS["NUEVA ESPAÑA"]) {
          for (let m = hmToMin("05:14"); m <= hmToMin("17:34"); m += fNe) {
            if (inWindow(m)) pool.push({ r: "NUEVA ESPAÑA", m });
          }
        } else {
          const neList = [
            "05:14", "05:24", "05:34", "05:44",
            "06:34",
            "07:04", "07:14", "07:24", "07:34", "07:44",
            "08:04", "08:24", "08:44", "09:04",
            "09:14", "09:24", "09:34", "09:44", "09:54",
            "10:14", "10:34", "10:54",
            "11:04", "11:14", "11:24", "11:34", "11:44",
            "13:04", "13:14", "13:24", "13:34", "13:44",
            "14:24", "14:44",
            "15:04", "15:14", "15:24", "15:34", "15:44",
            "16:24", "16:44",
            "17:04", "17:14", "17:24", "17:34"
          ];
          neList.forEach((h) => {
            const m = hmToMin(h);
            if (inWindow(m)) pool.push({ r: "NUEVA ESPAÑA", m });
          });
        }
      }

      // 5. HATILLO: 05:20-11:35 y 12:50-17:00 cada freq min (defecto 25)
      if (enabledRoutesSet.has("HATILLO")) {
        const fHat = getEffectiveFreq("HATILLO", routeOverrides);
        for (let m = hmToMin("05:20"); m <= hmToMin("11:35"); m += fHat) {
          if (inWindow(m)) pool.push({ r: "HATILLO", m });
        }
        for (let m = hmToMin("12:50"); m <= hmToMin("17:00"); m += fHat) {
          if (inWindow(m)) pool.push({ r: "HATILLO", m });
        }
      }
    }

    return pool;
  }

  // Motor dinámico para Directos (cualquier N de buses, combinación de rutas y tiempos personalizados)
  function solveDirectosDynamic(numBuses, shiftType, enabledRoutesSet, customStartMin, customEndMin, routeOverrides, minRestMinutes = 0) {
    const minRest = Math.max(0, Number(minRestMinutes) || 0);
    const pool = buildTripPool("DIRECTOS", shiftType, enabledRoutesSet, customStartMin, customEndMin, routeOverrides);
    const prioMap = {
      "NUEVA ESPAÑA": 1,
      "HATILLO": 2,
      "450_LAGOS": 3,
      "CIRCUNVALAR UFPS": 4,
      "DIRECTO UFPS": 5,
      "ERMITA": 6
    };
    pool.sort((a, b) => a.m - b.m || (prioMap[a.r] || 5) - (prioMap[b.r] || 5));

    const startAvail = shiftType === "SAB_TARDE" ? hmToMin("13:35") : 0;
    const prefix = shiftType === "SAB_TARDE" ? "T" : "D";
    const buses = Array.from({ length: numBuses }, (_, i) => ({
      id: `${prefix}${i + 1}`,
      end_m: startAvail,
      trips: [],
      ne_c: 0,
      ermita_c: 0,
      erm_rep: false,
      has_hat: false,
      has_lagos: false,
      circ_c: 0
    }));

    const unassigned = [];
    const maxCircPerBus = numBuses < 22 ? 2 : 1;
    const hatPoolCount = pool.filter((t) => t.r === "HATILLO").length;
    const maxHatPerBus = Math.max(1, Math.ceil(hatPoolCount / Math.max(1, numBuses)));
    const ermPoolCount = pool.filter((t) => t.r === "ERMITA").length;
    const maxErmPerBus = Math.max(2, Math.ceil(ermPoolCount / Math.max(1, numBuses)));
    const nePoolCount = pool.filter((t) => t.r === "NUEVA ESPAÑA").length;
    const maxNePerBus = Math.max(2, Math.ceil(nePoolCount / Math.max(1, numBuses)));

    for (const trip of pool) {
      const { r, m } = trip;
      const dur = getEffectiveDuration(r, routeOverrides);
      const eligible = [];

      for (const b of buses) {
        if (b.trips.length > 0 ? b.end_m + minRest > m : b.end_m > m) continue;
        if (r === "NUEVA ESPAÑA") {
          if (b.ne_c >= maxNePerBus) continue;
          if (b.has_lagos && b.circ_c >= 1) continue;
        } else if (r === "ERMITA") {
          if (b.ermita_c >= maxErmPerBus) continue;
        } else if (r === "HATILLO") {
          if ((b.hat_c || 0) >= maxHatPerBus || b.has_lagos) continue;
        } else if (r === "450_LAGOS") {
          if (b.has_hat || b.has_lagos) continue;
          if (b.ne_c >= 1 && b.circ_c >= 1) continue;
        } else if (r === "CIRCUNVALAR UFPS") {
          if (b.circ_c >= maxCircPerBus) continue;
          if (b.ne_c >= 1 && b.has_lagos) continue;
        }

        if (b.trips.length > 0) {
          const lastR = b.trips[b.trips.length - 1].r;
          if ((r === "HATILLO" && lastR === "NUEVA ESPAÑA") || (r === "NUEVA ESPAÑA" && lastR === "HATILLO")) continue;
          if ((r === "CIRCUNVALAR UFPS" && lastR === "NUEVA ESPAÑA") || (r === "NUEVA ESPAÑA" && lastR === "CIRCUNVALAR UFPS")) continue;
          if ((r === "450_LAGOS" && lastR === "NUEVA ESPAÑA") || (r === "NUEVA ESPAÑA" && lastR === "450_LAGOS")) continue;
          if ((r === "450_LAGOS" && lastR === "CIRCUNVALAR UFPS") || (r === "CIRCUNVALAR UFPS" && lastR === "450_LAGOS")) continue;
          if (r === "ERMITA" && lastR === "ERMITA") continue;
          if (r === "NUEVA ESPAÑA" && lastR === "NUEVA ESPAÑA") continue;
        }
        eligible.append ? eligible.append(b) : eligible.push(b);
      }

      if (eligible.length === 0) {
        unassigned.push({ r, h: minToHm(m), m });
        continue;
      }

      eligible.sort((a, b) => {
        const p1A = r === "NUEVA ESPAÑA" ? (a.ne_c === 0 ? 0 : 1) : r === "ERMITA" ? (a.ermita_c === 0 ? 0 : a.erm_rep ? 1 : 2) : 0;
        const p1B = r === "NUEVA ESPAÑA" ? (b.ne_c === 0 ? 0 : 1) : r === "ERMITA" ? (b.ermita_c === 0 ? 0 : b.erm_rep ? 1 : 2) : 0;
        if (p1A !== p1B) return p1A - p1B;
        if (a.trips.length !== b.trips.length) return a.trips.length - b.trips.length;
        return a.end_m - b.end_m;
      });

      const best = eligible[0];
      best.trips.push({ r, m });
      best.end_m = m + dur;
      if (r === "NUEVA ESPAÑA") best.ne_c += 1;
      else if (r === "ERMITA") {
        best.ermita_c += 1;
        if (m === hmToMin("05:30") || m === hmToMin("05:46")) best.erm_rep = true;
      } else if (r === "HATILLO") {
        best.has_hat = true;
        best.hat_c = (best.hat_c || 0) + 1;
      } else if (r === "450_LAGOS") best.has_lagos = true;
      else if (r === "CIRCUNVALAR UFPS") best.circ_c += 1;
    }

    // Intercambio de colas (post-optimización) para asegurar máxima equidad de NUEVA ESPAÑA en jornada completa
    if (shiftType === "LV" && enabledRoutesSet.has("NUEVA ESPAÑA")) {
      const isValidSeq = (trips) => {
        const neC = trips.filter((t) => t.r === "NUEVA ESPAÑA").length;
        if (neC < 1 || neC > 2) return false;
        const ermC = trips.filter((t) => t.r === "ERMITA").length;
        if (ermC > 2) return false;
        const hatC = trips.filter((t) => t.r === "HATILLO").length;
        if (hatC > 1) return false;
        const lagC = trips.filter((t) => t.r === "450_LAGOS").length;
        if (lagC > 1 || (hatC > 0 && lagC > 0)) return false;
        for (let k = 0; k < trips.length - 1; k++) {
          const r1 = trips[k].r, m1 = trips[k].m;
          const r2 = trips[k + 1].r, m2 = trips[k + 1].m;
          if (m1 + getEffectiveDuration(r1, routeOverrides) + minRest > m2) return false;
          if ((r1 === "HATILLO" && r2 === "NUEVA ESPAÑA") || (r2 === "HATILLO" && r1 === "NUEVA ESPAÑA")) return false;
          if ((r1 === "CIRCUNVALAR UFPS" && r2 === "NUEVA ESPAÑA") || (r2 === "CIRCUNVALAR UFPS" && r1 === "NUEVA ESPAÑA")) return false;
          if ((r1 === "450_LAGOS" && r2 === "NUEVA ESPAÑA") || (r2 === "450_LAGOS" && r1 === "NUEVA ESPAÑA")) return false;
          if ((r1 === "450_LAGOS" && r2 === "CIRCUNVALAR UFPS") || (r2 === "450_LAGOS" && r1 === "CIRCUNVALAR UFPS")) return false;
          if (r1 === "ERMITA" && r2 === "ERMITA") return false;
          if (r1 === "NUEVA ESPAÑA" && r2 === "NUEVA ESPAÑA") return false;
        }
        return true;
      };

      for (const b0 of buses) {
        if (b0.ne_c === 0) {
          let fixed = false;
          for (const b1 of buses) {
            if (b1.id === b0.id || b1.ne_c < 2) continue;
            for (let i0 = 1; i0 < b0.trips.length && !fixed; i0++) {
              for (let i1 = 1; i1 < b1.trips.length && !fixed; i1++) {
                const nt0 = [...b0.trips.slice(0, i0), ...b1.trips.slice(i1)];
                const nt1 = [...b1.trips.slice(0, i1), ...b0.trips.slice(i0)];
                if (isValidSeq(nt0) && isValidSeq(nt1) && Math.abs(nt0.length - nt1.length) <= 2) {
                  b0.trips = nt0;
                  b1.trips = nt1;
                  b0.ne_c = nt0.filter((t) => t.r === "NUEVA ESPAÑA").length;
                  b1.ne_c = nt1.filter((t) => t.r === "NUEVA ESPAÑA").length;
                  fixed = true;
                }
              }
            }
            if (fixed) break;
          }
        }
      }
    }

    buses.sort((a, b) => {
      const mA = a.trips.length ? a.trips[0].m : 9999;
      const mB = b.trips.length ? b.trips[0].m : 9999;
      return mA - mB;
    });

    const cards = {};
    buses.forEach((b, idx) => {
      const cardId = `${prefix}${idx + 1}`;
      cards[cardId] = b.trips.map((t) => [t.r, minToHm(t.m)]);
    });

    return { cards, unassigned, totalPool: pool.length, source: "DYNAMIC_OPTIMIZER" };
  }

  // Motor dinámico para Aguas Claras (incluye Regla del Dúo AC -> Llano)
  function solveAguasClarasDynamic(numBuses, shiftType, enabledRoutesSet, customStartMin, customEndMin, routeOverrides, minRestMinutes = 0) {
    const minRest = Math.max(0, Number(minRestMinutes) || 0);
    const pool = buildTripPool("AGUAS_CLARAS", shiftType, enabledRoutesSet, customStartMin, customEndMin, routeOverrides);
    pool.sort((a, b) => a.m - b.m || (a.r === "AGUAS CLARAS" ? -1 : 1));

    const hookLlano = enabledRoutesSet.has("AGUAS CLARAS") && enabledRoutesSet.has("LLANO");
    const effAcDur = getEffectiveDuration("AGUAS CLARAS", routeOverrides);
    const effLlanoDur = getEffectiveDuration("LLANO", routeOverrides);
    const effJuanDur = getEffectiveDuration("JUAN XXIII", routeOverrides);
    const hookOffset = effAcDur === 107 ? 102 : Math.max(30, effAcDur - 5);
    const hatPoolCount = pool.filter((t) => t.r === "HATILLO").length;
    const maxHatPerBus = Math.max(1, Math.ceil(hatPoolCount / Math.max(1, numBuses)));
    const nePoolCount = pool.filter((t) => t.r === "NUEVA ESPAÑA").length;
    const maxNePerBus = Math.max(2, Math.ceil(nePoolCount / Math.max(1, numBuses)));
    const startAvail = shiftType === "SAB_TARDE" ? hmToMin("13:35") : 0;
    const prefix = shiftType === "SAB_TARDE" ? "T" : "D";

    const buses = Array.from({ length: numBuses }, (_, i) => ({
      id: `${prefix}${i + 1}`,
      end_m: startAvail,
      trips: [],
      ne_c: 0,
      hat_c: 0,
      has_ac: false,
      has_early_llano: false,
      has_afternoon_ac: false
    }));

    const unassigned = [];

    for (const trip of pool) {
      const { r, m } = trip;
      const dur = getEffectiveDuration(r, routeOverrides);
      const eligible = [];

      for (const b of buses) {
        if (b.trips.length > 0 ? b.end_m + minRest > m : b.end_m > m) continue;
        if (r === "NUEVA ESPAÑA" && b.ne_c >= maxNePerBus) continue;
        if (r === "HATILLO" && b.hat_c >= maxHatPerBus) continue;

        if (b.trips.length > 0) {
          const lastTrip = b.trips[b.trips.length - 1];
          const lastR = lastTrip.r;
          if ((r === "HATILLO" && lastR === "NUEVA ESPAÑA") || (r === "NUEVA ESPAÑA" && lastR === "HATILLO")) continue;
          // Regla Anti-Consecutivo Matutina: de LLANO aislado (05:28-06:52) jamás sale inmediatamente AGUAS CLARAS
          if (r === "AGUAS CLARAS" && lastR === "LLANO" && lastTrip.m <= hmToMin("06:52")) continue;
        }

        eligible.push(b);
      }

      if (eligible.length === 0) {
        unassigned.push({ r, h: minToHm(m), m });
        continue;
      }

      eligible.sort((a, b) => {
        // En Sábado Mañana o jornada normal, priorizar fuertemente que todos los vehículos hagan al menos 1 Aguas Claras
        const acNeedA = r === "AGUAS CLARAS" && !a.has_ac ? 0 : 1;
        const acNeedB = r === "AGUAS CLARAS" && !b.has_ac ? 0 : 1;
        if (acNeedA !== acNeedB) return acNeedA - acNeedB;

        const earlyA = m >= 720 && r === "AGUAS CLARAS" && a.has_early_llano && !a.has_afternoon_ac ? 0 : 1;
        const earlyB = m >= 720 && r === "AGUAS CLARAS" && b.has_early_llano && !b.has_afternoon_ac ? 0 : 1;
        if (earlyA !== earlyB) return earlyA - earlyB;

        const targetGap = Math.max(20, minRest);
        const gapA = a.trips.length ? Math.abs((m - a.end_m) - targetGap) : targetGap;
        const gapB = b.trips.length ? Math.abs((m - b.end_m) - targetGap) : targetGap;
        if (shiftType === "SAB_TARDE") {
          if (a.trips.length !== b.trips.length) return a.trips.length - b.trips.length;
        }
        if (Math.abs(gapA - gapB) > 15) return gapA - gapB;
        return a.trips.length - b.trips.length || a.end_m - b.end_m;
      });

      const best = eligible[0];
      best.trips.push({ r, m });
      if (r === "AGUAS CLARAS" && hookLlano) {
        best.trips.push({ r: "LLANO", m: m + hookOffset, hookedFromAC: true });
        best.end_m = m + hookOffset + effLlanoDur;
      } else {
        best.end_m = m + dur;
      }

      if (r === "NUEVA ESPAÑA") best.ne_c += 1;
      else if (r === "HATILLO") best.hat_c += 1;
      else if (r === "AGUAS CLARAS") {
        best.has_ac = true;
        if (m >= 720) best.has_afternoon_ac = true;
      } else if (r === "LLANO" && m <= hmToMin("06:52")) {
        best.has_early_llano = true;
      }
    }

    // Extensión vespertina equitativa en jornada completa L-V si Juan XXIII está activa
    if (shiftType === "LV" && enabledRoutesSet.has("JUAN XXIII") && numBuses >= 30) {
      let lateSlot = 17 * 60 + 12;
      for (const b of buses) {
        if (b.trips.length > 0 && b.end_m < 1080) {
          const newStart = Math.max(b.end_m + Math.max(15, minRest), lateSlot);
          if (newStart <= hmToMin("19:36")) {
            b.trips.push({ r: "JUAN XXIII", m: newStart });
            b.end_m = newStart + effJuanDur;
            lateSlot = newStart + 6;
          }
        }
      }
    }

    buses.sort((a, b) => {
      const mA = a.trips.length ? a.trips[0].m : 9999;
      const mB = b.trips.length ? b.trips[0].m : 9999;
      return mA - mB;
    });

    const cards = {};
    buses.forEach((b, idx) => {
      const cardId = `${prefix}${idx + 1}`;
      cards[cardId] = b.trips.map((t) => [t.r, minToHm(t.m)]);
    });

    return {
      cards,
      unassigned,
      totalPool: pool.length + (hookLlano ? pool.filter((x) => x.r === "AGUAS CLARAS").length : 0),
      source: "DYNAMIC_OPTIMIZER"
    };
  }

  // Verifica si la configuración coincide exactamente con las tarjetas maestras de 44 carros
  function isStandardRoutesSelection(modality, enabledRoutesSet) {
    const configs = window.ALFA_ROUTES_CONFIG[modality] || [];
    return configs.every((rc) => rc.defaultActive === enabledRoutesSet.has(rc.id));
  }

  // Punto de entrada principal del Agente para generar el plan del día
  function buildDailyPlan(options) {
    const {
      modality = "DIRECTOS", // "DIRECTOS" | "AGUAS_CLARAS"
      shiftType = "LV", // "LV" | "SAB_MANANA" | "SAB_TARDE" | "PERSONALIZADO"
      activeVehicles = [], // Lista ordenada de vehículos seleccionados para hoy (D1..DN)
      enabledRoutes = [], // Array de IDs de rutas activas
      forceDynamic = false,
      customStart = "05:12",
      customEnd = "19:36",
      routeOverrides = {},
      minRestMinutes = 0
    } = options;

    activeRouteOverrides = routeOverrides || {};
    const effMinRest = Math.max(0, Number(minRestMinutes) || 0);

    const numBuses = activeVehicles.length;
    const enabledSet = new Set(enabledRoutes);
    const standardRoutes = isStandardRoutesSelection(modality, enabledSet);
    const customParams = hasCustomRouteParams(modality, enabledSet, routeOverrides) || effMinRest > 0;

    let rawResult = null;

    if (!forceDynamic && !customParams && numBuses === 44 && standardRoutes) {
      if (modality === "DIRECTOS" && shiftType === "LV") {
        rawResult = {
          cards: JSON.parse(JSON.stringify(window.MASTER_DIRECTOS_LV_44)),
          unassigned: [],
          totalPool: 346,
          source: "MASTER_OFICIAL_44"
        };
      } else if (modality === "DIRECTOS" && shiftType === "SAB_MANANA") {
        const cut = hmToMin("13:34");
        const sabCards = {};
        let count = 0;
        Object.keys(window.MASTER_DIRECTOS_LV_44).forEach((k) => {
          sabCards[k] = window.MASTER_DIRECTOS_LV_44[k].filter((t) => hmToMin(t[1]) <= cut);
          count += sabCards[k].length;
        });
        rawResult = {
          cards: sabCards,
          unassigned: [],
          totalPool: count,
          source: "MASTER_OFICIAL_SAB_44"
        };
      } else if (modality === "AGUAS_CLARAS" && shiftType === "LV") {
        rawResult = {
          cards: JSON.parse(JSON.stringify(window.MASTER_AGUAS_CLARAS_LV_44)),
          unassigned: [],
          totalPool: 319,
          source: "MASTER_OFICIAL_44"
        };
      } else if (modality === "AGUAS_CLARAS" && shiftType === "SAB_MANANA") {
        let count = 0;
        Object.values(window.MASTER_AGUAS_CLARAS_SAB_44).forEach((arr) => (count += arr.length));
        rawResult = {
          cards: JSON.parse(JSON.stringify(window.MASTER_AGUAS_CLARAS_SAB_44)),
          unassigned: [],
          totalPool: count,
          source: "MASTER_OFICIAL_SAB_44"
        };
      }
    }

    if (!rawResult) {
      const cStart = hmToMin(customStart);
      const cEnd = hmToMin(customEnd);
      if (modality === "DIRECTOS") {
        rawResult = solveDirectosDynamic(numBuses, shiftType, enabledSet, cStart, cEnd, routeOverrides, effMinRest);
      } else {
        rawResult = solveAguasClarasDynamic(numBuses, shiftType, enabledSet, cStart, cEnd, routeOverrides, effMinRest);
      }
      if (customParams) {
        rawResult.source = "DYNAMIC_CUSTOM_PARAMS";
      }
    }

    // Vincular cada Tarjeta (D1..DN o T1..TN) con el vehículo físico real de la flota y construir la línea de tiempo de despachos
    const cardKeys = Object.keys(rawResult.cards).sort(
      (a, b) => parseInt(a.replace(/\D/g, ""), 10) - parseInt(b.replace(/\D/g, ""), 10)
    );

    const effAcDur = getEffectiveDuration("AGUAS CLARAS", routeOverrides);
    const acHookOffset = Math.max(30, effAcDur - 5);

    const assignedCards = [];
    const allDispatches = [];

    cardKeys.forEach((cardId, idx) => {
      const vehicle = activeVehicles[idx] || {
        interno: `B${idx + 1}`,
        placa: "SIN-PLACA",
        conductor: "CONDUCTOR POR ASIGNAR",
        capacidad: 14
      };
      const rawTrips = rawResult.cards[cardId] || [];
      const enrichedTrips = rawTrips.map(([routeName, startHm], tIdx) => {
        const meta = getRouteMeta(modality, routeName, routeOverrides);
        const startMin = hmToMin(startHm);
        // En Aguas Claras, el tramo Aguas Claras engancha Llano a +102m (o effAcDur - 5m si se ajustó duración)
        const nextPair = rawTrips[tIdx + 1];
        const isHookedAC =
          routeName === "AGUAS CLARAS" &&
          nextPair &&
          nextPair[0] === "LLANO" &&
          hmToMin(nextPair[1]) === startMin + acHookOffset;
        const effectiveDur = isHookedAC ? acHookOffset : meta.duration;
        const endMin = startMin + effectiveDur;
        const endHm = minToHm(endMin);
        const nextStartMin = nextPair ? hmToMin(nextPair[1]) : null;
        const restMin = nextStartMin !== null ? Math.max(0, nextStartMin - endMin) : null;

        const checkpoints = (meta.checkpoints || []).map((cp) => ({
          label: cp.label,
          hm: minToHm(startMin + cp.offset),
          ampm: formatAmPm(minToHm(startMin + cp.offset))
        }));

        const dispatchUid = `${cardId}_V${tIdx + 1}_${startHm.replace(":", "")}`;
        const tripObj = {
          uid: dispatchUid,
          cardId,
          tripNumber: tIdx + 1,
          totalCardTrips: rawTrips.length,
          interno: vehicle.interno,
          placa: vehicle.placa,
          conductor: vehicle.conductor,
          capacidad: vehicle.capacidad || 14,
          route: routeName,
          routeCode: meta.code,
          color: meta.color,
          startHm,
          startAmPm: formatAmPm(startHm),
          startMin,
          duration: effectiveDur,
          endHm,
          endAmPm: formatAmPm(endHm),
          endMin,
          nextRoute: nextPair ? nextPair[0] : null,
          nextHm: nextPair ? nextPair[1] : null,
          nextAmPm: nextPair ? formatAmPm(nextPair[1]) : null,
          restMin,
          isHookedAC,
          checkpoints
        };
        allDispatches.push(tripObj);
        return tripObj;
      });

      assignedCards.push({
        cardId,
        vehicle,
        trips: enrichedTrips
      });
    });

    // Ordenar la cola maestra cronológica de despachos
    allDispatches.sort((a, b) => a.startMin - b.startMin || a.interno.localeCompare(b.interno));
    allDispatches.forEach((d, i) => {
      d.globalSeq = i + 1;
    });

    const audit = auditSchedule(modality, assignedCards, rawResult.unassigned, rawResult.source);

    return {
      modality,
      shiftType,
      numBuses,
      enabledRoutes: Array.from(enabledSet),
      cards: assignedCards,
      dispatches: allDispatches,
      unassigned: rawResult.unassigned,
      audit
    };
  }

  // Auditor automático de cumplimiento de las reglas operativas
  function auditSchedule(modality, assignedCards, unassigned, source) {
    let overlaps = 0;
    let consecViolations = 0;
    let busesWithNE = 0;
    let busesWithErmita = 0;
    let busesWithAC = 0;
    let duoIntactCount = 0;
    let totalAC = 0;
    const allRests = [];
    const routeCounts = {};

    assignedCards.forEach((card) => {
      const trips = card.trips;
      let hasNE = false;
      let hasErm = false;
      let hasAC = false;

      for (let i = 0; i < trips.length; i++) {
        const t = trips[i];
        routeCounts[t.route] = (routeCounts[t.route] || 0) + 1;
        if (t.route === "NUEVA ESPAÑA") hasNE = true;
        if (t.route === "ERMITA") hasErm = true;
        if (t.route === "AGUAS CLARAS") {
          hasAC = true;
          totalAC++;
          if (i + 1 < trips.length && trips[i + 1].route === "LLANO" && t.isHookedAC) {
            duoIntactCount++;
          }
        }

        if (i + 1 < trips.length) {
          const next = trips[i + 1];
          if (t.endMin > next.startMin) overlaps++;
          if (t.restMin !== null && !t.isHookedAC) allRests.push(t.restMin);

          const r1 = t.route, r2 = next.route;
          if (modality === "DIRECTOS") {
            if ((r1 === "HATILLO" && r2 === "NUEVA ESPAÑA") || (r2 === "HATILLO" && r1 === "NUEVA ESPAÑA")) consecViolations++;
            if ((r1 === "CIRCUNVALAR UFPS" && r2 === "NUEVA ESPAÑA") || (r2 === "CIRCUNVALAR UFPS" && r1 === "NUEVA ESPAÑA")) consecViolations++;
            if (r1 === "ERMITA" && r2 === "ERMITA") consecViolations++;
          } else {
            if (r1 === "LLANO" && t.startMin <= hmToMin("06:52") && r2 === "AGUAS CLARAS") consecViolations++;
            if (((r1 === "HATILLO" && r2 === "NUEVA ESPAÑA") || (r2 === "HATILLO" && r1 === "NUEVA ESPAÑA")) && (t.restMin ?? 0) < 60) consecViolations++;
          }
        }
      }

      if (hasNE) busesWithNE++;
      if (hasErm) busesWithErmita++;
      if (hasAC) busesWithAC++;
    });

    const tripLengths = assignedCards.map((c) => c.trips.length);
    const minTrips = tripLengths.length ? Math.min(...tripLengths) : 0;
    const maxTrips = tripLengths.length ? Math.max(...tripLengths) : 0;
    const avgRest = allRests.length ? Math.round(allRests.reduce((a, b) => a + b, 0) / allRests.length) : 0;
    const minRestObserved = allRests.length ? Math.min(...allRests) : 0;
    const totalAssigned = assignedCards.reduce((acc, c) => acc + c.trips.length, 0);

    return {
      source,
      totalBuses: assignedCards.length,
      totalAssigned,
      unassignedCount: unassigned.length,
      overlaps,
      consecViolations,
      busesWithNE,
      busesWithErmita,
      busesWithAC,
      totalAC,
      duoIntactCount,
      minTrips,
      maxTrips,
      avgRest,
      minRestObserved,
      routeCounts,
      isClean: overlaps === 0 && consecViolations === 0
    };
  }

  window.AlfaSchedulerEngine = {
    DURATIONS,
    DEFAULT_FREQS,
    hmToMin,
    minToHm,
    formatAmPm,
    getEffectiveDuration,
    getEffectiveFreq,
    hasCustomRouteParams,
    getRouteMeta,
    buildDailyPlan
  };
})();
