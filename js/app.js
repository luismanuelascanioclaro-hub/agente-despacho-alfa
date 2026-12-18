// Controlador Principal del Agente Automático de Despacho e Impresión de Tirillas - Alfa S.A.

(function () {
  const STORAGE_FLEET_KEY = "alfa_micro_fleet_v1";
  const STORAGE_SEQ_KEY = "alfa_micro_ticket_seq_v1";
  const STORAGE_LOG_PREFIX = "alfa_micro_dispatch_log_v1_";
  const STORAGE_INCIDENTS_PREFIX = "alfa_micro_incidents_v1_";
  const STORAGE_EDITS_PREFIX = "alfa_micro_live_edits_v1_";
  const STORAGE_ROUTE_PARAMS_KEY = "alfa_micro_route_params_v1";
  const STORAGE_MIN_REST_KEY = "alfa_micro_min_rest_v1";
  const STORAGE_AUTO_BACKUP_KEY = "alfa_micro_auto_backup_v1";

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  const state = {
    activeTab: "config", // "config" | "agent" | "printer" | "cards" | "fleet"
    dateStr: todayISO(),
    modality: "DIRECTOS", // "DIRECTOS" | "AGUAS_CLARAS"
    shiftType: "LV", // "LV" | "SAB_MANANA" | "SAB_TARDE" | "PERSONALIZADO"
    customStart: "05:12",
    customEnd: "19:36",
    fleet: [],
    enabledRoutesByMod: {
      DIRECTOS: ["DIRECTO UFPS", "ERMITA", "NUEVA ESPAÑA", "HATILLO", "CIRCUNVALAR UFPS"],
      AGUAS_CLARAS: ["JUAN XXIII", "AGUAS CLARAS", "LLANO", "NUEVA ESPAÑA", "HATILLO"]
    },
    routeOverrides: {}, // { [routeId]: { duration?: number, freq?: number } }
    minRestMinutes: 0, // Tiempo mínimo de espera entre viajes (0 = Auto / Oficial)
    plan: null,
    // Estado del Agente Automático
    agentRunning: false,
    autoPrint: true,
    voiceEnabled: true,
    leadMinutes: 2, // Despachar e imprimir 2 min antes de la hora de salida
    ticketSeq: 1,
    clockMode: "REAL", // "REAL" | "SIM"
    simSecondsOfDay: 5 * 3600 + 10 * 60, // 05:10:00 AM para pruebas rápidas
    simSpeed: 30, // 30x (2 seg reales = 1 min simulado)
    dispatchedMap: {}, // uid -> { ticketNo, dispatchedHm, mode }
    ctlFilter: "STARTED", // "STARTED" | "ISSUES" | "ALL"
    ctlFocusScan: false,
    ctlStopCam: null,
    incidents: [], // Novedades activas de carros varados / relevos del día
    liveEdits: { cancelled: {}, modified: {}, added: [] },
    tripsFilterRoute: "ALL",
    tripsFilterBlock: "ALL", // "ALL" | "MANANA" | "MEDIODIA" | "TARDE"
    tripsFilterStatus: "AVAILABLE", // "AVAILABLE" | "ALL" | "CANCELLED" | "EDITED"
    tripsSearch: "",
    addTripRoute: "",
    addTripHm: "",
    addTripInterno: "AUTO",
    addTripHookLlano: true,
    incFormInterno: "",
    incFormHm: "",
    incFormReason: "Falla mecánica en vía",
    incFormReliefInterno: "",
    swapSourceInterno: "",
    swapTripUid: "",
    lastCalledAlert: null, // { uid, interno, placa, cardId, route, color, startHm, conductor, triggeredAtMs }
    waSelectedCardId: "D1",
    waSelectedSet: {}, // cardId -> true para envío selectivo 1x1
    waBatchDelaySec: 4,
    waBridgeSendingCardId: null,
    waBridge: {
      online: false,
      status: "OFFLINE",
      ready: false,
      user: null,
      qrDataUrl: null,
      batch: { running: false, total: 0, processed: 0, sent: 0, failed: 0, currentLabel: "", results: [] }
    },
    gpsPositions: {},
    gpsError: "",
    gpsFilter: "ALL", // "ALL" | "EN_RUTA" | "TERMINAL" | "SIN_SENAL"
    gpsSearch: "",
    gpsSelectedInterno: "",
    gpsLastSync: "",
    fleetFilter: "ALL", // "ALL" | "EXPIRED" | "SOON" | "INACTIVE"
    lastAutoBackupAt: "",
    previewHtml: "",
    previewMode: "TRIP", // "TRIP" | "CARD"
    selectedCardId: "D1",
    selectedTripUid: ""
  };

  function loadInitialState() {
    try {
      const savedFleet = localStorage.getItem(STORAGE_FLEET_KEY);
      if (savedFleet) {
        const parsed = JSON.parse(savedFleet);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.fleet = parsed;
        }
      }
    } catch (e) {}

    if (!state.fleet.length) {
      state.fleet = JSON.parse(JSON.stringify(window.ALFA_FLEET_DEFAULT || []));
    } else {
      // Auto-enriquecer flota guardada en localStorage con datos oficiales recién importados (SOAT/Tecno/Propietario)
      const defByInt = {};
      (window.ALFA_FLEET_DEFAULT || []).forEach((d) => {
        defByInt[String(d.interno)] = d;
      });
      let enriched = false;
      state.fleet.forEach((v) => {
        const d = defByInt[String(v.interno)];
        if (!d) return;
        ["soatExp", "tecnoExp", "propietario", "cedula", "marca", "modelo", "motor", "chasis", "tarjetaPropiedad"].forEach(
          (k) => {
            if (!v[k] && d[k]) {
              v[k] = d[k];
              enriched = true;
            }
          }
        );
      });
      if (enriched) {
        try {
          localStorage.setItem(STORAGE_FLEET_KEY, JSON.stringify(state.fleet));
        } catch (e) {}
      }
    }

    try {
      const savedSeq = parseInt(localStorage.getItem(STORAGE_SEQ_KEY), 10);
      if (!isNaN(savedSeq) && savedSeq >= 1) state.ticketSeq = savedSeq;
    } catch (e) {}

    try {
      const savedParams = localStorage.getItem(STORAGE_ROUTE_PARAMS_KEY);
      if (savedParams) {
        const parsed = JSON.parse(savedParams);
        if (parsed && typeof parsed === "object") state.routeOverrides = parsed;
      }
    } catch (e) {}

    try {
      const savedRest = parseInt(localStorage.getItem(STORAGE_MIN_REST_KEY), 10);
      if (!isNaN(savedRest) && savedRest >= 0 && savedRest <= 60) state.minRestMinutes = savedRest;
    } catch (e) {}

    try {
      const abRaw = localStorage.getItem(STORAGE_AUTO_BACKUP_KEY);
      if (abRaw) {
        const ab = JSON.parse(abRaw);
        if (ab && ab.savedAt) state.lastAutoBackupAt = ab.savedAt;
      }
    } catch (e) {}

    loadDispatchLogForCurrentConfig();
  }

  function getDocStatus(expIso) {
    if (!expIso) return { state: "NONE", days: null, label: "Sin fecha" };
    const baseIso = state.dateStr || todayISO();
    const tExp = Date.parse(expIso + "T00:00:00");
    const tNow = Date.parse(baseIso + "T00:00:00");
    if (isNaN(tExp) || isNaN(tNow)) return { state: "NONE", days: null, label: "Sin fecha" };
    const days = Math.round((tExp - tNow) / 86400000);
    if (days < 0) return { state: "EXPIRED", days, label: `Vencido (${Math.abs(days)}d)` };
    if (days <= 15) return { state: "SOON", days, label: days === 0 ? "Vence HOY" : `En ${days}d` };
    return { state: "OK", days, label: `OK (${days}d)` };
  }

  function getVehicleDocSummary(v) {
    const soat = getDocStatus(v.soatExp);
    const tecno = getDocStatus(v.tecnoExp);
    const mant = getDocStatus(v.mantExp);
    const hasExpiredLegal = soat.state === "EXPIRED" || tecno.state === "EXPIRED";
    const hasExpiredAny = hasExpiredLegal || mant.state === "EXPIRED";
    const hasSoonAny = soat.state === "SOON" || tecno.state === "SOON" || mant.state === "SOON";
    return { soat, tecno, mant, hasExpiredLegal, hasExpiredAny, hasSoonAny };
  }

  function buildFullBackupPayload() {
    return {
      app: "AGENTE_DESPACHO_ALFA",
      version: 2,
      savedAt: new Date().toLocaleString("es-CO"),
      dateStr: state.dateStr,
      fleet: state.fleet,
      routeOverrides: state.routeOverrides,
      minRestMinutes: state.minRestMinutes,
      ticketSeq: state.ticketSeq,
      gpsConfig: window.AlfaGpsTracker ? window.AlfaGpsTracker.getCfg() : null
    };
  }

  function saveAutoBackup() {
    try {
      const payload = buildFullBackupPayload();
      localStorage.setItem(STORAGE_AUTO_BACKUP_KEY, JSON.stringify(payload));
      state.lastAutoBackupAt = payload.savedAt;
    } catch (e) {}
  }

  function applyBackupPayload(data) {
    if (!data || !Array.isArray(data.fleet) || !data.fleet.length) return false;
    state.fleet = data.fleet;
    if (data.routeOverrides && typeof data.routeOverrides === "object") {
      state.routeOverrides = data.routeOverrides;
      saveRouteParams();
    }
    if (typeof data.minRestMinutes === "number") {
      state.minRestMinutes = Math.max(0, Math.min(60, data.minRestMinutes));
      saveMinRest();
    }
    if (typeof data.ticketSeq === "number" && data.ticketSeq >= 1) {
      state.ticketSeq = data.ticketSeq;
      saveTicketSeq();
    }
    if (data.gpsConfig && window.AlfaGpsTracker) {
      window.AlfaGpsTracker.saveCfg(data.gpsConfig);
    }
    try {
      localStorage.setItem(STORAGE_FLEET_KEY, JSON.stringify(state.fleet));
    } catch (e) {}
    regeneratePlan();
    return true;
  }

  function saveRouteParams() {
    try {
      localStorage.setItem(STORAGE_ROUTE_PARAMS_KEY, JSON.stringify(state.routeOverrides));
    } catch (e) {}
    saveAutoBackup();
  }

  function saveMinRest() {
    try {
      localStorage.setItem(STORAGE_MIN_REST_KEY, String(state.minRestMinutes));
    } catch (e) {}
    saveAutoBackup();
  }

  function saveFleet() {
    try {
      localStorage.setItem(STORAGE_FLEET_KEY, JSON.stringify(state.fleet));
    } catch (e) {}
    saveAutoBackup();
  }

  function saveTicketSeq() {
    try {
      localStorage.setItem(STORAGE_SEQ_KEY, String(state.ticketSeq));
    } catch (e) {}
  }

  function getLogKey() {
    return `${STORAGE_LOG_PREFIX}${state.dateStr}_${state.modality}_${state.shiftType}`;
  }

  function loadDispatchLogForCurrentConfig() {
    try {
      const raw = localStorage.getItem(getLogKey());
      state.dispatchedMap = raw ? JSON.parse(raw) : {};
    } catch (e) {
      state.dispatchedMap = {};
    }
    loadIncidentsForCurrentConfig();
    loadLiveEditsForCurrentConfig();
  }

  function getLiveEditsKey() {
    return `${STORAGE_EDITS_PREFIX}${state.dateStr}_${state.modality}_${state.shiftType}`;
  }

  function loadLiveEditsForCurrentConfig() {
    try {
      const raw = localStorage.getItem(getLiveEditsKey());
      state.liveEdits = raw ? JSON.parse(raw) : { cancelled: {}, modified: {}, added: [] };
      if (!state.liveEdits.cancelled) state.liveEdits.cancelled = {};
      if (!state.liveEdits.modified) state.liveEdits.modified = {};
      if (!state.liveEdits.added) state.liveEdits.added = [];
    } catch (e) {
      state.liveEdits = { cancelled: {}, modified: {}, added: [] };
    }
  }

  function saveLiveEdits() {
    try {
      localStorage.setItem(getLiveEditsKey(), JSON.stringify(state.liveEdits));
    } catch (e) {}
  }

  function getIncidentsKey() {
    return `${STORAGE_INCIDENTS_PREFIX}${state.dateStr}_${state.modality}_${state.shiftType}`;
  }

  function loadIncidentsForCurrentConfig() {
    try {
      const raw = localStorage.getItem(getIncidentsKey());
      state.incidents = raw ? JSON.parse(raw) : [];
    } catch (e) {
      state.incidents = [];
    }
  }

  function saveIncidents() {
    try {
      localStorage.setItem(getIncidentsKey(), JSON.stringify(state.incidents));
    } catch (e) {}
  }

  function saveDispatchLog() {
    try {
      localStorage.setItem(getLogKey(), JSON.stringify(state.dispatchedMap));
    } catch (e) {}
  }

  function getModalityLabel() {
    return state.modality === "DIRECTOS" ? "DIRECTOS" : "AGUAS CLARAS";
  }

  function getShiftLabel() {
    if (state.shiftType === "LV") return "Lunes a Viernes (Jornada Completa)";
    if (state.shiftType === "SAB_MANANA") return "Sábado Mañana (05:00 - 13:34)";
    if (state.shiftType === "SAB_TARDE") return "Sábado Tarde (13:35 - Cierre)";
    return `Personalizado (${state.customStart} - ${state.customEnd})`;
  }

  function getCurrentSecondsOfDay() {
    if (state.clockMode === "SIM") return state.simSecondsOfDay;
    const now = new Date();
    return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  }

  function formatSecondsToHMS(sec) {
    const s = Math.max(0, Math.floor(sec)) % 86400;
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  function formatSecondsToHM(sec) {
    const s = Math.max(0, Math.floor(sec)) % 86400;
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  // Genera la programación completa del día según el panel de configuración
  function regeneratePlan() {
    const activeVehicles = state.fleet.filter((v) => v.activo);
    const enabledRoutes = state.enabledRoutesByMod[state.modality] || [];
    const basePlan = window.AlfaSchedulerEngine.buildDailyPlan({
      modality: state.modality,
      shiftType: state.shiftType,
      activeVehicles,
      enabledRoutes,
      customStart: state.customStart,
      customEnd: state.customEnd,
      routeOverrides: state.routeOverrides,
      minRestMinutes: state.minRestMinutes
    });

    let computedPlan =
      window.AlfaIncidentsEngine && state.incidents.length > 0
        ? window.AlfaIncidentsEngine.applyIncidentsToPlan(
            basePlan,
            state.incidents,
            state.fleet,
            state.dispatchedMap
          )
        : basePlan;

    if (window.AlfaLiveTrips) {
      computedPlan = window.AlfaLiveTrips.applyLiveEditsToPlan(computedPlan, state.liveEdits);
    }
    state.plan = computedPlan;

    if (state.plan.cards.length > 0) {
      if (!state.plan.cards.some((c) => c.cardId === state.selectedCardId)) {
        state.selectedCardId = state.plan.cards[0].cardId;
      }
    }
    if (state.plan.dispatches.length > 0) {
      if (!state.plan.dispatches.some((d) => d.uid === state.selectedTripUid)) {
        state.selectedTripUid = state.plan.dispatches[0].uid;
      }
    }

    updatePreviewFromSelection();
    if (window.AlfaControl) window.AlfaControl.publishPlan(state.dateStr, state.plan);
    renderAll();
  }

  // Anuncio de voz por altavoz del terminal
  function speakDispatch(trip) {
    if (!state.voiceEnabled || !("speechSynthesis" in window)) return;
    try {
      const msg = new SpeechSynthesisUtterance(
        `Despacho Alfa. Vehículo interno ${trip.interno}, tarjeta ${trip.cardId}, ruta ${trip.route}, hora de salida ${trip.startHm}.`
      );
      msg.lang = "es-CO";
      msg.rate = 1.02;
      window.speechSynthesis.speak(msg);
    } catch (e) {}
  }

  // Ejecuta el despacho de uno o varios viajes simultáneos
  function executeDispatches(tripsToDispatch, modeLabel, triggerPrintNow) {
    if (!tripsToDispatch || !tripsToDispatch.length) return;
    const nowHm = formatSecondsToHM(getCurrentSecondsOfDay());
    const ticketsHTML = [];

    tripsToDispatch.forEach((trip) => {
      let record = state.dispatchedMap[trip.uid];
      if (!record) {
        record = {
          ticketNo: state.ticketSeq++,
          dispatchedHm: nowHm,
          mode: modeLabel || "AUTO"
        };
        state.dispatchedMap[trip.uid] = record;
        speakDispatch(trip);
      }

      const html = window.AlfaTirillaPrinter.renderTripTicketHTML(trip, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        ticketNo: record.ticketNo,
        dispatchedAt: record.dispatchedHm
      });
      ticketsHTML.push(html);
      state.previewHtml = html;
      state.selectedTripUid = trip.uid;
      state.previewMode = "TRIP";
      state.lastCalledAlert = {
        uid: trip.uid,
        interno: trip.interno,
        placa: trip.placa,
        cardId: trip.cardId,
        route: trip.route,
        color: trip.color,
        startHm: trip.startHm,
        startAmPm: trip.startAmPm,
        conductor: trip.conductor,
        triggeredAtMs: Date.now()
      };
    });

    saveTicketSeq();
    saveDispatchLog();
    broadcastLiveState();
    renderAll();

    if (triggerPrintNow && ticketsHTML.length > 0) {
      window.AlfaTirillaPrinter.printTicketsHTML(ticketsHTML);
    }
  }

  // Ciclo del Agente Automático cada segundo
  function tickClockAndAgent() {
    if (state.clockMode === "SIM" && state.agentRunning) {
      state.simSecondsOfDay = (state.simSecondsOfDay + state.simSpeed) % 86400;
    }

    const secNow = getCurrentSecondsOfDay();
    const minNowFloat = secNow / 60;

    // Actualizar reloj visual en el encabezado
    const clockEl = document.getElementById("header-live-clock");
    if (clockEl) clockEl.textContent = formatSecondsToHMS(secNow);
    const clockModeBadge = document.getElementById("header-clock-badge");
    if (clockModeBadge) {
      clockModeBadge.textContent = state.clockMode === "SIM" ? `SIMULADOR (${state.simSpeed}x)` : "HORA REAL";
      clockModeBadge.className =
        state.clockMode === "SIM"
          ? "text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30"
          : "text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30";
    }

    if (state.agentRunning && state.plan && state.plan.dispatches.length > 0) {
      // Buscar viajes pendientes cuya ventana de auto-despacho haya llegado:
      // Se despacha cuando minNowFloat >= (trip.startMin - state.leadMinutes) y hasta 4 min después de su salida
      const dueTrips = state.plan.dispatches.filter((d) => {
        if (state.dispatchedMap[d.uid]) return false;
        const triggerMin = d.startMin - state.leadMinutes;
        return minNowFloat >= triggerMin && minNowFloat <= d.startMin + 4;
      });

      if (dueTrips.length > 0) {
        executeDispatches(dueTrips, "PILOTO AUTOMÁTICO", state.autoPrint);
        showToast(
          `Agente despachó ${dueTrips.length} vehículo(s): ${dueTrips
            .map((t) => `#${t.interno} (${t.route} ${t.startHm})`)
            .join(", ")}`
        );
      }
    }

    if (state.activeTab === "agent") {
      renderAgentLivePanels();
    }
    broadcastLiveState();
  }

  function broadcastLiveState() {
    if (!window.AlfaWhatsAppTV || !state.plan) return;
    const secNow = getCurrentSecondsOfDay();
    const minNow = secNow / 60;
    const upcoming = state.plan.dispatches
      .filter((d) => !state.dispatchedMap[d.uid] && d.startMin >= minNow - 10)
      .slice(0, 10);
    const activeInRoute = state.plan.dispatches
      .filter((d) => minNow >= d.startMin && minNow < d.endMin)
      .slice(0, 12);
    const recentDispatches = state.plan.dispatches
      .filter((d) => Boolean(state.dispatchedMap[d.uid]))
      .slice(-8)
      .reverse()
      .map((d) => ({
        ...d,
        ticketNo: state.dispatchedMap[d.uid].ticketNo,
        dispatchedHm: state.dispatchedMap[d.uid].dispatchedHm
      }));

    window.AlfaWhatsAppTV.publishLiveSnapshot({
      updatedAtMs: Date.now(),
      dateStr: state.dateStr,
      modality: state.modality,
      modalityLabel: getModalityLabel(),
      shiftType: state.shiftType,
      shiftLabel: getShiftLabel(),
      clockMode: state.clockMode,
      secNow,
      clockHms: formatSecondsToHMS(secNow),
      agentRunning: state.agentRunning,
      leadMinutes: state.leadMinutes,
      totalBuses: state.plan.numBuses,
      totalAssigned: state.plan.audit.totalAssigned,
      dispatchedCount: Object.keys(state.dispatchedMap).length,
      lastCalledAlert: state.lastCalledAlert,
      upcoming,
      activeInRoute,
      recentDispatches,
      cards: state.plan.cards
    });
  }

  function showToast(msg) {
    const toast = document.getElementById("agent-toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove("hidden");
    clearTimeout(window.__alfaToastTimer);
    window.__alfaToastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, 4500);
  }

  // Acciones expuestas a la interfaz
  window.AlfaApp = {
    async verRecorridoVehiculo() {
      const inp = document.getElementById("route-lookup-interno");
      const statusEl = document.getElementById("route-lookup-status");
      const interno = String((inp && inp.value) || "").trim();
      if (!interno) {
        if (statusEl) statusEl.innerHTML = `<span class="text-amber-300 font-bold">⚠ Escribe un número interno primero.</span>`;
        return;
      }
      if (statusEl) statusEl.innerHTML = `<span class="text-sky-300">Buscando recorrido de #${interno}...</span>`;

      const dateStr = state.adminGpsDate || state.dateStr;
      let pts = [];
      try {
        const localData = typeof getAdminGpsDataForDate === "function" ? getAdminGpsDataForDate(dateStr) : null;
        if (localData && localData.routes && Array.isArray(localData.routes[interno])) {
          pts = localData.routes[interno];
        }
      } catch (_) {}

      if (!pts.length && typeof location !== "undefined" && location.protocol.startsWith("http")) {
        try {
          const res = await fetch(`/api/rtdb/gps_history/${encodeURIComponent(dateStr)}/${encodeURIComponent(interno)}.json`);
          if (res.ok) {
            const raw = await res.json();
            if (Array.isArray(raw)) pts = raw.filter(Boolean);
            else if (raw && typeof raw === "object") pts = Object.values(raw).filter(Boolean);
          }
        } catch (_) {}
      }

      if (!pts.length) {
        if (gpsHistoryLayer) gpsHistoryLayer.clearLayers();
        if (statusEl) statusEl.innerHTML = `<span class="text-rose-300 font-bold">Sin puntos GPS registrados hoy para el #${interno}.</span>`;
        return;
      }

      if (typeof drawAdminHistoryOnMap === "function") {
        drawAdminHistoryOnMap(pts);
      }
      const maxSpeed = pts.reduce((m, p) => Math.max(m, Number(p.speed || 0)), 0);
      const firstTime = pts[0].time || "--:--";
      const lastTime = pts[pts.length - 1].time || "--:--";
      if (statusEl) {
        statusEl.innerHTML = `<span class="text-emerald-300 font-bold">✅ #${interno}: ${pts.length} pts · ${firstTime} → ${lastTime} · Máx ${maxSpeed} km/h</span>`;
      }
    },

    limpiarRecorridoVehiculo() {
      if (gpsHistoryLayer) gpsHistoryLayer.clearLayers();
      const inp = document.getElementById("route-lookup-interno");
      if (inp) inp.value = "";
      const statusEl = document.getElementById("route-lookup-status");
      if (statusEl) statusEl.innerHTML = `Ingresa el número interno para trazar su recorrido en el mapa.`;
    },

    switchTab(tab) {
      state.activeTab = tab;
      renderAll();
      if (tab === "whatsapp") {
        pollWaBridgeStatus(true);
      } else if (tab === "gps") {
        pollGpsPositions(true);
        setTimeout(() => {
          if (gpsMapInstance) gpsMapInstance.invalidateSize();
        }, 160);
      }
    },

    setDate(val) {
      if (!val) return;
      state.dateStr = val;
      loadDispatchLogForCurrentConfig();
      renderAll();
    },

    setModality(mod) {
      state.modality = mod;
      loadDispatchLogForCurrentConfig();
      regeneratePlan();
    },

    setShiftType(shift) {
      state.shiftType = shift;
      // Presets sugeridos según manual operativo:
      if (shift === "SAB_MANANA" && state.fleet.filter((v) => v.activo).length === 44) {
        // Mantener el conteo actual o permitir 40/44 con un clic
      } else if (shift === "SAB_TARDE" && state.fleet.filter((v) => v.activo).length > 25) {
        this.setActiveCount(25, false);
      } else if (shift === "LV" && state.fleet.filter((v) => v.activo).length < 26) {
        this.setActiveCount(44, false);
      }
      loadDispatchLogForCurrentConfig();
      regeneratePlan();
    },

    setCustomWindow(startVal, endVal) {
      if (startVal) state.customStart = startVal;
      if (endVal) state.customEnd = endVal;
      regeneratePlan();
    },

    setActiveCount(n, shouldRegen = true) {
      const target = Math.max(1, Math.min(state.fleet.length, parseInt(n, 10) || 1));
      state.fleet.forEach((v, idx) => {
        v.activo = idx < target;
      });
      saveFleet();
      if (shouldRegen) regeneratePlan();
    },

    toggleRoute(routeId) {
      const list = state.enabledRoutesByMod[state.modality] || [];
      const idx = list.indexOf(routeId);
      if (idx >= 0) {
        if (list.length <= 1) {
          showToast("Debe mantener al menos una ruta activa en el día.");
          return;
        }
        list.splice(idx, 1);
      } else {
        list.push(routeId);
      }
      state.enabledRoutesByMod[state.modality] = list;
      regeneratePlan();
    },

    setRouteParam(routeId, field, rawVal) {
      const val = parseInt(rawVal, 10);
      if (isNaN(val)) return;
      const clamped = field === "duration" ? Math.max(15, Math.min(180, val)) : Math.max(2, Math.min(120, val));
      const eng = window.AlfaSchedulerEngine;
      const defaultVal = field === "duration" ? eng.DURATIONS[routeId] : eng.DEFAULT_FREQS[routeId];

      if (!state.routeOverrides[routeId]) state.routeOverrides[routeId] = {};
      if (clamped === defaultVal) {
        delete state.routeOverrides[routeId][field];
        if (Object.keys(state.routeOverrides[routeId]).length === 0) {
          delete state.routeOverrides[routeId];
        }
      } else {
        state.routeOverrides[routeId][field] = clamped;
      }

      saveRouteParams();
      regeneratePlan();

      const a = state.plan ? state.plan.audit : null;
      const rCount = a && a.routeCounts ? a.routeCounts[routeId] || 0 : 0;
      const lbl = field === "duration" ? "duración" : "frecuencia";
      showToast(
        `⚡ ${routeId} (${lbl} → ${clamped} min) · Recalculado: ${rCount} salidas de ${routeId}, ${
          a ? a.totalAssigned : 0
        } viajes en ${a ? a.totalBuses : 0} tarjetas (${a ? a.overlaps : 0} cruces).`
      );
    },

    setMinRest(rawVal) {
      const val = parseInt(rawVal, 10);
      if (isNaN(val)) return;
      state.minRestMinutes = Math.max(0, Math.min(60, val));
      saveMinRest();
      regeneratePlan();
      const a = state.plan ? state.plan.audit : null;
      const warn = a && a.unassignedCount > 0 ? ` ⚠ ${a.unassignedCount} viaje(s) sin bus libre.` : "";
      showToast(
        state.minRestMinutes === 0
          ? `↩ Tiempo de espera entre viajes en modo Auto (Oficial). Descanso prom: ${a ? a.avgRest : 0} min.`
          : `⏱ Espera mínima entre viajes → ${state.minRestMinutes} min · Recalculado: mín real ${
              a ? a.minRestObserved : 0
            }m, prom ${a ? a.avgRest : 0}m (${a ? a.overlaps : 0} cruces).${warn}`
      );
    },

    resetRouteParams() {
      state.routeOverrides = {};
      state.minRestMinutes = 0;
      saveRouteParams();
      saveMinRest();
      regeneratePlan();
      showToast("↩ Tiempos, frecuencias y espera oficial restaurados. Tarjetas recalculadas.");
    },

    rotateFleet(step) {
      if (!state.fleet.length) return;
      const len = state.fleet.length;
      const activeCount = state.fleet.filter((v) => v.activo).length;
      if (step > 0) {
        const first = state.fleet.shift();
        state.fleet.push(first);
      } else {
        const last = state.fleet.pop();
        state.fleet.unshift(last);
      }
      // Preservar los primeros N como activos según el cupo del día
      state.fleet.forEach((v, i) => {
        v.activo = i < activeCount;
      });
      saveFleet();
      regeneratePlan();
      showToast("Orden de rotación de vehículos actualizado.");
    },

    resetFleetOrder() {
      const activeCount = state.fleet.filter((v) => v.activo).length;
      state.fleet.sort((a, b) => parseInt(a.interno, 10) - parseInt(b.interno, 10));
      state.fleet.forEach((v, i) => {
        v.activo = i < activeCount;
      });
      saveFleet();
      regeneratePlan();
      showToast("Flota ordenada por Número Interno ascendente (502 → 566).");
    },

    toggleVehicleActive(idx) {
      if (!state.fleet[idx]) return;
      const activeNow = state.fleet.filter((v) => v.activo).length;
      if (state.fleet[idx].activo && activeNow <= 1) {
        showToast("Debe haber al menos 1 vehículo activo.");
        return;
      }
      state.fleet[idx].activo = !state.fleet[idx].activo;
      saveFleet();
      regeneratePlan();
    },

    moveVehicle(idx, dir) {
      const target = idx + dir;
      if (target < 0 || target >= state.fleet.length) return;
      const tmp = state.fleet[idx];
      state.fleet[idx] = state.fleet[target];
      state.fleet[target] = tmp;
      saveFleet();
      regeneratePlan();
    },

    updateVehicleField(idx, field, val) {
      if (!state.fleet[idx]) return;
      state.fleet[idx][field] = val;
      saveFleet();
      regeneratePlan();
    },

    restoreFactoryFleet() {
      if (!confirm("¿Restaurar los 44 microbuses originales de Alfa S.A.?")) return;
      state.fleet = JSON.parse(JSON.stringify(window.ALFA_FLEET_DEFAULT || []));
      saveFleet();
      regeneratePlan();
      showToast("Flota original de 44 microbuses restaurada.");
    },

    // Controles del Agente Automático
    toggleAgentRunning() {
      state.agentRunning = !state.agentRunning;
      renderAll();
      showToast(
        state.agentRunning
          ? "Agente Automático ACTIVADO: vigilando salidas e impresión 80mm."
          : "Agente Automático en PAUSA."
      );
    },

    setLeadMinutes(val) {
      state.leadMinutes = parseInt(val, 10) || 0;
      renderAll();
    },

    toggleAutoPrint() {
      state.autoPrint = !state.autoPrint;
      renderAll();
    },

    toggleVoice() {
      state.voiceEnabled = !state.voiceEnabled;
      renderAll();
    },

    setTicketSeq(val) {
      const n = parseInt(val, 10);
      if (!isNaN(n) && n >= 1) {
        state.ticketSeq = n;
        saveTicketSeq();
        updatePreviewFromSelection();
        renderAll();
      }
    },

    setClockMode(mode) {
      state.clockMode = mode;
      renderAll();
    },

    setSimTime(hm) {
      const mins = window.AlfaSchedulerEngine.hmToMin(hm);
      state.simSecondsOfDay = mins * 60;
      state.clockMode = "SIM";
      renderAll();
    },

    setSimSpeed(spd) {
      state.simSpeed = parseInt(spd, 10) || 1;
      renderAll();
    },

    stepSimMinutes(deltaMin) {
      state.clockMode = "SIM";
      state.simSecondsOfDay = (state.simSecondsOfDay + deltaMin * 60 + 86400) % 86400;
      tickClockAndAgent();
      renderAll();
    },

    markPastAsDispatched() {
      if (!state.plan) return;
      const curMin = Math.floor(getCurrentSecondsOfDay() / 60);
      let count = 0;
      state.plan.dispatches.forEach((d) => {
        if (d.startMin < curMin && !state.dispatchedMap[d.uid]) {
          state.dispatchedMap[d.uid] = {
            ticketNo: state.ticketSeq++,
            dispatchedHm: d.startHm,
            mode: "HISTÓRICO"
          };
          count++;
        }
      });
      saveTicketSeq();
      saveDispatchLog();
      renderAll();
      showToast(`Se marcaron ${count} salidas anteriores como ya despachadas.`);
    },

    clearTodayLog() {
      if (!confirm("¿Desea limpiar la bitácora de despachos registrados en esta jornada?")) return;
      state.dispatchedMap = {};
      saveDispatchLog();
      renderAll();
      showToast("Bitácora de despachos de la jornada reiniciada.");
    },

    manualDispatchTrip(uid, printNow = true) {
      if (!state.plan) return;
      const trip = state.plan.dispatches.find((d) => d.uid === uid);
      if (!trip) return;
      executeDispatches([trip], "MANUAL", printNow);
    },

    reprintTrip(uid, inNewTab = false) {
      if (!state.plan) return;
      const trip = state.plan.dispatches.find((d) => d.uid === uid);
      if (!trip) return;
      const rec = state.dispatchedMap[trip.uid];
      const html = window.AlfaTirillaPrinter.renderTripTicketHTML(trip, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        ticketNo: rec ? rec.ticketNo : state.ticketSeq,
        dispatchedAt: rec ? rec.dispatchedHm : formatSecondsToHM(getCurrentSecondsOfDay())
      });
      state.previewHtml = html;
      state.selectedTripUid = uid;
      state.previewMode = "TRIP";
      renderAll();
      if (inNewTab) {
        window.AlfaTirillaPrinter.openTicketsInNewTab([html], `Tirilla ${trip.interno} - ${trip.startHm}`);
      } else {
        window.AlfaTirillaPrinter.printTicketsHTML([html]);
      }
    },

    previewCard(cardId) {
      state.selectedCardId = cardId;
      state.previewMode = "CARD";
      updatePreviewFromSelection();
      renderAll();
    },

    previewTrip(uid) {
      state.selectedTripUid = uid;
      state.previewMode = "TRIP";
      updatePreviewFromSelection();
      renderAll();
    },

    printSingleCard80mm(cardId, inNewTab = false) {
      if (!state.plan) return;
      const card = state.plan.cards.find((c) => c.cardId === cardId);
      if (!card) return;
      const html = window.AlfaTirillaPrinter.renderFullCardTicketHTML(card, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        shiftLabel: getShiftLabel()
      });
      state.selectedCardId = cardId;
      state.previewMode = "CARD";
      state.previewHtml = html;
      renderAll();
      if (inNewTab) {
        window.AlfaTirillaPrinter.openTicketsInNewTab([html], `Tarjeta ${card.cardId} - Interno ${card.vehicle.interno}`);
      } else {
        window.AlfaTirillaPrinter.printTicketsHTML([html]);
      }
    },

    printAllCardsBatch80mm(inNewTab = false) {
      if (!state.plan || !state.plan.cards.length) return;
      const batch = state.plan.cards.map((card) =>
        window.AlfaTirillaPrinter.renderFullCardTicketHTML(card, {
          dateStr: state.dateStr,
          modalityLabel: getModalityLabel(),
          shiftLabel: getShiftLabel()
        })
      );
      if (inNewTab) {
        window.AlfaTirillaPrinter.openTicketsInNewTab(
          batch,
          `Todas las Tarjetas (${batch.length}) - ${state.dateStr}`
        );
      } else {
        window.AlfaTirillaPrinter.printTicketsHTML(batch);
      }
    },

    printCurrentPreview(inNewTab = false) {
      if (!state.previewHtml) updatePreviewFromSelection();
      if (!state.previewHtml) return;
      if (inNewTab) {
        window.AlfaTirillaPrinter.openTicketsInNewTab([state.previewHtml], "Vista Tirilla 80mm");
      } else {
        window.AlfaTirillaPrinter.printTicketsHTML([state.previewHtml]);
      }
    },

    exportVerticalCardsCSV() {
      if (!state.plan) return;
      const cards = state.plan.cards;
      const a = state.plan.audit || {};
      const perRow = 2; // 2 tarjetas por fila con 3 columnas c/u (Hora | Ruta | Puntos de Control)
      const colsPerCard = 3;
      const totalCols = perRow * colsPerCard + (perRow - 1);

      const escHtml = (s) =>
        String(s == null ? "" : s)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");

      const formatCps = (cps) =>
        (cps || []).map((cp) => `${cp.label}: ${cp.hm}`).join(" · ");

      // Colores pastel suaves por ruta para lectura rápida en Excel
      const routeBgMap = {
        "DIRECTO UFPS": "#eff6ff",
        "ERMITA": "#dcfce7",
        "NUEVA ESPAÑA": "#fce7f3",
        "HATILLO": "#fef3c7",
        "CIRCUNVALAR UFPS": "#ede9fe",
        "450_LAGOS": "#ffedd5",
        "JUAN XXIII": "#e0e7ff",
        "AGUAS CLARAS": "#cffafe",
        "LLANO": "#ecfccb"
      };

      // Paleta alternada para distinguir encabezados de tarjetas contiguas
      const cardPalette = [
        { hdrBg: "#1e3a8a", subBg: "#dbeafe", subFg: "#1e3a8a" },
        { hdrBg: "#065f46", subBg: "#d1fae5", subFg: "#065f46" },
        { hdrBg: "#5b21b6", subBg: "#ede9fe", subFg: "#4c1d95" },
        { hdrBg: "#9a3412", subBg: "#ffedd5", subFg: "#7c2d12" }
      ];

      const frameColor = "#0f172a";
      const gridColor = "#cbd5e1";

      const rowsHtml = [];

      // Banner superior de título del reporte
      rowsHtml.push(`
        <tr style="height:28pt;">
          <td colspan="${totalCols}" style="background-color:#0f172a;color:#ffffff;font-size:13pt;font-weight:bold;text-align:center;vertical-align:middle;border:2pt solid #0f172a;">
            ALFA TRANSPORTES S.A. &middot; TARJETAS DETALLADAS CON PUNTOS DE CONTROL &middot; ${escHtml(getModalityLabel())} &middot; ${escHtml(state.dateStr)}
          </td>
        </tr>
        <tr style="height:19pt;">
          <td colspan="${totalCols}" style="background-color:#e2e8f0;color:#0f172a;font-size:9.5pt;font-weight:bold;text-align:center;vertical-align:middle;border-left:2pt solid #0f172a;border-right:2pt solid #0f172a;border-bottom:1.5pt solid #0f172a;">
            Jornada: ${escHtml(getShiftLabel())} &nbsp;|&nbsp; Vehículos: ${cards.length} &nbsp;|&nbsp; Total Viajes: ${a.totalAssigned || 0} &nbsp;|&nbsp; Descanso Prom: ${a.avgRest || 0} min${state.minRestMinutes > 0 ? ` (Espera mín: ${state.minRestMinutes} min)` : ""}
          </td>
        </tr>
        <tr style="height:10pt;"><td colspan="${totalCols}" style="border:none;"></td></tr>
      `);

      for (let i = 0; i < cards.length; i += perRow) {
        const block = cards.slice(i, i + perRow);
        const maxT = Math.max(...block.map((c) => c.trips.length), 1);

        // Fila 1 del bloque: Título coloreado de cada tarjeta (con marco superior, izquierdo y derecho)
        let trTitle = '<tr style="height:22pt;">';
        let trSub = '<tr style="height:18pt;">';

        block.forEach((c, idx) => {
          const pal = cardPalette[(i + idx) % cardPalette.length];
          trTitle += `
            <td colspan="${colsPerCard}" style="background-color:${pal.hdrBg};color:#ffffff;font-size:10.5pt;font-weight:bold;text-align:center;vertical-align:middle;border-top:2pt solid ${frameColor};border-left:2pt solid ${frameColor};border-right:2pt solid ${frameColor};border-bottom:1pt solid ${frameColor};">
              ${escHtml(c.cardId)} &middot; INT #${escHtml(c.vehicle.interno)} (${escHtml(c.vehicle.placa)}) &mdash; ${escHtml(c.vehicle.conductor)}
            </td>`;
          trSub += `
            <td style="background-color:${pal.subBg};color:${pal.subFg};font-size:9pt;font-weight:bold;text-align:center;vertical-align:middle;border-left:2pt solid ${frameColor};border-right:0.5pt solid ${gridColor};border-bottom:1.5pt solid ${frameColor};">Salida / Fin</td>
            <td style="background-color:${pal.subBg};color:${pal.subFg};font-size:9pt;font-weight:bold;text-align:center;vertical-align:middle;border-left:0.5pt solid ${gridColor};border-right:0.5pt solid ${gridColor};border-bottom:1.5pt solid ${frameColor};">Ruta</td>
            <td style="background-color:${pal.subBg};color:${pal.subFg};font-size:9pt;font-weight:bold;text-align:center;vertical-align:middle;border-left:0.5pt solid ${gridColor};border-right:2pt solid ${frameColor};border-bottom:1.5pt solid ${frameColor};">Puntos de Control</td>`;
          if (idx < block.length - 1) {
            trTitle += `<td style="border:none;width:14pt;"></td>`;
            trSub += `<td style="border:none;width:14pt;"></td>`;
          }
        });
        trTitle += "</tr>";
        trSub += "</tr>";
        rowsHtml.push(trTitle, trSub);

        // Filas de viajes de cada tarjeta
        for (let t = 0; t < maxT; t++) {
          let trData = '<tr style="height:22pt;">';
          block.forEach((c, idx) => {
            if (t < c.trips.length) {
              const trip = c.trips[t];
              const bg = routeBgMap[trip.route] || "#ffffff";
              const cpsText = formatCps(trip.checkpoints);
              trData += `
                <td style="background-color:#ffffff;color:#0f172a;font-size:9pt;font-weight:bold;text-align:center;vertical-align:middle;mso-number-format:'\\@';border-left:2pt solid ${frameColor};border-right:0.5pt solid ${gridColor};border-bottom:0.5pt solid ${gridColor};">${escHtml(trip.startHm)} - ${escHtml(trip.endHm)}</td>
                <td style="background-color:${bg};color:#0f172a;font-size:9pt;font-weight:700;text-align:left;vertical-align:middle;padding-left:4pt;border-left:0.5pt solid ${gridColor};border-right:0.5pt solid ${gridColor};border-bottom:0.5pt solid ${gridColor};">${escHtml(trip.route)}</td>
                <td style="background-color:#ffffff;color:#334155;font-size:8.5pt;text-align:left;vertical-align:middle;white-space:normal;padding-left:4pt;border-left:0.5pt solid ${gridColor};border-right:2pt solid ${frameColor};border-bottom:0.5pt solid ${gridColor};">${escHtml(cpsText || "—")}</td>`;
            } else {
              trData += `
                <td style="background-color:#f8fafc;border-left:2pt solid ${frameColor};border-right:0.5pt solid ${gridColor};border-bottom:0.5pt solid ${gridColor};"></td>
                <td style="background-color:#f8fafc;border-left:0.5pt solid ${gridColor};border-right:0.5pt solid ${gridColor};border-bottom:0.5pt solid ${gridColor};"></td>
                <td style="background-color:#f8fafc;border-left:0.5pt solid ${gridColor};border-right:2pt solid ${frameColor};border-bottom:0.5pt solid ${gridColor};"></td>`;
            }
            if (idx < block.length - 1) {
              trData += `<td style="border:none;width:14pt;"></td>`;
            }
          });
          trData += "</tr>";
          rowsHtml.push(trData);
        }

        // Fila pie de cada tarjeta (cierra el marco inferior grueso)
        let trFoot = '<tr style="height:17pt;">';
        block.forEach((c, idx) => {
          const firstHm = c.trips.length ? c.trips[0].startHm : "--";
          const lastHm = c.trips.length ? c.trips[c.trips.length - 1].endHm : "--";
          trFoot += `
            <td colspan="${colsPerCard}" style="background-color:#f1f5f9;color:#334155;font-size:8.5pt;font-weight:bold;text-align:center;vertical-align:middle;border-top:1pt solid #64748b;border-left:2pt solid ${frameColor};border-right:2pt solid ${frameColor};border-bottom:2pt solid ${frameColor};">
              ${c.trips.length} viajes &middot; Jornada: ${escHtml(firstHm)} a ${escHtml(lastHm)}
            </td>`;
          if (idx < block.length - 1) {
            trFoot += `<td style="border:none;width:14pt;"></td>`;
          }
        });
        trFoot += "</tr>";
        rowsHtml.push(trFoot);

        // Fila separadora en blanco entre filas de tarjetas
        rowsHtml.push(`<tr style="height:12pt;"><td colspan="${totalCols}" style="border:none;"></td></tr>`);
      }

      // Definir anchos de columna para Excel
      const colGroupCols = [];
      for (let k = 0; k < perRow; k++) {
        colGroupCols.push('<col style="width:76pt;">', '<col style="width:118pt;">', '<col style="width:235pt;">');
        if (k < perRow - 1) colGroupCols.push('<col style="width:14pt;">');
      }

      const excelHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="UTF-8">
  <!--[if gte mso 9]><xml>
    <x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
      <x:Name>Tarjetas ${escHtml(state.modality)}</x:Name>
      <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
    </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
  </xml><![endif]-->
  <style>
    body { font-family: Calibri, Arial, sans-serif; }
    table { border-collapse: collapse; }
  </style>
</head>
<body>
  <table>
    <colgroup>${colGroupCols.join("")}</colgroup>
    ${rowsHtml.join("\n")}
  </table>
</body>
</html>`;

      downloadExcelHTML(
        excelHtml,
        `TARJETAS_${state.modality}_${state.plan.numBuses}VEH_${state.dateStr}.xls`
      );
      showToast(`✔ Excel generado con ${cards.length} tarjetas coloreadas y enmarcadas.`);
    },

    exportDispatchLogCSV() {
      if (!state.plan) return;
      const header = [
        "Consecutivo Tirilla",
        "Fecha",
        "Modalidad",
        "Tarjeta",
        "Interno",
        "Placa",
        "Conductor",
        "Vuelta",
        "Ruta",
        "Hora Programada",
        "Fin Estimado",
        "Estado",
        "Hora Despacho",
        "Modo"
      ];
      const rows = [header.join(";")];
      state.plan.dispatches.forEach((d) => {
        const rec = state.dispatchedMap[d.uid];
        rows.push(
          [
            rec ? String(rec.ticketNo).padStart(5, "0") : "-",
            state.dateStr,
            getModalityLabel(),
            d.cardId,
            d.interno,
            d.placa,
            `"${d.conductor}"`,
            `${d.tripNumber}/${d.totalCardTrips}`,
            `"${d.route}"`,
            d.startHm,
            d.endHm,
            rec ? "DESPACHADO" : "PENDIENTE",
            rec ? rec.dispatchedHm : "-",
            rec ? rec.mode : "-"
          ].join(";")
        );
      });
      downloadCSV(
        `\uFEFF${rows.join("\r\n")}`,
        `PLANILLA_DESPACHOS_${state.modality}_${state.dateStr}.csv`
      );
    },

    // Acciones de WhatsApp, Pantalla TV y Vista Móvil del Conductor
    updatePhoneByInterno(interno, val) {
      const veh = state.fleet.find((v) => String(v.interno) === String(interno));
      if (veh) {
        veh.telefono = String(val || "").trim();
        saveFleet();
        regeneratePlan();
        showToast(`Teléfono guardado para Interno #${interno}.`);
      }
    },

    selectWaPreviewCard(cardId) {
      state.waSelectedCardId = cardId;
      renderAll();
    },

    toggleWaCardSelect(cardId) {
      if (state.waSelectedSet[cardId]) delete state.waSelectedSet[cardId];
      else state.waSelectedSet[cardId] = true;
      renderWhatsAppTab();
    },

    selectAllWaCards(mode) {
      if (!state.plan) return;
      state.waSelectedSet = {};
      if (mode === "ALL") {
        state.plan.cards.forEach((c) => {
          if (window.AlfaWhatsAppTV.cleanPhone(c.vehicle.telefono)) {
            state.waSelectedSet[c.cardId] = true;
          }
        });
      } else if (mode === "PENDING") {
        const sentMap = window.AlfaWhatsAppTV.getSentStatusMap(state.dateStr, state.modality, state.shiftType);
        state.plan.cards.forEach((c) => {
          if (!sentMap[c.cardId] && window.AlfaWhatsAppTV.cleanPhone(c.vehicle.telefono)) {
            state.waSelectedSet[c.cardId] = true;
          }
        });
      }
      renderWhatsAppTab();
    },

    setWaBatchDelay(sec) {
      const n = parseInt(sec, 10);
      if (!isNaN(n)) state.waBatchDelaySec = Math.max(2, Math.min(20, n));
      renderWhatsAppTab();
    },

    async refreshWaBridge() {
      await pollWaBridgeStatus(true);
      showToast(
        state.waBridge.ready
          ? `🟢 Puente conectado (+${(state.waBridge.user && state.waBridge.user.phone) || ""}).`
          : state.waBridge.online
          ? "🟡 Puente encendido: escanee el código QR con su celular de despacho."
          : "🔴 Puente apagado. Ejecute INICIAR_PUENTE_WHATSAPP.bat."
      );
    },

    async logoutWaBridge() {
      if (!window.AlfaWhatsAppTV || !window.AlfaWhatsAppTV.bridge) return;
      if (!confirm("¿Cerrar la sesión de WhatsApp del puente para vincular otro número?")) return;
      await window.AlfaWhatsAppTV.bridge.logout();
      await pollWaBridgeStatus(true);
      showToast("Sesión cerrada. En unos segundos aparecerá un nuevo código QR.");
    },

    async sendCardDirectWhatsApp(cardId) {
      if (!state.plan || !window.AlfaWhatsAppTV || !window.AlfaWhatsAppTV.bridge) return;
      const card = state.plan.cards.find((c) => c.cardId === cardId);
      if (!card) return;
      const phone = window.AlfaWhatsAppTV.cleanPhone(card.vehicle.telefono || "");
      if (!phone) {
        showToast(`⚠ Escriba primero el celular del Interno #${card.vehicle.interno} para enviarlo directo.`);
        return;
      }
      state.waSelectedCardId = cardId;
      state.waBridgeSendingCardId = cardId;
      renderWhatsAppTab();

      const txt = window.AlfaWhatsAppTV.buildCardWhatsAppText(card, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        shiftLabel: getShiftLabel()
      });
      const res = await window.AlfaWhatsAppTV.bridge.sendOne(phone, txt);
      state.waBridgeSendingCardId = null;

      if (res && res.ok) {
        const hm = formatSecondsToHM(getCurrentSecondsOfDay());
        window.AlfaWhatsAppTV.markCardSent(state.dateStr, state.modality, state.shiftType, cardId, hm);
        showToast(`✔ Tarjeta ${cardId} (#${card.vehicle.interno}) enviada directo por WhatsApp sin abrir el navegador.`);
      } else {
        showToast(`✖ Error enviando ${cardId}: ${(res && res.error) || "Verifique el puente local."}`);
      }
      renderAll();
    },

    async sendBatchDirectWhatsApp(mode) {
      if (!state.plan || !window.AlfaWhatsAppTV || !window.AlfaWhatsAppTV.bridge) return;
      if (!state.waBridge.ready) {
        showToast("⚠ Encienda INICIAR_PUENTE_WHATSAPP.bat y escanee el QR primero.");
        return;
      }
      if (state.waBridge.batch && state.waBridge.batch.running) {
        showToast("Ya hay un envío en lote en curso.");
        return;
      }

      const sentMap = window.AlfaWhatsAppTV.getSentStatusMap(state.dateStr, state.modality, state.shiftType);
      let targetCards = state.plan.cards;
      if (mode === "PENDING") {
        targetCards = targetCards.filter((c) => !sentMap[c.cardId]);
      } else if (mode === "SELECTED") {
        targetCards = targetCards.filter((c) => Boolean(state.waSelectedSet[c.cardId]));
      }

      const withPhone = targetCards.filter((c) => Boolean(window.AlfaWhatsAppTV.cleanPhone(c.vehicle.telefono)));
      const withoutPhone = targetCards.length - withPhone.length;

      if (!withPhone.length) {
        showToast(
          mode === "SELECTED"
            ? "Seleccione al menos una tarjeta con número de celular registrado."
            : "Ninguna tarjeta objetivo tiene número de celular registrado. Escriba los celulares primero."
        );
        return;
      }

      const modeLbl = mode === "ALL" ? "TODAS las tarjetas" : mode === "PENDING" ? "las tarjetas PENDIENTES" : "las tarjetas SELECCIONADAS";
      const ok = confirm(
        `¿Enviar directo (uno por uno cada ${state.waBatchDelaySec}s) ${withPhone.length} tarjeta(s) de ${modeLbl}?` +
          (withoutPhone > 0 ? `\n\n(${withoutPhone} vehículo(s) sin celular registrado se omitirán).` : "")
      );
      if (!ok) return;

      const items = withPhone.map((c) => ({
        cardId: c.cardId,
        interno: c.vehicle.interno,
        phone: window.AlfaWhatsAppTV.cleanPhone(c.vehicle.telefono),
        message: window.AlfaWhatsAppTV.buildCardWhatsAppText(c, {
          dateStr: state.dateStr,
          modalityLabel: getModalityLabel(),
          shiftLabel: getShiftLabel()
        })
      }));

      const res = await window.AlfaWhatsAppTV.bridge.sendBatch(items, state.waBatchDelaySec * 1000);
      if (res && res.ok) {
        showToast(`🚀 Enviando ${items.length} tarjetas una por una (pausa ${state.waBatchDelaySec}s)...`);
        await pollWaBridgeStatus(true);
      } else {
        showToast(`✖ No se pudo iniciar el lote: ${(res && res.error) || "Error de conexión"}`);
      }
    },

    async cancelWaBatch() {
      if (!window.AlfaWhatsAppTV || !window.AlfaWhatsAppTV.bridge) return;
      await window.AlfaWhatsAppTV.bridge.cancelBatch();
      showToast("⏹ Deteniendo envío en lote...");
      await pollWaBridgeStatus(true);
    },

    sendCardWhatsApp(cardId, forceWeb = false) {
      if (!state.plan || !window.AlfaWhatsAppTV) return;
      const card = state.plan.cards.find((c) => c.cardId === cardId);
      if (!card) return;
      // Si el puente local está conectado y el carro tiene teléfono, enviar directo sin abrir WhatsApp
      if (!forceWeb && state.waBridge.ready && window.AlfaWhatsAppTV.cleanPhone(card.vehicle.telefono || "")) {
        return this.sendCardDirectWhatsApp(cardId);
      }
      state.waSelectedCardId = cardId;
      const txt = window.AlfaWhatsAppTV.buildCardWhatsAppText(card, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        shiftLabel: getShiftLabel()
      });
      const hm = formatSecondsToHM(getCurrentSecondsOfDay());
      window.AlfaWhatsAppTV.markCardSent(state.dateStr, state.modality, state.shiftType, cardId, hm);
      window.AlfaWhatsAppTV.openWhatsAppLink(card.vehicle.telefono || "", txt);
      renderAll();
    },

    async copyCardWhatsApp(cardId) {
      if (!state.plan || !window.AlfaWhatsAppTV) return;
      const card = state.plan.cards.find((c) => c.cardId === cardId);
      if (!card) return;
      state.waSelectedCardId = cardId;
      const txt = window.AlfaWhatsAppTV.buildCardWhatsAppText(card, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        shiftLabel: getShiftLabel()
      });
      await window.AlfaWhatsAppTV.copyToClipboard(txt);
      showToast(`Tarjeta ${cardId} (Interno #${card.vehicle.interno}) copiada lista para pegar en WhatsApp.`);
      renderAll();
    },

    sendTripReminderWhatsApp(uid) {
      if (!state.plan || !window.AlfaWhatsAppTV) return;
      const trip = state.plan.dispatches.find((d) => d.uid === uid);
      if (!trip) return;
      const veh = state.fleet.find((v) => String(v.interno) === String(trip.interno));
      const txt = window.AlfaWhatsAppTV.buildTripReminderWhatsAppText(trip, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel()
      });
      window.AlfaWhatsAppTV.openWhatsAppLink(veh ? veh.telefono : "", txt);
    },

    async sendGroupRosterWhatsApp(copyOnly = false) {
      if (!state.plan || !window.AlfaWhatsAppTV) return;
      const txt = window.AlfaWhatsAppTV.buildGroupRosterWhatsAppText(state.plan, {
        dateStr: state.dateStr,
        modalityLabel: getModalityLabel(),
        shiftLabel: getShiftLabel()
      });
      if (copyOnly) {
        await window.AlfaWhatsAppTV.copyToClipboard(txt);
        showToast("Resumen General del Día copiado al portapapeles para el Grupo de Conductores.");
      } else {
        window.AlfaWhatsAppTV.openWhatsAppLink("", txt);
      }
    },

    openTVScreen() {
      broadcastLiveState();
      window.open("pantalla_tv.html", "_blank");
    },

    openDriverMobileView(interno = "") {
      broadcastLiveState();
      const q = interno ? `?interno=${encodeURIComponent(interno)}` : "";
      window.open(`vista_conductor.html${q}`, "_blank");
    },

    // Gestión Quirúrgica de Carros Varados, Relevos e Intercambio de Vueltas
    openQuickBreakdownForInterno(interno) {
      state.incFormInterno = String(interno);
      state.incFormHm = formatSecondsToHM(getCurrentSecondsOfDay());
      state.activeTab = "incidents";
      renderAll();
    },

    setIncFormField(field, val) {
      state[field] = val;
      if (field === "swapSourceInterno") {
        state.swapTripUid = "";
        renderAll();
      } else if (field === "swapTripUid") {
        renderAll();
      }
    },

    reportBreakdownRedistribute() {
      if (!state.plan) return;
      const interno =
        state.incFormInterno ||
        (state.plan.cards.find((c) => !c.isBrokenDown)?.vehicle.interno ?? "");
      if (!interno) return;
      const fromHm = state.incFormHm || formatSecondsToHM(getCurrentSecondsOfDay());
      const reason = state.incFormReason || "Falla mecánica en vía";

      // Evitar duplicar varada activa sobre el mismo carro
      state.incidents = state.incidents.filter((x) => String(x.interno) !== String(interno));
      state.incidents.push({
        id: "INC_" + Date.now(),
        type: "BREAKDOWN_REDISTRIBUTE",
        interno: String(interno),
        fromHm,
        reason,
        createdAt: formatSecondsToHM(getCurrentSecondsOfDay())
      });
      saveIncidents();
      regeneratePlan();
      showToast(`Vehículo #${interno} marcado varado desde ${fromHm}. Vueltas redistribuidas sin cruces.`);
    },

    reportBreakdownReliefBus() {
      if (!state.plan) return;
      const interno =
        state.incFormInterno ||
        (state.plan.cards.find((c) => !c.isBrokenDown)?.vehicle.interno ?? "");
      const reliefInterno = String(state.incFormReliefInterno || "").trim();
      if (!interno) return;
      if (!reliefInterno || String(reliefInterno) === String(interno)) {
        showToast("Seleccione o escriba un Número Interno suplente distinto al vehículo varado.");
        return;
      }
      const fromHm = state.incFormHm || formatSecondsToHM(getCurrentSecondsOfDay());
      const reason = state.incFormReason || `Relevado por Interno #${reliefInterno}`;

      state.incidents = state.incidents.filter((x) => String(x.interno) !== String(interno));
      state.incidents.push({
        id: "INC_" + Date.now(),
        type: "BREAKDOWN_RELIEF_BUS",
        interno: String(interno),
        reliefInterno,
        fromHm,
        reason,
        createdAt: formatSecondsToHM(getCurrentSecondsOfDay())
      });
      saveIncidents();
      regeneratePlan();
      showToast(`Relevo aplicado: Interno #${reliefInterno} asume vueltas de #${interno} desde ${fromHm}.`);
    },

    transferSingleTrip(toInterno) {
      if (!state.plan || !state.swapTripUid) return;
      const trip = state.plan.dispatches.find((d) => d.uid === state.swapTripUid);
      if (!trip) return;
      state.incidents.push({
        id: "INC_" + Date.now(),
        type: "SINGLE_TRIP_TRANSFER",
        fromInterno: String(trip.interno),
        toInterno: String(toInterno),
        tripUid: trip.uid,
        reason: `Apoyo puntual vuelta ${trip.startHm} (${trip.route})`
      });
      state.swapTripUid = "";
      saveIncidents();
      regeneratePlan();
      showToast(`Vuelta ${trip.startHm} (${trip.route}) traspasada a Interno #${toInterno}.`);
    },

    removeIncident(incId) {
      state.incidents = state.incidents.filter((x) => x.id !== incId);
      saveIncidents();
      regeneratePlan();
      showToast("Novedad anulada: el vehículo recuperó sus vueltas originales.");
    },

    clearAllIncidents() {
      if (!confirm("¿Restaurar todas las tarjetas originales del día anulando las novedades de varados?")) return;
      state.incidents = [];
      saveIncidents();
      regeneratePlan();
      showToast("Todas las novedades fueron anuladas.");
    },

    sendSupportWhatsApp(incId, tripUid) {
      if (!state.plan || !window.AlfaIncidentsEngine || !window.AlfaWhatsAppTV) return;
      const summary = (state.plan.incidentsSummary || []).find((s) => s.id === incId);
      if (!summary) return;
      const rea = (summary.reassignments || []).find((r) => r.uid === tripUid);
      if (!rea) return;
      const veh = state.fleet.find((v) => String(v.interno) === String(rea.toInterno));
      const txt = window.AlfaIncidentsEngine.buildSupportWhatsAppText(
        rea,
        state.dateStr,
        getModalityLabel(),
        summary.reason
      );
      window.AlfaWhatsAppTV.openWhatsAppLink(veh ? veh.telefono : "", txt);
    },

    // ---------- Control de Caídos con QR ----------
    setControlCfg(field, val) {
      const numeric = ["lateTol", "earlyTol", "valuePerMin"];
      window.AlfaControl.setCfg({ [field]: numeric.includes(field) ? Number(val) || 0 : String(val || "").trim() });
      if (field === "cloudUrl") {
        window.AlfaControl.publishPlan(state.dateStr, state.plan);
        window.AlfaControl.pullCheckins(state.dateStr);
      }
      renderAll();
    },

    setControlFilter(val) {
      state.ctlFilter = val;
      renderAll();
    },

    controlScan(text) {
      const C = window.AlfaControl;
      const parsed = C.parseScan(text);
      state.ctlFocusScan = true;
      if (!parsed || parsed.kind !== "T") {
        showToast("Ese código no es de una tirilla. Escanee el QR impreso en la tirilla del viaje.");
        return renderAll();
      }
      if (parsed.date !== state.dateStr) {
        showToast(`Tirilla de otra fecha (${parsed.date}). No se registró.`);
        return renderAll();
      }
      const trip = state.plan.dispatches.find((d) => d.uid === parsed.uid);
      if (!trip) {
        showToast("Esa tirilla no corresponde a ningún viaje del plan de hoy.");
        return renderAll();
      }
      this.controlArrival(trip.uid, "tirilla");
    },

    controlArrival(uid, src) {
      const C = window.AlfaControl;
      const trip = state.plan.dispatches.find((d) => d.uid === uid);
      if (!trip) return;
      const nowMin = getCurrentSecondsOfDay() / 60;
      const res = C.recordTripArrival(uid, trip.interno, nowMin, state.dateStr, src || "manual");
      if (res.dup) {
        showToast(`Int #${trip.interno}: la llegada de las ${trip.startHm} ya estaba registrada.`);
      } else {
        const delay = Math.floor(nowMin) - trip.endMin;
        const cfg = C.getCfg();
        const verdict =
          delay > cfg.lateTol ? `⚠ CAÍDO ${delay} min` : delay < -cfg.earlyTol ? `⚡ ADELANTADO ${-delay} min` : "✔ A TIEMPO";
        showToast(
          `Int #${trip.interno} · ${trip.route}: llegó ${C.minToHm(nowMin)} (programado ${trip.endHm}) → ${verdict}`
        );
      }
      renderAll();
    },

    controlJustify(uid) {
      const C = window.AlfaControl;
      const cur = C.loadJust(state.dateStr)[uid] || "";
      const reason = prompt("Motivo de la justificación (trancón, accidente, lluvia, tanqueo autorizado...). Deje vacío para quitarla:", cur);
      if (reason === null) return;
      C.setJust(state.dateStr, uid, reason.trim());
      renderAll();
    },

    async controlSyncNow() {
      const C = window.AlfaControl;
      if (!C.cloudEnabled()) {
        showToast("Primero escriba la URL de la base de datos en la nube (Firebase).");
        return;
      }
      await C.flushOutbox();
      const changed = await C.pullCheckins(state.dateStr);
      C.publishPlan(state.dateStr, state.plan);
      showToast(changed ? "Se recibieron lecturas nuevas de los celulares." : "Sincronizado. Sin lecturas nuevas.");
      renderAll();
    },

    async controlToggleCamera() {
      const box = document.getElementById("ctl-camera-box");
      const video = document.getElementById("ctl-video");
      if (!box || !video) return;
      if (state.ctlStopCam) {
        state.ctlStopCam();
        state.ctlStopCam = null;
        box.classList.add("hidden");
        return renderAll();
      }
      if (!window.AlfaQrScanner || !window.AlfaQrScanner.supported) {
        return showToast("Este navegador no permite usar la cámara aquí. Use lector USB o escriba el código.");
      }
      try {
        box.classList.remove("hidden");
        state.ctlStopCam = await window.AlfaQrScanner.start(video, (txt) => window.AlfaApp.controlScan(txt));
      } catch (e) {
        box.classList.add("hidden");
        showToast("No se pudo abrir la cámara (permiso denegado o sin cámara).");
      }
      renderAll();
    },

    exportControlCSV() {
      const C = window.AlfaControl;
      const rows = C.evaluate(
        C.compactTrips(state.plan),
        C.loadCheckins(state.dateStr),
        C.getCfg(),
        C.loadJust(state.dateStr),
        getCurrentSecondsOfDay() / 60
      );
      const out = [
        ["Fecha", "Interno", "Placa", "Ruta", "Salida", "Llegada programada", "Llegada real", "Diferencia (min)", "Estado", "Min caidos", "Min adelantados", "Valor", "Justificacion"].join(";")
      ];
      rows.forEach((r) => {
        const t = r.trip;
        out.push(
          [
            state.dateStr,
            t.i,
            t.p,
            `"${t.r}"`,
            C.minToHm(t.s),
            C.minToHm(t.e),
            r.arrival ? C.minToHm(r.arrival.act) : "",
            r.final === null ? "" : r.final,
            r.status,
            r.lateMin,
            r.earlyMin,
            Math.round(r.cost),
            `"${r.justified}"`
          ].join(";")
        );
      });
      downloadCSV(`\uFEFF${out.join("\r\n")}`, `CONTROL_CAIDOS_${state.modality}_${state.dateStr}.csv`);
    },

    controlImportWhatsApp(rawText) {
      const C = window.AlfaControl;
      const W = window.AlfaWA;
      if (!C || !W) return;
      const box = document.getElementById("ctl-wa-import");
      const text = rawText !== undefined ? rawText : box ? box.value : "";
      const items = W.decodeReportLines(text);
      if (!items.length) {
        showToast("No se encontraron códigos ALFA|R|... en el texto pegado.");
        return;
      }
      let added = 0;
      let dups = 0;
      items.forEach((it) => {
        const res = C.recordPointScan(it.interno, it.code, it.idx, it.min, it.date || state.dateStr, "whatsapp");
        if (res.ok) added++;
        else if (res.dup) dups++;
      });
      if (box) box.value = "";
      showToast(`✔ Importadas ${added} lectura(s) de puntos desde WhatsApp${dups ? ` (${dups} duplicadas omitidas)` : ""}.`);
      renderAll();
    },

    // ---------- Explorador Interactivo de Rutas y Viajes Disponibles (Cambios en Tiempo Real) ----------
    setTripsFilter(field, val) {
      state[field] = val;
      if (field === "tripsSearch") {
        renderLiveTripsExplorer();
      } else {
        renderAll();
      }
    },

    inspectRouteTrips(routeId, ev) {
      if (ev) ev.stopPropagation();
      state.tripsFilterRoute = routeId;
      state.tripsFilterStatus = "ALL";
      renderAll();
      const target = document.getElementById("live-trips-explorer");
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
    },

    liveEditTrip(uid, field, val) {
      if (!uid || !val) return;
      if (!state.liveEdits.modified[uid]) state.liveEdits.modified[uid] = {};
      state.liveEdits.modified[uid][field] = val;
      saveLiveEdits();
      regeneratePlan();
      const label = field === "startHm" ? `Hora cambiada a ${val}` : field === "route" ? `Ruta cambiada a ${val}` : `Vehículo cambiado a #${val}`;
      showToast(`✔ Cambio aplicado en tiempo real: ${label}.`);
    },

    liveCancelTrip(uid) {
      if (!uid) return;
      if (state.dispatchedMap[uid]) {
        showToast("Este viaje ya fue despachado y no se puede cancelar.");
        return;
      }
      state.liveEdits.cancelled[uid] = { at: formatSecondsToHM(getCurrentSecondsOfDay()), reason: "Suspendido en vivo" };
      saveLiveEdits();
      regeneratePlan();
      showToast("🚫 Viaje suspendido del horario de hoy (puede reactivarlo cuando quiera).");
    },

    liveRestoreTrip(uid) {
      if (!uid) return;
      delete state.liveEdits.cancelled[uid];
      saveLiveEdits();
      regeneratePlan();
      showToast("♻ Viaje reactivado nuevamente en la programación en vivo.");
    },

    liveAddExtraTrip() {
      const routesCfg = window.ALFA_ROUTES_CONFIG[state.modality] || [];
      const route = state.addTripRoute || (routesCfg[0] && routesCfg[0].id) || "DIRECTO UFPS";
      const hm = state.addTripHm || formatSecondsToHM(getCurrentSecondsOfDay() + 300);
      const interno = state.addTripInterno || "AUTO";
      const uid = `EXTRA_${Date.now()}_${Math.floor(Math.random() * 900 + 100)}`;

      state.liveEdits.added.push({
        uid,
        route,
        startHm: hm,
        interno,
        hookLlano: state.modality === "AGUAS_CLARAS" && route === "AGUAS CLARAS" ? Boolean(state.addTripHookLlano) : false
      });
      saveLiveEdits();
      regeneratePlan();
      showToast(`➕ Viaje extra agregado: ${hm} · ${route} (${interno === "AUTO" ? "asignado al mejor carro libre" : "Int #" + interno}).`);
    },

    liveInjectReinforcement() {
      const rEl = document.getElementById("reinf-route");
      const sEl = document.getElementById("reinf-start");
      const eEl = document.getElementById("reinf-end");
      const fEl = document.getElementById("reinf-freq");
      if (!rEl || !sEl || !eEl || !fEl) return;

      const route = rEl.value;
      const startM = window.AlfaSchedulerEngine.hmToMin(sEl.value);
      const endM = window.AlfaSchedulerEngine.hmToMin(eEl.value);
      const step = Math.max(4, parseInt(fEl.value, 10) || 10);
      if (isNaN(startM) || isNaN(endM) || endM < startM) {
        showToast("Verifique la hora de inicio y fin del refuerzo.");
        return;
      }

      let count = 0;
      for (let m = startM; m <= endM && count < 25; m += step) {
        state.liveEdits.added.push({
          uid: `REINF_${Date.now()}_${count}`,
          route,
          startHm: window.AlfaSchedulerEngine.minToHm(m),
          interno: "AUTO",
          hookLlano: state.modality === "AGUAS_CLARAS" && route === "AGUAS CLARAS"
        });
        count++;
      }
      saveLiveEdits();
      regeneratePlan();
      showToast(`⚡ Inyectados ${count} viajes de refuerzo en ${route} (${sEl.value} a ${eEl.value} cada ${step} min).`);
    },

    liveResetAllEdits() {
      if (!confirm("¿Deshacer todos los cambios manuales en viajes (horas, cancelaciones y extras) y volver al horario base?")) return;
      state.liveEdits = { cancelled: {}, modified: {}, added: [] };
      saveLiveEdits();
      regeneratePlan();
      showToast("↩ Horario base restaurado.");
    },

    // ---------- Mapa GPS en Tiempo Real (Firebase / Traccar / Simulador Ocaña) ----------
    setGpsMode(mode) {
      if (!window.AlfaGpsTracker) return;
      window.AlfaGpsTracker.saveCfg({ mode });
      state.gpsError = "";
      pollGpsPositions(true);
    },

    saveGpsConfig() {
      if (!window.AlfaGpsTracker) return;
      const fbUrl = document.getElementById("gps-fb-url");
      const fbAuth = document.getElementById("gps-fb-auth");
      const trUrl = document.getElementById("gps-tr-url");
      const trUser = document.getElementById("gps-tr-user");
      const trPass = document.getElementById("gps-tr-pass");
      const autoGeo = document.getElementById("gps-auto-geo");
      window.AlfaGpsTracker.saveCfg({
        firebaseUrl: fbUrl ? fbUrl.value.trim() : undefined,
        firebaseAuth: fbAuth ? fbAuth.value.trim() : undefined,
        traccarUrl: trUrl ? trUrl.value.trim() : undefined,
        traccarUser: trUser ? trUser.value.trim() : undefined,
        traccarPass: trPass ? trPass.value : undefined,
        autoGeofence: autoGeo ? autoGeo.checked : true
      });
      showToast("✔ Configuración GPS guardada.");
      pollGpsPositions(true);
    },

    async testGpsFirebase() {
      if (!window.AlfaGpsTracker) return;
      this.saveGpsConfig();
      const cfg = window.AlfaGpsTracker.getCfg();
      const res = await window.AlfaGpsTracker.testFirebaseWrite(cfg);
      if (res.ok) {
        showToast("🟢 Conexión exitosa con Firebase Realtime Database. ¡Listo para recibir los 44 celulares!");
      } else {
        showToast("✖ " + (res.error || "No se pudo conectar a Firebase."));
      }
      pollGpsPositions(true);
    },

    setGpsFilter(val) {
      state.gpsFilter = val;
      renderGpsSideList();
      updateGpsMapMarkers();
    },

    setGpsSearch(val) {
      state.gpsSearch = val || "";
      renderGpsSideList();
    },

    focusGpsVehicle(interno) {
      state.gpsSelectedInterno = String(interno);
      renderGpsSideList();
      const m = gpsMarkersMap[String(interno)];
      if (m && gpsMapInstance) {
        gpsMapInstance.setView(m.getLatLng(), 16, { animate: true });
        m.openPopup();
      } else {
        showToast(`El Interno #${interno} aún no reporta señal GPS.`);
      }
    },

    centerGpsOcana() {
      if (gpsMapInstance && window.AlfaGpsTracker) {
        gpsMapInstance.setView(window.AlfaGpsTracker.OCANA_CENTER, 14, { animate: true });
      }
    },

    refreshGpsNow() {
      pollGpsPositions(true);
    },

    // ---------- Historial de Recorridos GPS (EXCLUSIVO ADMINISTRADOR EN PROGRAMA PRINCIPAL) ----------
    unlockAdminGpsHistory() {
      const inp = document.getElementById("admin-gps-pin-input");
      const entered = inp ? String(inp.value || "").trim() : "";
      const expected = getAdminGpsPin();
      if (!entered || entered !== expected) {
        showToast("✖ Clave de Administrador incorrecta.");
        if (inp) {
          inp.value = "";
          inp.focus();
        }
        return;
      }
      try { sessionStorage.setItem(ADMIN_GPS_SESS_KEY, "1"); } catch (e) {}
      showToast("🔓 Acceso de Administrador habilitado para Recorridos GPS.");
      renderAdminGpsHistoryPanel();
      this.fetchAdminGpsHistoryDate(state.adminGpsDate || state.dateStr);
    },

    lockAdminGpsHistory() {
      try { sessionStorage.removeItem(ADMIN_GPS_SESS_KEY); } catch (e) {}
      clearAdminGpsHistoryMap();
      showToast("🔒 Panel de Recorridos GPS bloqueado.");
      renderAdminGpsHistoryPanel();
    },

    changeAdminGpsPin() {
      if (!isAdminGpsUnlocked()) return;
      const nextPin = prompt("Ingrese la nueva clave de Administrador para ver Recorridos GPS (mínimo 4 caracteres):");
      if (!nextPin) return;
      const clean = String(nextPin).trim();
      if (clean.length < 4) {
        showToast("✖ La clave debe tener al menos 4 caracteres.");
        return;
      }
      try { localStorage.setItem(ADMIN_GPS_PIN_KEY, clean); } catch (e) {}
      showToast("✔ Clave de Administrador actualizada.");
    },

    async fetchAdminGpsHistoryDate(dateStr) {
      if (!isAdminGpsUnlocked() || !window.AlfaGpsTracker) return;
      const targetDate = dateStr || state.adminGpsDate || state.dateStr;
      state.adminGpsDate = targetDate;
      const cfg = window.AlfaGpsTracker.getCfg();
      if (cfg.firebaseUrl) {
        const hist = await window.AlfaGpsTracker.fetchFirebaseOfflineRoutes(cfg, targetDate);
        if (hist.ok) {
          state.gpsRouteHistoryByDate = state.gpsRouteHistoryByDate || {};
          state.gpsRouteHistoryByDate[targetDate] = {
            routes: hist.routes || {},
            checkpoints: hist.checkpoints || {}
          };
          if (targetDate === state.dateStr) {
            state.gpsRouteHistory = hist.routes || {};
            state.gpsOfflineCheckpoints = hist.checkpoints || {};
            if (cfg.autoGeofence && window.AlfaGpsTracker.ingestOfflineCheckpoints) {
              window.AlfaGpsTracker.ingestOfflineCheckpoints(state.plan, state.gpsOfflineCheckpoints, state.dateStr);
            }
          }
          showToast(`✔ Recorridos del ${targetDate} actualizados desde Firebase.`);
        } else {
          showToast("⚠ Sin respuesta de Firebase; mostrando respaldo local guardado.");
        }
      }
      renderAdminGpsHistoryPanel();
    },

    setAdminGpsInterno(interno) {
      if (!isAdminGpsUnlocked()) return;
      state.adminGpsInterno = String(interno || "");
      renderAdminGpsHistoryPanel();
      if (state.adminGpsInterno) {
        drawAdminGpsHistoryOnMap(state.adminGpsInterno, state.adminGpsDate || state.dateStr);
      } else {
        clearAdminGpsHistoryMap();
      }
    },

    setAdminGpsOnlyCp(val) {
      if (!isAdminGpsUnlocked()) return;
      state.adminGpsOnlyCp = Boolean(val);
      renderAdminGpsHistoryPanel();
    },

    drawAdminGpsHistoryNow() {
      if (!isAdminGpsUnlocked()) return;
      const interno = state.adminGpsInterno;
      if (!interno) return showToast("Seleccione un vehículo para dibujar su recorrido.");
      drawAdminGpsHistoryOnMap(interno, state.adminGpsDate || state.dateStr);
    },

    clearAdminGpsHistoryNow() {
      clearAdminGpsHistoryMap();
      showToast("🧹 Trazado histórico removido del mapa.");
    },

    exportAdminGpsHistoryCsv() {
      if (!isAdminGpsUnlocked()) return;
      const dateStr = state.adminGpsDate || state.dateStr;
      const interno = state.adminGpsInterno;
      if (!interno) return showToast("Seleccione un vehículo para exportar.");
      const data = getAdminGpsDataForDate(dateStr);
      const pts = (data.routes && data.routes[interno]) || [];
      if (!pts.length) return showToast("No hay puntos descargados para exportar.");
      const header = ["Fecha", "Interno", "Hora", "Punto_Control", "Evento_Control", "Velocidad_kmh", "Latitud", "Longitud", "Precision_m"];
      const rows = pts.map((p) => [
        dateStr,
        interno,
        p.time || new Date(p.ts || 0).toTimeString().slice(0, 8),
        `"${String(p.checkpoint || "").replace(/"/g, '""')}"`,
        p.cpHit ? "SI" : "NO",
        Number(p.speed || 0),
        p.lat,
        p.lng,
        Number(p.accuracy || 0)
      ].join(","));
      const csv = "\uFEFF" + [header.join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `recorrido_gps_int${interno}_${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`📥 Exportado CSV del Interno #${interno} (${pts.length} puntos).`);
    },

    // ---------- Control de Vencimientos (SOAT / Tecno / Mantenimiento) y Respaldo ----------
    setFleetFilter(f) {
      state.fleetFilter = f || "ALL";
      renderFleetTab();
    },

    deactivateExpiredVehicles() {
      let count = 0;
      const list = [];
      state.fleet.forEach((v) => {
        const s = getVehicleDocSummary(v);
        if (v.activo && s.hasExpiredLegal) {
          v.activo = false;
          count++;
          list.push(`#${v.interno}`);
        }
      });
      if (!count) {
        showToast("✔ Ningún vehículo activo tiene SOAT o Tecnomecánica vencidos.");
        return;
      }
      saveFleet();
      regeneratePlan();
      showToast(`⛔ Desactivados ${count} vehículo(s) con documentos vencidos (${list.join(", ")}). Tarjetas recalculadas.`);
    },

    downloadFullBackupJSON() {
      saveAutoBackup();
      const payload = buildFullBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `RESPALDO_ALFA_FLOTA_${state.dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`💾 Respaldo completo descargado (${state.fleet.length} vehículos, celulares, vencimientos y configuración).`);
      renderFleetTab();
    },

    restoreBackupFromFile(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          if (applyBackupPayload(parsed)) {
            showToast(`✔ Respaldo restaurado correctamente (${parsed.fleet.length} vehículos · fecha copia: ${parsed.savedAt || "N/A"}).`);
          } else {
            showToast("✖ El archivo seleccionado no es un respaldo válido de Alfa Transportes.");
          }
        } catch (e) {
          showToast("✖ No se pudo leer el archivo JSON de respaldo.");
        }
        inputEl.value = "";
      };
      reader.readAsText(file);
    },

    restoreAutoBackup() {
      try {
        const raw = localStorage.getItem(STORAGE_AUTO_BACKUP_KEY);
        if (!raw) {
          showToast("Aún no existe un respaldo automático guardado en este navegador.");
          return;
        }
        const parsed = JSON.parse(raw);
        if (!confirm(`¿Restaurar el último respaldo automático guardado el ${parsed.savedAt || ""}?`)) return;
        if (applyBackupPayload(parsed)) {
          showToast(`♻ Respaldo automático restaurado (${parsed.savedAt || ""}).`);
        }
      } catch (e) {
        showToast("✖ Error al restaurar el respaldo automático.");
      }
    },

    exportFleetDocsExcel() {
      const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const cellStyle = (st) =>
        st === "EXPIRED"
          ? "background-color:#fee2e2;color:#991b1b;font-weight:bold;"
          : st === "SOON"
          ? "background-color:#fef3c7;color:#92400e;font-weight:bold;"
          : st === "OK"
          ? "background-color:#dcfce7;color:#166534;"
          : "background-color:#f8fafc;color:#64748b;";

      const rows = state.fleet
        .map((v) => {
          const d = getVehicleDocSummary(v);
          return `<tr style="height:19pt;">
            <td style="text-align:center;font-weight:bold;border:0.5pt solid #cbd5e1;">#${esc(v.interno)}</td>
            <td style="text-align:center;font-weight:bold;border:0.5pt solid #cbd5e1;">${esc(v.placa)}</td>
            <td style="border:0.5pt solid #cbd5e1;padding-left:4pt;">${esc(v.conductor)}</td>
            <td style="text-align:center;border:0.5pt solid #cbd5e1;mso-number-format:'\\@';">${esc(v.telefono || "")}</td>
            <td style="text-align:center;border:0.5pt solid #cbd5e1;">${v.activo ? "ACTIVO" : "TALLER / RECESO"}</td>
            <td style="text-align:center;border:0.5pt solid #cbd5e1;${cellStyle(d.soat.state)}">${esc(v.soatExp || "—")} (${esc(d.soat.label)})</td>
            <td style="text-align:center;border:0.5pt solid #cbd5e1;${cellStyle(d.tecno.state)}">${esc(v.tecnoExp || "—")} (${esc(d.tecno.label)})</td>
            <td style="text-align:center;border:0.5pt solid #cbd5e1;${cellStyle(d.mant.state)}">${esc(v.mantExp || "—")} (${esc(d.mant.label)})</td>
          </tr>`;
        })
        .join("\n");

      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{font-family:Calibri,Arial,sans-serif;}table{border-collapse:collapse;}</style></head><body>
        <table>
          <tr style="height:26pt;"><td colspan="8" style="background-color:#0f172a;color:#fff;font-size:12pt;font-weight:bold;text-align:center;border:1.5pt solid #0f172a;">ALFA TRANSPORTES S.A. &middot; CONTROL DE VENCIMIENTOS FLOTA (${esc(state.dateStr)})</td></tr>
          <tr style="height:20pt;background-color:#1e3a8a;color:#fff;font-weight:bold;text-align:center;">
            <td style="border:0.5pt solid #0f172a;width:60pt;">Interno</td>
            <td style="border:0.5pt solid #0f172a;width:72pt;">Placa</td>
            <td style="border:0.5pt solid #0f172a;width:165pt;">Conductor / Propietario</td>
            <td style="border:0.5pt solid #0f172a;width:90pt;">Celular</td>
            <td style="border:0.5pt solid #0f172a;width:85pt;">Estado</td>
            <td style="border:0.5pt solid #0f172a;width:125pt;">SOAT</td>
            <td style="border:0.5pt solid #0f172a;width:125pt;">Tecnomecánica</td>
            <td style="border:0.5pt solid #0f172a;width:125pt;">Mantenimiento</td>
          </tr>
          ${rows}
        </table></body></html>`;

      downloadExcelHTML(html, `VENCIMIENTOS_FLOTA_ALFA_${state.dateStr}.xls`);
      showToast("📊 Excel de vencimientos (SOAT / Tecno / Mantenimiento) descargado.");
    }
  };

  function downloadCSV(content, filename) {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function downloadExcelHTML(htmlContent, filename) {
    const blob = new Blob(["\uFEFF", htmlContent], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function updatePreviewFromSelection() {
    if (!state.plan) return;
    if (state.previewMode === "CARD") {
      const card = state.plan.cards.find((c) => c.cardId === state.selectedCardId) || state.plan.cards[0];
      if (card) {
        state.previewHtml = window.AlfaTirillaPrinter.renderFullCardTicketHTML(card, {
          dateStr: state.dateStr,
          modalityLabel: getModalityLabel(),
          shiftLabel: getShiftLabel()
        });
      }
    } else {
      const trip =
        state.plan.dispatches.find((d) => d.uid === state.selectedTripUid) || state.plan.dispatches[0];
      if (trip) {
        const rec = state.dispatchedMap[trip.uid];
        state.previewHtml = window.AlfaTirillaPrinter.renderTripTicketHTML(trip, {
          dateStr: state.dateStr,
          modalityLabel: getModalityLabel(),
          ticketNo: rec ? rec.ticketNo : state.ticketSeq,
          dispatchedAt: rec ? rec.dispatchedHm : trip.startHm
        });
      }
    }
  }

  // Renderizado completo de las vistas
  function renderAll() {
    // Actualizar botones de pestañas
    document.querySelectorAll("[data-tab-btn]").forEach((btn) => {
      const t = btn.getAttribute("data-tab-btn");
      const active = t === state.activeTab;
      btn.className = active
        ? "px-4 py-2.5 rounded-xl font-bold text-sm bg-blue-600 text-white shadow-lg shadow-blue-600/30 flex items-center gap-2 transition"
        : "px-4 py-2.5 rounded-xl font-semibold text-sm bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2 transition";
    });

    document.querySelectorAll("[data-tab-panel]").forEach((panel) => {
      panel.classList.toggle("hidden", panel.getAttribute("data-tab-panel") !== state.activeTab);
    });

    // Estado en barra superior
    const agentBadge = document.getElementById("header-agent-pill");
    if (agentBadge) {
      agentBadge.innerHTML = state.agentRunning
        ? `<span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
           <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 -ml-2.5"></span>
           <span>AGENTE ACTIVO (PILOTO AUTOMÁTICO)</span>`
        : `<span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
           <span>AGENTE EN ESPERA</span>`;
      agentBadge.className = state.agentRunning
        ? "px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-2 cursor-pointer"
        : "px-3.5 py-1.5 rounded-full text-xs font-bold bg-slate-800 text-amber-300 border border-amber-500/30 flex items-center gap-2 cursor-pointer";
    }

    renderSummaryKPIs();
    if (state.activeTab === "config") renderConfigTab();
    if (state.activeTab === "agent") renderAgentTab();
    if (state.activeTab === "incidents") renderIncidentsTab();
    if (state.activeTab === "control") renderControlTab();
    if (state.activeTab === "whatsapp") renderWhatsAppTab();
    if (state.activeTab === "printer") renderPrinterTab();
    if (state.activeTab === "cards") renderCardsTab();
    if (state.activeTab === "fleet") renderFleetTab();
    if (state.activeTab === "gps") renderGpsTab();
    broadcastLiveState();
  }

  function renderSummaryKPIs() {
    const el = document.getElementById("top-kpi-strip");
    if (!el || !state.plan) return;
    const a = state.plan.audit;
    const dispatchedCount = Object.keys(state.dispatchedMap).length;
    el.innerHTML = `
      <div class="bg-slate-800/70 border border-slate-700/70 rounded-xl px-4 py-2.5 flex items-center justify-between">
        <div>
          <div class="text-[11px] uppercase text-slate-400 font-semibold">Modalidad / Jornada</div>
          <div class="text-sm font-extrabold text-white">${getModalityLabel()} · ${state.shiftType === "LV" ? "L-V" : state.shiftType === "SAB_MANANA" ? "Sáb Mañana" : state.shiftType === "SAB_TARDE" ? "Sáb Tarde" : "Custom"}</div>
        </div>
        <span class="text-xs font-bold px-2 py-1 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">${state.dateStr}</span>
      </div>

      <div class="bg-slate-800/70 border border-slate-700/70 rounded-xl px-4 py-2.5 flex items-center justify-between">
        <div>
          <div class="text-[11px] uppercase text-slate-400 font-semibold">Vehículos Hoy</div>
          <div class="text-lg font-extrabold text-emerald-400">${state.plan.numBuses} <span class="text-xs font-normal text-slate-400">/ ${state.fleet.length} flota</span></div>
        </div>
        <div class="text-right text-xs text-slate-300">
          <div>${a.minTrips}–${a.maxTrips} vueltas/bus</div>
          <div class="text-[11px] text-slate-400">Desc prom: ${a.avgRest}m</div>
        </div>
      </div>

      <div class="bg-slate-800/70 border border-slate-700/70 rounded-xl px-4 py-2.5 flex items-center justify-between">
        <div>
          <div class="text-[11px] uppercase text-slate-400 font-semibold">Salidas Programadas</div>
          <div class="text-lg font-extrabold text-cyan-300">${a.totalAssigned} <span class="text-xs font-normal text-slate-400">viajes</span></div>
        </div>
        <div class="text-right">
          <div class="text-xs font-bold text-amber-300">${dispatchedCount} despachados</div>
          <div class="text-[11px] text-slate-400">Tirilla #${String(state.ticketSeq).padStart(4, "0")}</div>
        </div>
      </div>

      <div class="bg-slate-800/70 border ${a.isClean ? "border-emerald-500/40" : "border-rose-500/40"} rounded-xl px-4 py-2.5 flex items-center justify-between">
        <div>
          <div class="text-[11px] uppercase text-slate-400 font-semibold">Auditoría de Reglas</div>
          <div class="text-sm font-extrabold ${a.isClean ? "text-emerald-400" : "text-rose-400"}">
            ${a.isClean ? "✔ 100% CUMPLIDAS" : `⚠ ${a.overlaps + a.consecViolations} alertas`}
          </div>
        </div>
        <span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
          ${
            a.source === "MASTER_OFICIAL_44" || a.source === "MASTER_OFICIAL_SAB_44"
              ? "Tarjeta Maestra 44"
              : a.source === "DYNAMIC_CUSTOM_PARAMS"
              ? "Recálculo IA (Tiempos Custom)"
              : "Motor Dinámico IA"
          }
        </span>
      </div>
    `;
  }

  function renderConfigTab() {
    const container = document.getElementById("panel-config-content");
    if (!container || !state.plan) return;

    const activeCount = state.fleet.filter((v) => v.activo).length;
    const routesConfig = window.ALFA_ROUTES_CONFIG[state.modality] || [];
    const enabledSet = new Set(state.enabledRoutesByMod[state.modality] || []);
    const a = state.plan.audit;

    const eng = window.AlfaSchedulerEngine;
    const anyCustomParam = Object.keys(state.routeOverrides || {}).length > 0 || state.minRestMinutes > 0;

    const routesCardsHtml = routesConfig
      .map((rc) => {
        const isOn = enabledSet.has(rc.id);
        const countToday = a.routeCounts[rc.id] || 0;
        const defaultDur = eng.DURATIONS[rc.id] || rc.duration;
        const defaultFreq = eng.DEFAULT_FREQS[rc.id] || 15;
        const effDur = eng.getEffectiveDuration(rc.id, state.routeOverrides);
        const effFreq = eng.getEffectiveFreq(rc.id, state.routeOverrides);
        const durChanged = effDur !== defaultDur;
        const freqChanged = effFreq !== defaultFreq;
        const isCustom = durChanged || freqChanged;

        return `
        <div onclick="AlfaApp.toggleRoute('${rc.id}')"
             class="cursor-pointer rounded-xl p-3.5 border transition ${
               isOn
                 ? isCustom
                   ? "bg-slate-800/95 border-amber-400/60 shadow-md"
                   : "bg-slate-800/90 border-blue-500/50 shadow-md"
                 : "bg-slate-900/50 border-slate-800 opacity-60 hover:opacity-90"
             }">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3">
              <div class="w-4 h-4 rounded mt-1 shrink-0 flex items-center justify-center border ${
                isOn ? "bg-blue-500 border-blue-400 text-white" : "border-slate-600 bg-slate-900"
              }">
                ${isOn ? "✓" : ""}
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full" style="background:${rc.color}"></span>
                  <span class="font-bold text-sm text-white">${rc.name}</span>
                  ${
                    isCustom
                      ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">⚡ Recalculado</span>`
                      : ""
                  }
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5">${rc.freqDesc}</div>
              </div>
            </div>
            <div class="text-right shrink-0 flex items-center gap-1.5">
              ${
                isOn
                  ? `<button onclick="AlfaApp.inspectRouteTrips('${rc.id}', event)"
                             class="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-300 border border-emerald-500/30 transition"
                             title="Ver y editar los viajes disponibles de esta ruta">
                       ${countToday} salidas · Editar ▾
                     </button>`
                  : `<span class="inline-block text-xs font-extrabold px-2 py-1 rounded-lg bg-slate-800 text-slate-500">OFF</span>`
              }
            </div>
          </div>

          ${
            isOn
              ? `<div onclick="event.stopPropagation()" class="mt-2.5 pt-2.5 border-t border-slate-700/70 flex flex-wrap items-center gap-3 text-xs">
                   <label class="flex items-center gap-1.5 text-slate-300">
                     <span class="text-[11px] text-slate-400 font-semibold">Duración:</span>
                     <input type="number" min="15" max="180" step="1" value="${effDur}"
                            onchange="AlfaApp.setRouteParam('${rc.id}', 'duration', this.value)"
                            class="w-16 bg-slate-950 border ${
                              durChanged ? "border-amber-400 text-amber-300" : "border-slate-700 text-white"
                            } rounded-lg px-2 py-1 text-center font-bold focus:outline-none focus:border-blue-400">
                     <span class="text-[11px] text-slate-500">min${durChanged ? ` (of. ${defaultDur})` : ""}</span>
                   </label>

                   <label class="flex items-center gap-1.5 text-slate-300">
                     <span class="text-[11px] text-slate-400 font-semibold">Frecuencia:</span>
                     <input type="number" min="2" max="120" step="1" value="${effFreq}"
                            onchange="AlfaApp.setRouteParam('${rc.id}', 'freq', this.value)"
                            class="w-16 bg-slate-950 border ${
                              freqChanged ? "border-amber-400 text-amber-300" : "border-slate-700 text-white"
                            } rounded-lg px-2 py-1 text-center font-bold focus:outline-none focus:border-blue-400">
                     <span class="text-[11px] text-slate-500">min${freqChanged ? ` (of. ${defaultFreq})` : ""}</span>
                   </label>
                 </div>`
              : ""
          }
        </div>
      `;
      })
      .join("");

    const activeBusesPreview = state.plan.cards
      .slice(0, 12)
      .map(
        (c) =>
          `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs">
             <strong class="text-blue-400">${c.cardId}:</strong>
             <span class="text-white font-bold">#${c.vehicle.interno}</span>
             <span class="text-slate-400">(${c.trips[0] ? c.trips[0].startHm : "--"})</span>
           </span>`
      )
      .join("");

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Columna Izquierda: Modalidad, Jornada y Número de Vehículos -->
        <div class="lg:col-span-6 space-y-6">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <h3 class="text-base font-extrabold text-white mb-4 flex items-center gap-2">
              <span class="w-6 h-6 rounded-md bg-blue-600 text-white text-xs flex items-center justify-center">1</span>
              Fecha, Modalidad Principal y Jornada
            </h3>

            <div class="mb-4">
              <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Fecha Operativa</label>
              <input type="date" value="${state.dateStr}" onchange="AlfaApp.setDate(this.value)"
                     class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white font-semibold focus:outline-none focus:border-blue-500">
            </div>

            <label class="block text-xs font-bold uppercase text-slate-400 mb-2">Modalidad de Rutas del Día</label>
            <div class="grid grid-cols-2 gap-3 mb-5">
              <button onclick="AlfaApp.setModality('DIRECTOS')"
                      class="p-4 rounded-xl border text-left transition ${
                        state.modality === "DIRECTOS"
                          ? "bg-blue-600/25 border-blue-400 ring-2 ring-blue-500/30"
                          : "bg-slate-900/70 border-slate-700 hover:bg-slate-800"
                      }">
                <div class="font-extrabold text-white text-base">DIRECTOS</div>
                <div class="text-xs text-slate-300 mt-1">UFPS · Ermita · Nueva España · Hatillo · Circunvalar</div>
              </button>

              <button onclick="AlfaApp.setModality('AGUAS_CLARAS')"
                      class="p-4 rounded-xl border text-left transition ${
                        state.modality === "AGUAS_CLARAS"
                          ? "bg-cyan-600/25 border-cyan-400 ring-2 ring-cyan-500/30"
                          : "bg-slate-900/70 border-slate-700 hover:bg-slate-800"
                      }">
                <div class="font-extrabold text-white text-base">AGUAS CLARAS</div>
                <div class="text-xs text-slate-300 mt-1">Juan XXIII · Dúo Aguas Claras + Llano · N. España · Hatillo</div>
              </button>
            </div>

            <label class="block text-xs font-bold uppercase text-slate-400 mb-2">Jornada / Esquema Horario</label>
            <div class="grid grid-cols-2 gap-2.5">
              <button onclick="AlfaApp.setShiftType('LV')"
                      class="p-3 rounded-xl border text-left text-xs font-bold transition ${
                        state.shiftType === "LV"
                          ? "bg-emerald-600/25 border-emerald-400 text-emerald-200"
                          : "bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }">
                <div>Lunes a Viernes</div>
                <div class="text-[11px] font-normal text-slate-400 mt-0.5">Día Completo (05:12 - Cierre)</div>
              </button>

              <button onclick="AlfaApp.setShiftType('SAB_MANANA')"
                      class="p-3 rounded-xl border text-left text-xs font-bold transition ${
                        state.shiftType === "SAB_MANANA"
                          ? "bg-amber-600/25 border-amber-400 text-amber-200"
                          : "bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }">
                <div>Sábado Mañana</div>
                <div class="text-[11px] font-normal text-slate-400 mt-0.5">Corte exacto 05:00 - 13:34</div>
              </button>

              <button onclick="AlfaApp.setShiftType('SAB_TARDE')"
                      class="p-3 rounded-xl border text-left text-xs font-bold transition ${
                        state.shiftType === "SAB_TARDE"
                          ? "bg-purple-600/25 border-purple-400 text-purple-200"
                          : "bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }">
                <div>Sábado Tarde</div>
                <div class="text-[11px] font-normal text-slate-400 mt-0.5">Flexible 13:35 - Cierre (25/20/15)</div>
              </button>

              <button onclick="AlfaApp.setShiftType('PERSONALIZADO')"
                      class="p-3 rounded-xl border text-left text-xs font-bold transition ${
                        state.shiftType === "PERSONALIZADO"
                          ? "bg-pink-600/25 border-pink-400 text-pink-200"
                          : "bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }">
                <div>Franja Personalizada</div>
                <div class="text-[11px] font-normal text-slate-400 mt-0.5">Definir inicio y fin manual</div>
              </button>
            </div>

            ${
              state.shiftType === "PERSONALIZADO"
                ? `<div class="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-700">
                     <div>
                       <label class="text-[11px] text-slate-400 font-semibold">Hora Inicio</label>
                       <input type="time" value="${state.customStart}" onchange="AlfaApp.setCustomWindow(this.value, null)"
                              class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white">
                     </div>
                     <div>
                       <label class="text-[11px] text-slate-400 font-semibold">Hora Corte</label>
                       <input type="time" value="${state.customEnd}" onchange="AlfaApp.setCustomWindow(null, this.value)"
                              class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white">
                     </div>
                   </div>`
                : ""
            }
          </div>

          <!-- Selector de Número de Vehículos y Rotación -->
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <div class="flex items-center justify-between mb-3">
              <h3 class="text-base font-extrabold text-white flex items-center gap-2">
                <span class="w-6 h-6 rounded-md bg-emerald-600 text-white text-xs flex items-center justify-center">2</span>
                Número de Vehículos para el Día
              </h3>
              <span class="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                Activos: ${activeCount} vehículos
              </span>
            </div>

            <div class="flex items-center gap-3 mb-4">
              <input type="range" min="5" max="${state.fleet.length}" value="${activeCount}"
                     oninput="document.getElementById('veh-num-input').value=this.value"
                     onchange="AlfaApp.setActiveCount(this.value)"
                     class="flex-1 accent-emerald-500 cursor-pointer">
              <input id="veh-num-input" type="number" min="1" max="${state.fleet.length}" value="${activeCount}"
                     onchange="AlfaApp.setActiveCount(this.value)"
                     class="w-20 bg-slate-900 border border-slate-600 rounded-xl px-3 py-2 text-center text-lg font-extrabold text-white">
            </div>

            <div class="flex flex-wrap gap-2 mb-4">
              ${[
                { n: 44, lbl: "44 (Flota Completa)" },
                { n: 40, lbl: "40 (Sáb / Agua Virgen)" },
                { n: 36, lbl: "36 Carros" },
                { n: 25, lbl: "25 (Tarde 1)" },
                { n: 20, lbl: "20 (Tarde 2)" },
                { n: 15, lbl: "15 (Tarde 3)" }
              ]
                .map(
                  (p) => `
                <button onclick="AlfaApp.setActiveCount(${p.n})"
                        class="px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                          activeCount === p.n
                            ? "bg-emerald-600 text-white border-emerald-400"
                            : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700"
                        }">
                  ${p.lbl}
                </button>`
                )
                .join("")}
            </div>

            <!-- Tiempo de Espera Mínimo entre Viajes -->
            <div class="border-t border-slate-700/80 pt-4 mb-4">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label class="text-xs font-bold uppercase text-slate-300 flex items-center gap-1.5">
                  <span>⏱ Tiempo de Espera entre Viajes (min)</span>
                  ${
                    state.minRestMinutes > 0
                      ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">Mín ${state.minRestMinutes}m</span>`
                      : `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">Auto</span>`
                  }
                </label>
                <span class="text-[11px] text-slate-400">
                  Mín real: <strong class="text-cyan-300">${a.minRestObserved ?? 0} min</strong> · Prom: <strong class="text-emerald-300">${a.avgRest} min</strong>
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <div class="flex items-center gap-1.5">
                  <input type="number" min="0" max="60" step="1" value="${state.minRestMinutes}"
                         onchange="AlfaApp.setMinRest(this.value)"
                         class="w-20 bg-slate-900 border ${
                           state.minRestMinutes > 0 ? "border-amber-400 text-amber-300" : "border-slate-600 text-white"
                         } rounded-xl px-2.5 py-1.5 text-center text-sm font-extrabold focus:outline-none focus:border-blue-400">
                  <span class="text-xs text-slate-400">min</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${[
                    { v: 0, lbl: "Auto" },
                    { v: 10, lbl: "10m" },
                    { v: 15, lbl: "15m" },
                    { v: 20, lbl: "20m" },
                    { v: 25, lbl: "25m" },
                    { v: 30, lbl: "30m" }
                  ]
                    .map(
                      (p) => `
                    <button onclick="AlfaApp.setMinRest(${p.v})"
                            class="px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                              state.minRestMinutes === p.v
                                ? "bg-amber-500/30 text-amber-200 border-amber-400"
                                : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700"
                            }">
                      ${p.lbl}
                    </button>`
                    )
                    .join("")}
                </div>
              </div>
              ${
                a.unassignedCount > 0
                  ? `<div class="mt-2 text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                       ⚠ Con ${state.minRestMinutes} min de espera mínima y ${activeCount} carros quedaron <strong>${a.unassignedCount} viaje(s)</strong> sin vehículo disponible. Reduzca la espera o sume vehículos.
                     </div>`
                  : ""
              }
            </div>

            <div class="border-t border-slate-700/80 pt-4">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span class="text-xs font-bold uppercase text-slate-400">Rotación Diaria de Internos (D1 → D${activeCount})</span>
                <div class="flex gap-1.5">
                  <button onclick="AlfaApp.rotateFleet(-1)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700">◄ Rotar -1</button>
                  <button onclick="AlfaApp.rotateFleet(1)" class="px-2.5 py-1 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-xs font-bold text-blue-200 border border-blue-500/40">Rotar Día +1 ►</button>
                  <button onclick="AlfaApp.resetFleetOrder()" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 text-xs text-slate-400 border border-slate-700">502→566</button>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-slate-950/60 rounded-xl border border-slate-800">
                ${activeBusesPreview}
                ${
                  state.plan.cards.length > 12
                    ? `<button onclick="AlfaApp.switchTab('fleet')" class="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-blue-300 font-semibold hover:underline">Ver los ${state.plan.cards.length} vehículos...</button>`
                    : ""
                }
              </div>
            </div>
          </div>
        </div>

        <!-- Columna Derecha: Rutas Disponibles y Auditoría Operativa -->
        <div class="lg:col-span-6 space-y-6">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 class="text-base font-extrabold text-white flex items-center gap-2">
                <span class="w-6 h-6 rounded-md bg-indigo-600 text-white text-xs flex items-center justify-center">3</span>
                Rutas, Duración y Frecuencia (${getModalityLabel()})
              </h3>
              ${
                anyCustomParam
                  ? `<button onclick="AlfaApp.resetRouteParams()"
                             class="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/40 transition">
                       ↩ Restablecer Tiempos Oficiales
                     </button>`
                  : `<span class="text-xs text-slate-400">Edite duración/frecuencia para recalcular</span>`
              }
            </div>
            <div class="space-y-2.5">
              ${routesCardsHtml}
            </div>
          </div>

          <!-- Tarjeta de Validación de Directrices Operativas -->
          <div class="bg-gradient-to-br from-slate-800/90 to-slate-900 border border-emerald-500/30 rounded-2xl p-5">
            <h3 class="text-sm font-extrabold uppercase tracking-wider text-emerald-400 mb-3">
              Certificación de Directrices y Reglas Operativas
            </h3>
            <div class="grid grid-cols-2 gap-3 text-xs mb-4">
              <div class="bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div class="text-slate-400">Solapamientos de Horario</div>
                <div class="text-base font-extrabold text-emerald-400 mt-0.5">${a.overlaps} (Cero Cruces)</div>
              </div>
              <div class="bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div class="text-slate-400">Bloqueos Anti-Consecutivos</div>
                <div class="text-base font-extrabold text-emerald-400 mt-0.5">${a.consecViolations === 0 ? "100% Respetados" : `${a.consecViolations} alertas`}</div>
              </div>
              <div class="bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div class="text-slate-400">${state.modality === "DIRECTOS" ? "Equidad Nueva España / Ermita" : "Enganche Dúo Aguas Claras → Llano"}</div>
                <div class="text-base font-extrabold text-cyan-300 mt-0.5">
                  ${
                    state.modality === "DIRECTOS"
                      ? `${a.busesWithNE}/${a.totalBuses} NE · ${a.busesWithErmita}/${a.totalBuses} Erm`
                      : `${a.duoIntactCount}/${a.totalAC} enganches (+102m)`
                  }
                </div>
              </div>
              <div class="bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div class="text-slate-400">Viajes Asignados / Sin Cupo</div>
                <div class="text-base font-extrabold text-white mt-0.5">
                  ${a.totalAssigned} asig. ${a.unassignedCount > 0 ? `<span class="text-amber-400 text-xs">(${a.unassignedCount} omitidos por flota reducida)</span>` : '<span class="text-emerald-400 text-xs">(100%)</span>'}
                </div>
              </div>
            </div>

            <div class="flex flex-wrap gap-3">
              <button onclick="AlfaApp.switchTab('agent'); if(!${state.agentRunning}) AlfaApp.toggleAgentRunning();"
                      class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold py-3 px-4 rounded-xl shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-2 text-sm">
                <span>▶ ACTIVAR AGENTE AUTOMÁTICO E IR A CONSOLA</span>
              </button>
              <button onclick="AlfaApp.printAllCardsBatch80mm(false)"
                      class="bg-slate-700 hover:bg-slate-600 text-white font-bold py-3 px-4 rounded-xl transition text-xs">
                🖨 Imprimir ${state.plan.numBuses} Tarjetas (80mm)
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- SECCIÓN INTERACTIVA: RUTAS Y VIAJES DISPONIBLES DEL DÍA (CAMBIOS EN TIEMPO REAL) -->
      <div id="live-trips-explorer" class="mt-6"></div>
    `;

    renderLiveTripsExplorer();
  }

  function renderLiveTripsExplorer() {
    const el = document.getElementById("live-trips-explorer");
    if (!el || !state.plan) return;

    const routesConfig = window.ALFA_ROUTES_CONFIG[state.modality] || [];
    const activeRouteIds = routesConfig.map((r) => r.id);
    if (!state.addTripRoute || !activeRouteIds.includes(state.addTripRoute)) {
      state.addTripRoute = activeRouteIds[0] || "DIRECTO UFPS";
    }
    if (!state.addTripHm) {
      state.addTripHm = formatSecondsToHM(getCurrentSecondsOfDay() + 300);
    }

    const secNow = getCurrentSecondsOfDay();
    const minNow = secNow / 60;
    const activeTrips = state.plan.dispatches || [];
    const cancelledTrips = state.plan.cancelledTrips || [];
    const totalEdits = state.plan.liveEditsCount || 0;

    // Construir lista combinada según filtro de estado
    let list = [];
    if (state.tripsFilterStatus === "CANCELLED") {
      list = cancelledTrips.slice();
    } else if (state.tripsFilterStatus === "AVAILABLE") {
      list = activeTrips.filter((t) => !state.dispatchedMap[t.uid]);
    } else if (state.tripsFilterStatus === "EDITED") {
      list = [...activeTrips.filter((t) => t.isModifiedLive || t.isCustomAdded), ...cancelledTrips];
    } else {
      list = [...activeTrips, ...cancelledTrips];
    }

    // Filtro por Ruta
    if (state.tripsFilterRoute !== "ALL") {
      list = list.filter((t) => t.route === state.tripsFilterRoute);
    }

    // Filtro por Franja Horaria
    if (state.tripsFilterBlock === "MANANA") {
      list = list.filter((t) => t.startMin < 12 * 60);
    } else if (state.tripsFilterBlock === "MEDIODIA") {
      list = list.filter((t) => t.startMin >= 12 * 60 && t.startMin < 15 * 60);
    } else if (state.tripsFilterBlock === "TARDE") {
      list = list.filter((t) => t.startMin >= 15 * 60);
    }

    // Buscador rápido (hora, interno, placa o ruta)
    const q = (state.tripsSearch || "").trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.startHm.includes(q) ||
          String(t.interno).toLowerCase().includes(q) ||
          String(t.placa).toLowerCase().includes(q) ||
          String(t.cardId).toLowerCase().includes(q) ||
          String(t.route).toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => a.startMin - b.startMin || String(a.interno).localeCompare(String(b.interno)));

    // Píldoras de filtro por ruta
    const routePills = [
      `<button onclick="AlfaApp.setTripsFilter('tripsFilterRoute', 'ALL')"
               class="px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                 state.tripsFilterRoute === "ALL"
                   ? "bg-blue-600 text-white border-blue-400"
                   : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
               }">Todas (${activeTrips.length})</button>`,
      ...routesConfig.map((rc) => {
        const cnt = state.plan.audit.routeCounts[rc.id] || 0;
        const sel = state.tripsFilterRoute === rc.id;
        return `<button onclick="AlfaApp.setTripsFilter('tripsFilterRoute', '${rc.id}')"
                        class="px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                          sel
                            ? "bg-slate-700 text-white border-white/50 ring-2 ring-blue-500/30"
                            : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
                        }">
                  <span class="w-2 h-2 rounded-full" style="background:${rc.color}"></span>
                  ${rc.id} (${cnt})
                </button>`;
      })
    ].join("");

    // Opciones de vehículo para el formulario de Agregar Viaje Extra
    const addVehOptions = [
      `<option value="AUTO" ${state.addTripInterno === "AUTO" ? "selected" : ""}>⚡ Automático (Mejor carro libre)</option>`,
      ...state.plan.cards
        .filter((c) => !c.isBrokenDown)
        .map(
          (c) =>
            `<option value="${c.vehicle.interno}" ${
              String(state.addTripInterno) === String(c.vehicle.interno) ? "selected" : ""
            }>#${c.vehicle.interno} (${c.cardId} · ${c.vehicle.placa}) · ${c.trips.length} vueltas</option>`
        )
    ].join("");

    // Filas interactivas de la tabla (mostramos hasta 160 para fluidez instantánea)
    const rowsHtml = list
      .slice(0, 160)
      .map((t) => {
        const isDisp = Boolean(state.dispatchedMap[t.uid]);
        const isCanc = Boolean(t.isCancelled);
        const isRunning = !isCanc && minNow >= t.startMin && minNow < t.endMin;

        const statusBadge = isCanc
          ? `<span class="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300 text-[10px] font-extrabold">CANCELADO</span>`
          : isDisp
          ? `<span class="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold">✔ DESPACHADO</span>`
          : isRunning
          ? `<span class="px-2 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-300 text-[10px] font-extrabold">EN RUTA</span>`
          : `<span class="px-2 py-0.5 rounded-lg bg-blue-500/20 text-blue-300 text-[10px] font-bold">DISPONIBLE</span>`;

        const extraTag = t.isCustomAdded
          ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black">EXTRA</span>`
          : t.isModifiedLive
          ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-black">EDITADO</span>`
          : "";

        // Selector rápido de vehículos con marca ✔ para los libres sin cruce
        const vehOpts =
          !isCanc && !isDisp && window.AlfaLiveTrips
            ? window.AlfaLiveTrips.getVehicleOptionsForSlot(state.plan, t.route, t.startHm, t.uid)
                .map(
                  (v) =>
                    `<option value="${v.interno}" ${
                      String(v.interno) === String(t.interno) ? "selected" : ""
                    }>${v.ok ? "✔ " : "⚠ "}#${v.interno} (${v.cardId}) ${v.ok ? "Libre" : v.reason}</option>`
                )
                .join("")
            : `<option value="${t.interno}">#${t.interno} (${t.cardId})</option>`;

        const routeOpts = routesConfig
          .map(
            (rc) =>
              `<option value="${rc.id}" ${rc.id === t.route ? "selected" : ""}>${rc.id}</option>`
          )
          .join("");

        return `
        <tr class="border-b border-slate-800/80 text-xs ${
          isCanc ? "opacity-55 bg-rose-950/20" : t.isCustomAdded ? "bg-amber-500/5" : "hover:bg-slate-800/40"
        }">
          <td class="p-2">
            ${
              isCanc || isDisp
                ? `<span class="font-mono font-black text-white">${t.startHm}</span>`
                : `<input type="time" value="${t.startHm}" onchange="AlfaApp.liveEditTrip('${t.uid}','startHm',this.value)"
                          class="bg-slate-950 border border-slate-700 hover:border-blue-400 rounded-lg px-2 py-1 font-mono font-extrabold text-white text-xs">`
            }
          </td>
          <td class="p-2">
            ${
              isCanc || isDisp
                ? `<span class="font-extrabold" style="color:${t.color}">${t.route}</span>`
                : `<select onchange="AlfaApp.liveEditTrip('${t.uid}','route',this.value)"
                           style="color:${t.color}"
                           class="bg-slate-950 border border-slate-700 hover:border-blue-400 rounded-lg px-2 py-1 font-extrabold text-xs">
                     ${routeOpts}
                   </select>`
            }
            ${extraTag}
          </td>
          <td class="p-2 font-mono text-slate-400">${t.endHm} <span class="text-[10px]">(${t.duration}m)</span></td>
          <td class="p-2">
            ${
              isCanc || isDisp
                ? `<span class="font-black text-emerald-400">#${t.interno}</span> <span class="text-slate-400">(${t.cardId} · ${t.placa})</span>`
                : `<select onchange="AlfaApp.liveEditTrip('${t.uid}','targetInterno',this.value)"
                           class="bg-slate-950 border border-slate-700 hover:border-emerald-400 rounded-lg px-2 py-1 text-emerald-300 font-bold text-xs max-w-[200px]">
                     ${vehOpts}
                   </select>`
            }
          </td>
          <td class="p-2">${statusBadge}</td>
          <td class="p-2 text-right whitespace-nowrap space-x-1">
            ${
              isCanc
                ? `<button onclick="AlfaApp.liveRestoreTrip('${t.uid}')"
                           class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]">
                     ♻ Reactivar
                   </button>`
                : !isDisp
                ? `<button onclick="AlfaApp.manualDispatchTrip('${t.uid}', true)" title="Despachar e imprimir tirilla 80mm ahora"
                           class="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px]">
                     ⚡ 🖨
                   </button>
                   <button onclick="AlfaApp.liveCancelTrip('${t.uid}')" title="Cancelar / suspender esta salida"
                           class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white font-bold text-[11px]">
                     🚫
                   </button>`
                : `<button onclick="AlfaApp.reprintTrip('${t.uid}', false)" title="Reimprimir tirilla"
                           class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]">
                     🖨
                   </button>`
            }
          </td>
        </tr>`;
      })
      .join("");

    el.innerHTML = `
      <div class="bg-slate-800/60 border border-blue-500/40 rounded-2xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <span class="w-6 h-6 rounded-md bg-cyan-600 text-white text-xs font-black flex items-center justify-center">4</span>
              <h3 class="text-base md:text-lg font-black text-white">Viajes Disponibles del Día — Edición Interactiva en Tiempo Real</h3>
              ${
                totalEdits > 0
                  ? `<span class="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 text-xs font-extrabold">${totalEdits} cambio(s) en vivo</span>`
                  : ""
              }
            </div>
            <p class="text-xs text-slate-400 mt-0.5">
              Cambie directamente la hora, la ruta o el vehículo en cualquier fila, suspenda una salida o inyecte viajes extra; todo se actualiza al instante en Consola, Tirillas 80mm y Pantalla TV.
            </p>
          </div>
          ${
            totalEdits > 0
              ? `<button onclick="AlfaApp.liveResetAllEdits()" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-700 text-xs font-bold text-slate-200 border border-slate-700 transition">↩ Restaurar Horario Base</button>`
              : ""
          }
        </div>

        <!-- Barra de Inyección Rápida de Viaje Extra + Refuerzo por Franja -->
        <div class="bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5 space-y-3">
          <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div class="md:col-span-3">
              <label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">➕ Agregar Viaje Extra · Ruta</label>
              <select onchange="AlfaApp.setTripsFilter('addTripRoute', this.value)"
                      class="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-white">
                ${routesConfig.map((rc) => `<option value="${rc.id}" ${rc.id === state.addTripRoute ? "selected" : ""}>${rc.id} (${rc.duration}m)</option>`).join("")}
              </select>
            </div>
            <div class="md:col-span-2">
              <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Hora Salida</label>
              <input type="time" value="${state.addTripHm}" onchange="AlfaApp.setTripsFilter('addTripHm', this.value)"
                     class="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-mono font-bold text-white">
            </div>
            <div class="md:col-span-4">
              <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Vehículo Asignado</label>
              <select onchange="AlfaApp.setTripsFilter('addTripInterno', this.value)"
                      class="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-bold text-emerald-300">
                ${addVehOptions}
              </select>
            </div>
            <div class="md:col-span-3 flex items-center gap-2">
              <button onclick="AlfaApp.liveAddExtraTrip()"
                      class="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs shadow">
                ➕ Agregar Viaje Ahora
              </button>
            </div>
          </div>

          ${
            state.modality === "AGUAS_CLARAS" && state.addTripRoute === "AGUAS CLARAS"
              ? `<label class="inline-flex items-center gap-2 text-xs text-cyan-300 font-semibold cursor-pointer">
                   <input type="checkbox" ${state.addTripHookLlano ? "checked" : ""} onchange="AlfaApp.setTripsFilter('addTripHookLlano', this.checked)" class="accent-cyan-500">
                   Enganchar automáticamente salida a LLANO 102 minutos después (Regla del Dúo)
                 </label>`
              : ""
          }

          <details class="text-xs text-slate-400 pt-2 border-t border-slate-800/80">
            <summary class="cursor-pointer font-bold text-amber-300">⚡ Inyectar Refuerzo Rápido por Franja Horaria (varios viajes seguidos)</summary>
            <div class="grid grid-cols-2 md:grid-cols-5 gap-2 mt-2 items-end">
              <div>
                <label class="block text-[10px] uppercase text-slate-400">Ruta</label>
                <select id="reinf-route" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-bold">
                  ${routesConfig.map((rc) => `<option value="${rc.id}">${rc.id}</option>`).join("")}
                </select>
              </div>
              <div>
                <label class="block text-[10px] uppercase text-slate-400">Desde</label>
                <input id="reinf-start" type="time" value="17:00" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white">
              </div>
              <div>
                <label class="block text-[10px] uppercase text-slate-400">Hasta</label>
                <input id="reinf-end" type="time" value="18:00" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white">
              </div>
              <div>
                <label class="block text-[10px] uppercase text-slate-400">Cada (min)</label>
                <input id="reinf-freq" type="number" min="4" max="60" value="10" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white">
              </div>
              <button onclick="AlfaApp.liveInjectReinforcement()" class="py-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs">
                ⚡ Inyectar Refuerzo
              </button>
            </div>
          </details>
        </div>

        <!-- Filtros Interactivos por Ruta, Franja, Estado y Buscador -->
        <div class="space-y-2.5">
          <div class="flex flex-wrap gap-1.5">${routePills}</div>
          <div class="flex flex-wrap items-center gap-2">
            <select onchange="AlfaApp.setTripsFilter('tripsFilterBlock', this.value)"
                    class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-200">
              <option value="ALL" ${state.tripsFilterBlock === "ALL" ? "selected" : ""}>🕒 Todo el día</option>
              <option value="MANANA" ${state.tripsFilterBlock === "MANANA" ? "selected" : ""}>🌅 Mañana (05:00 - 11:59)</option>
              <option value="MEDIODIA" ${state.tripsFilterBlock === "MEDIODIA" ? "selected" : ""}>☀ Mediodía (12:00 - 14:59)</option>
              <option value="TARDE" ${state.tripsFilterBlock === "TARDE" ? "selected" : ""}>🌆 Tarde (15:00 - Cierre)</option>
            </select>

            <select onchange="AlfaApp.setTripsFilter('tripsFilterStatus', this.value)"
                    class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-200">
              <option value="AVAILABLE" ${state.tripsFilterStatus === "AVAILABLE" ? "selected" : ""}>📌 Disponibles / Pendientes</option>
              <option value="ALL" ${state.tripsFilterStatus === "ALL" ? "selected" : ""}>📋 Todos (incl. despachados)</option>
              <option value="EDITED" ${state.tripsFilterStatus === "EDITED" ? "selected" : ""}>✏ Editados y Extras (${totalEdits})</option>
              <option value="CANCELLED" ${state.tripsFilterStatus === "CANCELLED" ? "selected" : ""}>🚫 Cancelados (${cancelledTrips.length})</option>
            </select>

            <input type="text" value="${state.tripsSearch}" placeholder="Buscar hora (ej. 07:14) o interno (502)..."
                   oninput="AlfaApp.setTripsFilter('tripsSearch', this.value)"
                   class="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-400">

            <span class="text-xs font-bold text-slate-400">Mostrando ${Math.min(list.length, 160)} de ${list.length} viajes</span>
          </div>
        </div>

        <!-- Tabla Interactiva -->
        <div class="overflow-x-auto max-h-[460px] overflow-y-auto rounded-xl border border-slate-800">
          <table class="w-full text-left border-collapse">
            <thead class="sticky top-0 bg-slate-950 z-10">
              <tr class="text-[10px] uppercase text-slate-400 border-b border-slate-800">
                <th class="p-2.5">Hora Salida (Editable)</th>
                <th class="p-2.5">Ruta (Editable)</th>
                <th class="p-2.5">Llegada Est.</th>
                <th class="p-2.5">Vehículo Asignado (Editable)</th>
                <th class="p-2.5">Estado</th>
                <th class="p-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="6" class="p-6 text-center text-slate-500 text-xs">No hay viajes con los filtros seleccionados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAgentTab() {
    const controlsEl = document.getElementById("agent-controls-bar");
    if (!controlsEl) return;

    controlsEl.innerHTML = `
      <div class="bg-slate-800/80 border border-slate-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-3">
          <button onclick="AlfaApp.toggleAgentRunning()"
                  class="px-5 py-3 rounded-xl font-extrabold text-sm shadow-lg transition flex items-center gap-2 ${
                    state.agentRunning
                      ? "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30"
                      : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30"
                  }">
            ${state.agentRunning ? "⏸ PAUSAR AGENTE AUTOMÁTICO" : "▶ INICIAR PILOTO AUTOMÁTICO"}
          </button>

          <div class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5">
            <label class="block text-[10px] uppercase text-slate-400 font-bold">Anticipación Tirilla</label>
            <select onchange="AlfaApp.setLeadMinutes(this.value)" class="bg-transparent text-xs font-bold text-white focus:outline-none">
              ${[0, 1, 2, 3, 5]
                .map(
                  (m) =>
                    `<option value="${m}" class="bg-slate-900" ${
                      state.leadMinutes === m ? "selected" : ""
                    }>${m === 0 ? "Al minuto exacto (0m)" : `${m} min antes de salir`}</option>`
                )
                .join("")}
            </select>
          </div>

          <button onclick="AlfaApp.toggleAutoPrint()"
                  class="px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                    state.autoPrint
                      ? "bg-blue-600/25 border-blue-400 text-blue-200"
                      : "bg-slate-900 border-slate-700 text-slate-400"
                  }">
            🖨 Auto-Imprimir 80mm: ${state.autoPrint ? "SÍ" : "NO"}
          </button>

          <button onclick="AlfaApp.toggleVoice()"
                  class="px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                    state.voiceEnabled
                      ? "bg-indigo-600/25 border-indigo-400 text-indigo-200"
                      : "bg-slate-900 border-slate-700 text-slate-400"
                  }">
            🔊 Altavoz Terminal: ${state.voiceEnabled ? "SÍ" : "NO"}
          </button>

          <div class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 flex items-center gap-2">
            <span class="text-[10px] uppercase text-slate-400 font-bold">Próx. Tirilla #</span>
            <input type="number" min="1" value="${state.ticketSeq}" onchange="AlfaApp.setTicketSeq(this.value)"
                   class="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-xs font-bold text-emerald-300 text-center">
          </div>
        </div>

        <!-- Reloj Real vs Simulador para Pruebas -->
        <div class="flex flex-wrap items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2">
          <button onclick="AlfaApp.setClockMode('REAL')"
                  class="px-2.5 py-1 rounded-lg text-xs font-bold ${
                    state.clockMode === "REAL" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                  }">Hora Real</button>
          <button onclick="AlfaApp.setClockMode('SIM')"
                  class="px-2.5 py-1 rounded-lg text-xs font-bold ${
                    state.clockMode === "SIM" ? "bg-amber-600 text-white" : "text-slate-400 hover:text-white"
                  }">Simulador</button>
          <input type="time" value="${formatSecondsToHM(state.simSecondsOfDay)}"
                 onchange="AlfaApp.setSimTime(this.value)"
                 title="Saltar a una hora para simular despachos"
                 class="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-amber-300 font-bold">
          <select onchange="AlfaApp.setSimSpeed(this.value)" class="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs text-slate-200">
            ${[1, 15, 30, 60]
              .map((s) => `<option value="${s}" ${state.simSpeed === s ? "selected" : ""}>${s}x</option>`)
              .join("")}
          </select>
          <button onclick="AlfaApp.stepSimMinutes(1)" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300">+1m</button>
          <button onclick="AlfaApp.markPastAsDispatched()" title="Marcar salidas pasadas como ya despachadas"
                  class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300">Sincronizar Ya Salidos</button>
        </div>
      </div>
    `;

    renderAgentLivePanels();
  }

  function renderAgentLivePanels() {
    const root = document.getElementById("agent-live-grid");
    if (!root || !state.plan) return;

    const secNow = getCurrentSecondsOfDay();
    const minNow = secNow / 60;

    const upcoming = state.plan.dispatches.filter(
      (d) => !state.dispatchedMap[d.uid] && d.startMin >= minNow - 10
    );
    const activeInRoute = state.plan.dispatches.filter(
      (d) => minNow >= d.startMin && minNow < d.endMin
    );
    const dispatchedEntries = state.plan.dispatches
      .filter((d) => Boolean(state.dispatchedMap[d.uid]))
      .slice()
      .reverse();

    const nextHero = upcoming[0];
    const waitSec = nextHero ? Math.max(0, Math.round(nextHero.startMin * 60 - secNow)) : 0;
    const waitMm = String(Math.floor(waitSec / 60)).padStart(2, "0");
    const waitSs = String(waitSec % 60).padStart(2, "0");

    const upcomingHtml = upcoming
      .slice(0, 14)
      .map((d) => {
        const diffMin = Math.round(d.startMin - minNow);
        return `
        <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-600 flex items-center justify-between gap-2">
          <div class="flex items-center gap-3 min-w-0">
            <div class="text-center bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 shrink-0">
              <div class="text-sm font-extrabold text-white">${d.startHm}</div>
              <div class="text-[10px] font-bold ${diffMin <= 2 ? "text-amber-400" : "text-slate-400"}">
                ${diffMin <= 0 ? "¡AHORA!" : `en ${diffMin}m`}
              </div>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="font-extrabold text-emerald-400 text-sm">#${d.interno}</span>
                <span class="text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${d.cardId}</span>
                <span class="text-xs font-bold truncate" style="color:${d.color}">${d.route}</span>
              </div>
              <div class="text-[11px] text-slate-400 truncate">${d.placa} · ${d.conductor}</div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button onclick="AlfaApp.sendTripReminderWhatsApp('${d.uid}')" title="Enviar llamado de salida por WhatsApp"
                    class="px-2 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600 text-xs text-emerald-300 hover:text-white border border-emerald-500/30">📲</button>
            <button onclick="AlfaApp.previewTrip('${d.uid}')" title="Ver tirilla"
                    class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">👁</button>
            <button onclick="AlfaApp.manualDispatchTrip('${d.uid}', true)"
                    class="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white">
              Despachar + 🖨
            </button>
          </div>
        </div>`;
      })
      .join("");

    const activeHtml = activeInRoute
      .slice(0, 14)
      .map((d) => {
        const pct = Math.min(100, Math.max(0, Math.round(((minNow - d.startMin) / d.duration) * 100)));
        const rem = Math.max(0, Math.ceil(d.endMin - minNow));
        return `
        <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
          <div class="flex justify-between items-center text-xs mb-1">
            <div>
              <span class="font-extrabold text-white">#${d.interno}</span>
              <span class="text-slate-400">(${d.cardId})</span> ·
              <span class="font-bold" style="color:${d.color}">${d.route}</span>
            </div>
            <span class="text-[11px] font-semibold text-cyan-300">Llega ${d.endHm} (${rem}m)</span>
          </div>
          <div class="w-full h-2 bg-slate-950 rounded-full overflow-hidden">
            <div class="h-full rounded-full transition-all" style="width:${pct}%; background:${d.color}"></div>
          </div>
        </div>`;
      })
      .join("");

    const logHtml = dispatchedEntries
      .slice(0, 15)
      .map((d) => {
        const rec = state.dispatchedMap[d.uid];
        return `
        <div class="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div>
            <div class="flex items-center gap-1.5">
              <span class="font-mono font-bold text-emerald-400">#${String(rec.ticketNo).padStart(4, "0")}</span>
              <span class="font-extrabold text-white">Int ${d.interno}</span>
              <span class="text-slate-300 font-semibold">${d.route}</span>
            </div>
            <div class="text-[11px] text-slate-400">Salida ${d.startHm} · Emitida ${rec.dispatchedHm} (${rec.mode})</div>
          </div>
          <button onclick="AlfaApp.reprintTrip('${d.uid}', false)"
                  class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold shrink-0">
            🖨 Reimprimir
          </button>
        </div>`;
      })
      .join("");

    root.innerHTML = `
      <!-- Columna 1: Cola de Próximos Despachos -->
      <div class="lg:col-span-5 space-y-4">
        ${
          nextHero
            ? `<div class="bg-gradient-to-r from-blue-950 via-slate-900 to-slate-900 border-2 border-blue-500/50 rounded-2xl p-4 shadow-xl">
                 <div class="flex justify-between items-start">
                   <div>
                     <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                       PRÓXIMO DESPACHO AUTOMÁTICO
                     </span>
                     <div class="text-2xl font-black text-white mt-1">
                       INTERNO #${nextHero.interno} <span class="text-sm font-bold text-blue-300">(${nextHero.cardId} · ${nextHero.placa})</span>
                     </div>
                     <div class="text-sm font-extrabold mt-0.5" style="color:${nextHero.color}">
                       RUTA: ${nextHero.route} · Salida ${nextHero.startHm} (${nextHero.startAmPm})
                     </div>
                     <div class="text-xs text-slate-400 mt-0.5">${nextHero.conductor}</div>
                   </div>
                   <div class="text-right bg-slate-950 border border-slate-700 rounded-xl px-3 py-2">
                     <div class="text-[10px] text-slate-400 uppercase font-bold">Cuenta Regresiva</div>
                     <div class="text-xl font-mono font-black text-emerald-400">${waitMm}:${waitSs}</div>
                   </div>
                 </div>
                 <div class="mt-3 flex gap-2">
                   <button onclick="AlfaApp.manualDispatchTrip('${nextHero.uid}', true)"
                           class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold py-2 px-3 rounded-xl text-xs transition">
                     ⚡ Despachar e Imprimir Tirilla Ahora
                   </button>
                   <button onclick="AlfaApp.reprintTrip('${nextHero.uid}', true)"
                           class="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-2 px-3 rounded-xl text-xs transition">
                     Nueva Pestaña 80mm
                   </button>
                 </div>
               </div>`
            : `<div class="bg-slate-800/60 border border-slate-700 rounded-2xl p-5 text-center text-sm text-slate-300">
                 No quedan salidas pendientes para la hora actual.
               </div>`
        }

        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
          <div class="flex justify-between items-center mb-3">
            <h3 class="font-extrabold text-sm text-white">Cola de Próximas Salidas (${upcoming.length})</h3>
            <span class="text-[11px] text-slate-400">Orden cronológico estricto</span>
          </div>
          <div class="space-y-2 max-h-[430px] overflow-y-auto pr-1">
            ${upcomingHtml || '<div class="text-xs text-slate-500 text-center py-6">Cola completada</div>'}
          </div>
        </div>
      </div>

      <!-- Columna 2: En Recorrido + Bitácora -->
      <div class="lg:col-span-4 space-y-4">
        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
          <div class="flex justify-between items-center mb-3">
            <h3 class="font-extrabold text-sm text-white">Rodando en la Ciudad Ahora (${activeInRoute.length})</h3>
            <span class="text-[11px] text-cyan-300"> Monitoreo de retorno</span>
          </div>
          <div class="space-y-2 max-h-[220px] overflow-y-auto pr-1">
            ${activeHtml || '<div class="text-xs text-slate-500 text-center py-6">Sin vehículos en recorrido en este minuto</div>'}
          </div>
        </div>

        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
          <div class="flex justify-between items-center mb-3">
            <h3 class="font-extrabold text-sm text-white">Bitácora de Tirillas Emitidas (${dispatchedEntries.length})</h3>
            <div class="flex gap-1.5">
              <button onclick="AlfaApp.exportDispatchLogCSV()" class="text-[11px] px-2 py-1 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 font-bold">CSV</button>
              <button onclick="AlfaApp.clearTodayLog()" class="text-[11px] px-2 py-1 rounded bg-slate-900 text-slate-400 hover:text-rose-300 border border-slate-700">Limpiar</button>
            </div>
          </div>
          <div class="space-y-2 max-h-[250px] overflow-y-auto pr-1">
            ${logHtml || '<div class="text-xs text-slate-500 text-center py-6">Aún no se han emitido tirillas hoy</div>'}
          </div>
        </div>
      </div>

      <!-- Columna 3: Vista Previa Real Tirilla 80mm -->
      <div class="lg:col-span-3">
        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 sticky top-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-extrabold text-sm text-white">Tirilla Térmica 80mm</h3>
            <div class="flex gap-1.5">
              <button onclick="AlfaApp.printCurrentPreview(false)" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white">🖨 Imprimir</button>
              <button onclick="AlfaApp.printCurrentPreview(true)" class="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs text-white" title="Abrir en pestaña 80mm">↗</button>
            </div>
          </div>
          <div class="bg-slate-300 rounded-xl p-3 overflow-x-auto flex justify-center">
            <div class="bg-white text-black shadow-lg" style="width:72mm; padding:3mm 2mm; font-family:'Courier New', Courier, monospace;">
              ${state.previewHtml}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderPrinterTab() {
    const el = document.getElementById("panel-printer-content");
    if (!el || !state.plan) return;

    const cardOptions = state.plan.cards
      .map(
        (c) =>
          `<option value="${c.cardId}" ${c.cardId === state.selectedCardId ? "selected" : ""}>
             ${c.cardId} — Interno #${c.vehicle.interno} (${c.vehicle.placa}) · ${c.trips.length} viajes
           </option>`
      )
      .join("");

    const selectedCard =
      state.plan.cards.find((c) => c.cardId === state.selectedCardId) || state.plan.cards[0];

    const tripButtons = selectedCard
      ? selectedCard.trips
          .map(
            (t) => `
          <div class="p-3 rounded-xl bg-slate-900 border ${
            state.selectedTripUid === t.uid && state.previewMode === "TRIP"
              ? "border-blue-400"
              : "border-slate-800"
          } flex items-center justify-between gap-2">
            <div>
              <div class="text-sm font-extrabold text-white">Vuelta ${t.tripNumber}: ${t.startHm} — <span style="color:${t.color}">${t.route}</span></div>
              <div class="text-xs text-slate-400">Fin estimado: ${t.endHm} (${t.duration} min)</div>
            </div>
            <div class="flex gap-1.5">
              <button onclick="AlfaApp.previewTrip('${t.uid}')" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-semibold">Vista Previa</button>
              <button onclick="AlfaApp.reprintTrip('${t.uid}', false)" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs text-white font-bold">🖨 Imprimir 80mm</button>
            </div>
          </div>`
          )
          .join("")
      : "";

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-7 space-y-5">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <h3 class="text-base font-extrabold text-white mb-2">Impresión Masiva de Inicio de Jornada (Rollo 80mm)</h3>
            <p class="text-xs text-slate-300 mb-4">
              Imprime las tarjetas completas del día en formato tirilla vertical de 80mm (72mm área útil) con salto y corte automático entre cada vehículo, o selecciona un vehículo individual abajo.
            </p>
            <div class="flex flex-wrap gap-3">
              <button onclick="AlfaApp.printAllCardsBatch80mm(false)"
                      class="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-lg">
                🖨 Imprimir Lote Completo (${state.plan.cards.length} Tarjetas en 80mm)
              </button>
              <button onclick="AlfaApp.printAllCardsBatch80mm(true)"
                      class="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2.5 px-4 rounded-xl text-xs">
                ↗ Abrir Lote en Pestaña Nueva (Guardar PDF 80mm)
              </button>
            </div>
          </div>

          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <label class="block text-xs font-bold uppercase text-slate-400 mb-2">Seleccionar Vehículo / Tarjeta</label>
            <div class="flex flex-wrap gap-2 mb-4">
              <select onchange="AlfaApp.previewCard(this.value)"
                      class="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white">
                ${cardOptions}
              </select>
              <button onclick="AlfaApp.printSingleCard80mm('${state.selectedCardId}', false)"
                      class="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs">
                🖨 Imprimir Tarjeta Día Completo
              </button>
            </div>

            <div class="text-xs font-bold uppercase text-slate-400 mb-2">Salidas Individuales de este Vehículo:</div>
            <div class="space-y-2">
              ${tripButtons}
            </div>
          </div>
        </div>

        <div class="lg:col-span-5">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5 sticky top-4">
            <div class="flex items-center justify-between mb-3">
              <div>
                <h3 class="font-extrabold text-white text-sm">Previsualización Exacta Papel 80mm</h3>
                <p class="text-[11px] text-slate-400">Ancho físico: 80mm · Área útil térmica: 72mm</p>
              </div>
              <div class="flex gap-2">
                <button onclick="AlfaApp.printCurrentPreview(false)" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white">🖨 Imprimir</button>
                <button onclick="AlfaApp.printCurrentPreview(true)" class="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-bold text-white">Pestaña 80mm</button>
              </div>
            </div>
            <div class="bg-slate-300 rounded-2xl p-4 flex justify-center overflow-x-auto">
              <div class="bg-white text-black shadow-2xl" style="width:72mm; padding:3mm 2mm; font-family:'Courier New', Courier, monospace;">
                ${state.previewHtml}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderCardsTab() {
    const el = document.getElementById("panel-cards-content");
    if (!el || !state.plan) return;

    const cardsGrid = state.plan.cards
      .map((card) => {
        const rows = card.trips
          .map((t) => {
            const cpsHtml =
              t.checkpoints && t.checkpoints.length
                ? `<div class="text-[10px] text-slate-400 leading-tight mt-0.5 font-normal">📍 ${t.checkpoints
                    .map((cp) => `<span class="text-slate-300">${cp.label}</span> <span class="font-mono text-cyan-300">${cp.hm}</span>`)
                    .join(" · ")}</div>`
                : "";
            return `
          <tr class="border-b border-slate-800/80 text-xs ${t.reassignedFrom ? "bg-amber-500/10" : ""}">
            <td class="py-1.5 px-2 font-mono font-bold text-white align-top">${t.startHm}</td>
            <td class="py-1.5 px-2 font-bold align-top" style="color:${t.color}">
              <div>
                ${t.route}
                ${t.reassignedFrom ? `<span class="ml-1 text-[10px] px-1 py-0.5 rounded bg-amber-500/25 text-amber-300 font-extrabold">Apoyo #${t.reassignedFrom}</span>` : ""}
              </div>
              ${cpsHtml}
            </td>
            <td class="py-1.5 px-2 text-right text-slate-400 font-mono align-top">${t.endHm}</td>
            <td class="py-1.5 px-1 text-right align-top">
              <button onclick="AlfaApp.reprintTrip('${t.uid}', false)" title="Imprimir tirilla de este viaje"
                      class="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white">🖨</button>
            </td>
          </tr>`;
          })
          .join("");

        return `
        <div class="bg-slate-900/90 border ${card.isBrokenDown ? "border-rose-500/70 opacity-80" : card.isReliefCard ? "border-amber-400/70" : "border-slate-700/80"} rounded-2xl overflow-hidden flex flex-col shadow-lg">
          <div class="${card.isBrokenDown ? "bg-rose-950/80" : "bg-slate-800"} px-4 py-3 border-b border-slate-700 flex items-center justify-between">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded ${card.isBrokenDown ? "bg-rose-600" : "bg-blue-600"} text-white text-xs font-extrabold">${card.cardId}</span>
                <span class="text-base font-black text-emerald-400">INT #${card.vehicle.interno}</span>
                <span class="text-xs font-bold text-slate-300">${card.vehicle.placa}</span>
              </div>
              <div class="text-[11px] text-slate-400 truncate max-w-[200px] mt-0.5">
                ${card.isBrokenDown ? `⚠ VARADO DESDE ${card.breakdownHm}` : card.vehicle.conductor}
              </div>
            </div>
            <div class="flex gap-1">
              ${
                !card.isBrokenDown
                  ? `<button onclick="AlfaApp.openQuickBreakdownForInterno('${card.vehicle.interno}')"
                             class="px-2 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600 border border-rose-500/40 text-xs font-bold text-rose-200 hover:text-white transition"
                             title="Reportar vehículo varado / relevo">
                       🔧
                     </button>`
                  : ""
              }
              <button onclick="AlfaApp.sendCardWhatsApp('${card.cardId}')"
                      class="px-2 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600 border border-emerald-500/40 text-xs font-bold text-emerald-200 hover:text-white transition"
                      title="Enviar esta tarjeta al WhatsApp del conductor">
                📲
              </button>
              <button onclick="AlfaApp.printSingleCard80mm('${card.cardId}', false)"
                      class="px-2 py-1.5 rounded-lg bg-slate-700 hover:bg-blue-600 text-xs font-bold text-white transition"
                      title="Imprimir tarjeta completa en tirilla 80mm">
                🖨
              </button>
            </div>
          </div>
          <div class="p-3 flex-1">
            <table class="w-full">
              <thead>
                <tr class="text-[10px] uppercase text-slate-500 border-b border-slate-800">
                  <th class="pb-1 text-left px-2">Salida</th>
                  <th class="pb-1 text-left px-2">Ruta</th>
                  <th class="pb-1 text-right px-2">Fin</th>
                  <th class="pb-1 text-right px-1"></th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="px-4 py-2 bg-slate-950/60 text-[11px] text-slate-400 flex justify-between">
            <span>Total: <strong class="text-white">${card.trips.length} recorridos</strong></span>
            <span>Cap: ${card.vehicle.capacidad} pas.</span>
          </div>
        </div>`;
      })
      .join("");

    el.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 class="text-lg font-extrabold text-white">Matriz de Tarjetas Asignadas (${state.plan.cards.length} Vehículos)</h3>
          <p class="text-xs text-slate-400">${getModalityLabel()} · ${getShiftLabel()} · Cero solapamientos</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button onclick="AlfaApp.exportVerticalCardsCSV()"
                  class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 px-4 rounded-xl text-xs">
            ⬇ Exportar Tarjetas a Excel (Coloreado y Enmarcado)
          </button>
          <button onclick="AlfaApp.printAllCardsBatch80mm(false)"
                  class="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-4 rounded-xl text-xs">
            🖨 Imprimir Todas en Tirilla 80mm
          </button>
        </div>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        ${cardsGrid}
      </div>
    `;
  }

  function renderFleetTab() {
    const el = document.getElementById("panel-fleet-content");
    if (!el) return;

    let expiredLegalActiveCount = 0;
    let expiredAnyCount = 0;
    let soonAnyCount = 0;
    let okCount = 0;

    state.fleet.forEach((v) => {
      const d = getVehicleDocSummary(v);
      if (d.hasExpiredLegal && v.activo) expiredLegalActiveCount++;
      if (d.hasExpiredAny) expiredAnyCount++;
      else if (d.hasSoonAny) soonAnyCount++;
      else if (v.soatExp || v.tecnoExp || v.mantExp) okCount++;
    });

    const docBadge = (st) => {
      if (st.state === "EXPIRED") {
        return `<div class="text-[10px] font-extrabold text-rose-400 mt-0.5">🔴 ${st.label}</div>`;
      }
      if (st.state === "SOON") {
        return `<div class="text-[10px] font-bold text-amber-300 mt-0.5">🟡 ${st.label}</div>`;
      }
      if (st.state === "OK") {
        return `<div class="text-[10px] text-emerald-400 mt-0.5">🟢 ${st.label}</div>`;
      }
      return `<div class="text-[10px] text-slate-600 mt-0.5">—</div>`;
    };

    const docInputBorder = (st) =>
      st.state === "EXPIRED"
        ? "border-rose-500 text-rose-200 bg-rose-950/50"
        : st.state === "SOON"
        ? "border-amber-400 text-amber-200 bg-amber-950/40"
        : "border-slate-700 text-slate-200 bg-slate-900";

    let activeOrder = 0;
    const rows = state.fleet
      .map((v, idx) => {
        if (v.activo) activeOrder++;
        const cardTag = v.activo ? `D${activeOrder}` : "EN RECESO / TALLER";
        const d = getVehicleDocSummary(v);

        if (state.fleetFilter === "EXPIRED" && !d.hasExpiredAny) return "";
        if (state.fleetFilter === "SOON" && !d.hasSoonAny) return "";
        if (state.fleetFilter === "INACTIVE" && v.activo) return "";

        return `
        <tr class="border-b border-slate-800 hover:bg-slate-800/50 text-xs ${d.hasExpiredLegal && v.activo ? "bg-rose-950/25" : ""}">
          <td class="p-2 text-center">
            <input type="checkbox" ${v.activo ? "checked" : ""} onchange="AlfaApp.toggleVehicleActive(${idx})"
                   class="w-4 h-4 accent-emerald-500 cursor-pointer">
          </td>
          <td class="p-2 font-extrabold ${v.activo ? "text-blue-400" : "text-slate-500"} whitespace-nowrap">${cardTag}</td>
          <td class="p-2">
            <input type="text" value="${v.interno}" onchange="AlfaApp.updateVehicleField(${idx}, 'interno', this.value)"
                   class="w-14 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-extrabold text-emerald-300 text-center">
          </td>
          <td class="p-2">
            <input type="text" value="${v.placa}" onchange="AlfaApp.updateVehicleField(${idx}, 'placa', this.value.toUpperCase())"
                   class="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-bold text-white uppercase text-center">
          </td>
          <td class="p-2">
            <input type="text" value="${v.conductor}" onchange="AlfaApp.updateVehicleField(${idx}, 'conductor', this.value)"
                   class="w-full min-w-[165px] bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200">
          </td>
          <td class="p-2">
            <input type="tel" placeholder="3XX..." value="${v.telefono || ""}" onchange="AlfaApp.updateVehicleField(${idx}, 'telefono', this.value)"
                   class="w-28 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-emerald-300 font-mono text-center">
          </td>
          <td class="p-2">
            <input type="date" value="${v.soatExp || ""}" onchange="AlfaApp.updateVehicleField(${idx}, 'soatExp', this.value)"
                   class="w-32 border rounded px-1.5 py-1 text-[11px] ${docInputBorder(d.soat)}">
            ${docBadge(d.soat)}
          </td>
          <td class="p-2">
            <input type="date" value="${v.tecnoExp || ""}" onchange="AlfaApp.updateVehicleField(${idx}, 'tecnoExp', this.value)"
                   class="w-32 border rounded px-1.5 py-1 text-[11px] ${docInputBorder(d.tecno)}">
            ${docBadge(d.tecno)}
          </td>
          <td class="p-2">
            <input type="date" value="${v.mantExp || ""}" onchange="AlfaApp.updateVehicleField(${idx}, 'mantExp', this.value)"
                   class="w-32 border rounded px-1.5 py-1 text-[11px] ${docInputBorder(d.mant)}">
            ${docBadge(d.mant)}
          </td>
          <td class="p-2 text-right whitespace-nowrap space-x-1">
            <button onclick="AlfaApp.moveVehicle(${idx}, -1)" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200">↑</button>
            <button onclick="AlfaApp.moveVehicle(${idx}, 1)" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200">↓</button>
          </td>
        </tr>`;
      })
      .join("");

    el.innerHTML = `
      <div class="space-y-4">
        <!-- Panel Superior: Control de Vencimientos + Respaldo Automático -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div class="lg:col-span-7 bg-slate-800/70 border ${
            expiredLegalActiveCount > 0 ? "border-rose-500/60" : "border-slate-700/80"
          } rounded-2xl p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 class="text-sm font-extrabold text-white">🛡 Control de Vencimientos (SOAT / Tecnomecánica / Mantenimiento)</h4>
                <p class="text-[11px] text-slate-400">Alerta amarilla a 15 días y roja cuando el documento vence.</p>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button onclick="AlfaApp.exportFleetDocsExcel()"
                        class="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600 text-emerald-200 hover:text-white border border-emerald-500/40 text-xs font-bold transition">
                  📊 Excel Vencimientos
                </button>
                ${
                  expiredLegalActiveCount > 0
                    ? `<button onclick="AlfaApp.deactivateExpiredVehicles()"
                               class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow">
                         ⛔ Desactivar ${expiredLegalActiveCount} Vencido(s)
                       </button>`
                    : ""
                }
              </div>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center">
              <div onclick="AlfaApp.setFleetFilter('EXPIRED')" class="cursor-pointer bg-rose-950/50 border border-rose-500/40 rounded-xl p-2 hover:bg-rose-950/80">
                <div class="text-lg font-black text-rose-400">${expiredAnyCount}</div>
                <div class="text-[10px] font-bold uppercase text-rose-200">🔴 Vencidos</div>
              </div>
              <div onclick="AlfaApp.setFleetFilter('SOON')" class="cursor-pointer bg-amber-950/40 border border-amber-500/40 rounded-xl p-2 hover:bg-amber-950/70">
                <div class="text-lg font-black text-amber-300">${soonAnyCount}</div>
                <div class="text-[10px] font-bold uppercase text-amber-200">🟡 Por Vencer (≤15d)</div>
              </div>
              <div onclick="AlfaApp.setFleetFilter('ALL')" class="cursor-pointer bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-2 hover:bg-emerald-950/70">
                <div class="text-lg font-black text-emerald-400">${okCount}</div>
                <div class="text-[10px] font-bold uppercase text-emerald-200">🟢 Al Día</div>
              </div>
            </div>
          </div>

          <div class="lg:col-span-5 bg-slate-800/70 border border-blue-500/40 rounded-2xl p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <h4 class="text-sm font-extrabold text-white">💾 Respaldo Automático y Restauración</h4>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Auto-Guardado ✔</span>
            </div>
            <p class="text-[11px] text-slate-400">
              Último auto-respaldo: <strong class="text-slate-200">${state.lastAutoBackupAt || "Activo al editar"}</strong>.
              Guarda los 44 vehículos, celulares, vencimientos, tiempos y GPS.
            </p>
            <div class="flex flex-wrap gap-2 pt-1">
              <button onclick="AlfaApp.downloadFullBackupJSON()"
                      class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold shadow">
                💾 Descargar Respaldo (.json)
              </button>
              <label class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer">
                📂 Restaurar (.json)
                <input type="file" accept=".json,application/json" onchange="AlfaApp.restoreBackupFromFile(this)" class="hidden">
              </label>
              <button onclick="AlfaApp.restoreAutoBackup()"
                      class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold"
                      title="Recuperar la última copia automática guardada en el navegador">
                ♻ Auto-Respaldo
              </button>
            </div>
          </div>
        </div>

        <!-- Tabla Principal de Flota -->
        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 class="text-lg font-extrabold text-white">Parque Automotor Oficial — 44 Microbuses Alfa S.A.</h3>
              <p class="text-xs text-slate-400">Edite celulares, SOAT, Tecnomecánica y Mantenimiento; todo se respalda automáticamente.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="flex gap-1 text-[11px]">
                ${[
                  { id: "ALL", lbl: `Todos (${state.fleet.length})` },
                  { id: "EXPIRED", lbl: "🔴 Vencidos" },
                  { id: "SOON", lbl: "🟡 Por Vencer" },
                  { id: "INACTIVE", lbl: "Taller/Receso" }
                ]
                  .map(
                    (f) =>
                      `<button onclick="AlfaApp.setFleetFilter('${f.id}')" class="px-2.5 py-1.5 rounded-lg font-bold border ${
                        state.fleetFilter === f.id
                          ? "bg-blue-600 text-white border-blue-400"
                          : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700"
                      }">${f.lbl}</button>`
                  )
                  .join("")}
              </div>
              <button onclick="AlfaApp.rotateFleet(1)" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white">Rotar +1 Día ►</button>
              <button onclick="AlfaApp.restoreFactoryFleet()" class="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200">Base Original</button>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-900 text-[11px] uppercase text-slate-400 border-b border-slate-700">
                  <th class="p-2 text-center">Sale</th>
                  <th class="p-2">Tarjeta</th>
                  <th class="p-2">Interno</th>
                  <th class="p-2">Placa</th>
                  <th class="p-2">Conductor / Propietario</th>
                  <th class="p-2">WhatsApp</th>
                  <th class="p-2">SOAT</th>
                  <th class="p-2">Tecnomecánica</th>
                  <th class="p-2">Mantenimiento</th>
                  <th class="p-2 text-right">Orden</th>
                </tr>
              </thead>
              <tbody>${rows || '<tr><td colspan="10" class="p-6 text-center text-slate-400 text-xs">No hay vehículos en este filtro.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderWhatsAppTab() {
    const el = document.getElementById("panel-whatsapp-content");
    if (!el || !state.plan || !window.AlfaWhatsAppTV) return;

    const sentMap = window.AlfaWhatsAppTV.getSentStatusMap(
      state.dateStr,
      state.modality,
      state.shiftType
    );
    const sentCount = state.plan.cards.filter((c) => Boolean(sentMap[c.cardId])).length;
    const selectedCard =
      state.plan.cards.find((c) => c.cardId === state.waSelectedCardId) || state.plan.cards[0];

    const previewMsg = selectedCard
      ? window.AlfaWhatsAppTV.buildCardWhatsAppText(selectedCard, {
          dateStr: state.dateStr,
          modalityLabel: getModalityLabel(),
          shiftLabel: getShiftLabel()
        })
      : "";

    const rowsHtml = state.plan.cards
      .map((card) => {
        const sentHm = sentMap[card.cardId];
        const firstT = card.trips[0];
        const isSelected = selectedCard && selectedCard.cardId === card.cardId;
        const isChecked = Boolean(state.waSelectedSet[card.cardId]);
        const isSendingThis = state.waBridgeSendingCardId === card.cardId;
        const hasPhone = Boolean(window.AlfaWhatsAppTV.cleanPhone(card.vehicle.telefono || ""));
        return `
        <div class="p-3 rounded-xl border transition flex flex-wrap items-center justify-between gap-3 ${
          isSelected
            ? "bg-slate-800/95 border-emerald-500/60 shadow-md"
            : "bg-slate-900/80 border-slate-800 hover:border-slate-700"
        }">
          <div class="flex items-center gap-2.5 min-w-[230px]">
            <input type="checkbox" ${isChecked ? "checked" : ""}
                   onchange="AlfaApp.toggleWaCardSelect('${card.cardId}')"
                   title="Seleccionar esta tarjeta para envío en lote 1x1"
                   class="w-4 h-4 accent-emerald-500 cursor-pointer shrink-0">
            <div class="flex items-center gap-2.5 cursor-pointer" onclick="AlfaApp.selectWaPreviewCard('${card.cardId}')">
              <span class="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-extrabold">${card.cardId}</span>
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-black text-emerald-400 text-sm">INT #${card.vehicle.interno}</span>
                  <span class="text-xs font-bold text-slate-300">${card.vehicle.placa}</span>
                  ${
                    sentHm
                      ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">✔ Enviado ${sentHm}</span>`
                      : `<span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">Pendiente</span>`
                  }
                </div>
                <div class="text-[11px] text-slate-400 truncate max-w-[230px]">${card.vehicle.conductor} · 1ra: <strong class="text-slate-200">${firstT ? `${firstT.startHm} ${firstT.route}` : "--"}</strong></div>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <input type="tel" placeholder="Celular 3XX..." value="${card.vehicle.telefono || ""}"
                   onchange="AlfaApp.updatePhoneByInterno('${card.vehicle.interno}', this.value)"
                   class="w-32 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-400">
            <button onclick="AlfaApp.copyCardWhatsApp('${card.cardId}')"
                    class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
                    title="Copiar texto de tarjeta">
              📋
            </button>
            <button onclick="AlfaApp.openDriverMobileView('${card.vehicle.interno}')"
                    class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-xs font-semibold text-slate-200 border border-slate-700"
                    title="Abrir tarjeta digital móvil de este vehículo">
              📱
            </button>
            <button onclick="AlfaApp.sendCardDirectWhatsApp('${card.cardId}')"
                    ${isSendingThis ? "disabled" : ""}
                    class="px-2.5 py-1.5 rounded-lg ${
                      state.waBridge.ready && hasPhone
                        ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                        : "bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                    } text-xs font-extrabold shadow"
                    title="Enviar directo en segundo plano sin abrir WhatsApp">
              ${isSendingThis ? "⏳..." : "⚡ Directo"}
            </button>
            <button onclick="AlfaApp.sendCardWhatsApp('${card.cardId}', true)"
                    class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-700 text-[11px] font-bold text-slate-300 hover:text-white border border-slate-700"
                    title="Abrir en WhatsApp Web">
              📲 Web
            </button>
          </div>
        </div>`;
      })
      .join("");

    const b = state.waBridge;
    const batch = b.batch || { running: false, total: 0, processed: 0, sent: 0, failed: 0, currentLabel: "" };
    const selectedCount = Object.keys(state.waSelectedSet).filter((id) =>
      state.plan.cards.some((c) => c.cardId === id)
    ).length;
    const withPhoneCount = state.plan.cards.filter((c) =>
      Boolean(window.AlfaWhatsAppTV.cleanPhone(c.vehicle.telefono || ""))
    ).length;
    const pct = batch.total > 0 ? Math.round((batch.processed / batch.total) * 100) : 0;

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div class="lg:col-span-8 space-y-4">
          <!-- Panel Puente Local WhatsApp Directo (Sin abrir WhatsApp) -->
          <div class="bg-slate-900/90 border ${
            b.ready ? "border-emerald-500/50" : b.online ? "border-amber-400/60" : "border-slate-700"
          } rounded-2xl p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                    b.ready
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : b.online
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                  }">
                    ${
                      b.ready
                        ? `🟢 PUENTE CONECTADO (+${(b.user && b.user.phone) || ""})`
                        : b.online
                        ? "🟡 PUENTE ENCENDIDO · ESCANEE QR"
                        : "🔴 PUENTE LOCAL APAGADO"
                    }
                  </span>
                  <span class="text-[11px] text-slate-400">${withPhoneCount}/${state.plan.cards.length} carros con celular</span>
                </div>
                <h3 class="text-base font-black text-white mt-1.5">Envío Directo Sin Abrir WhatsApp (Individual o 1×1)</h3>
              </div>
              <div class="flex items-center gap-2">
                <button onclick="AlfaApp.refreshWaBridge()"
                        class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700">
                  🔄 Estado
                </button>
                ${
                  b.ready
                    ? `<button onclick="AlfaApp.logoutWaBridge()"
                               class="px-2.5 py-1.5 rounded-lg bg-rose-900/50 hover:bg-rose-700 text-xs font-bold text-rose-200 border border-rose-700/50">
                         Desvincular
                       </button>`
                    : ""
                }
              </div>
            </div>

            ${
              !b.online
                ? `<div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-300">
                     Para enviar tarjetas directo sin abrir WhatsApp, ejecute con doble clic el archivo
                     <strong class="text-amber-300">INICIAR_PUENTE_WHATSAPP.bat</strong> dentro de la carpeta <code class="text-cyan-300">AGENTE_DESPACHO_ALFA</code> y luego pulse <strong>🔄 Estado</strong>.
                   </div>`
                : !b.ready && b.qrDataUrl
                ? `<div class="bg-slate-950/90 border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center gap-4">
                     <div class="text-center">
                       <img src="${b.qrDataUrl}" alt="QR WhatsApp" class="w-52 h-52 rounded-xl bg-white p-2 shadow-lg">
                       <div class="text-[10px] font-mono text-amber-300 mt-1.5">QR #${b.qrSeq || 1} · Actualizado ${b.qrUpdatedAt || "ahora"}</div>
                     </div>
                     <div class="text-xs text-slate-300 space-y-1.5 max-w-sm">
                       <div class="text-sm font-extrabold text-amber-300">Vincule su celular o SIM de despacho (1 sola vez)</div>
                       <p>1. Abra WhatsApp en el celular de despacho.</p>
                       <p>2. Toque <strong>Menú (⋮) → Dispositivos vinculados → Vincular dispositivo</strong>.</p>
                       <p>3. Escanee este código QR (se renueva automáticamente cada ~20s). La sesión quedará guardada.</p>
                     </div>
                   </div>`
                : !b.ready
                ? `<div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                     ${
                       b.status === "AUTHENTICATED"
                         ? "✅ ¡Celular escaneado! Cargando sesión de WhatsApp en segundo plano (espere 5-10 segundos)..."
                         : "⏳ Iniciando sesión de WhatsApp en segundo plano... en unos segundos aparecerá el código QR o se conectará automáticamente."
                     }
                   </div>`
                : `<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                     <div class="flex flex-wrap items-center gap-2">
                       <button onclick="AlfaApp.sendBatchDirectWhatsApp('ALL')" ${batch.running ? "disabled" : ""}
                               class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold shadow">
                         🚀 Enviar TODAS (1×1)
                       </button>
                       <button onclick="AlfaApp.sendBatchDirectWhatsApp('PENDING')" ${batch.running ? "disabled" : ""}
                               class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-extrabold shadow">
                         🚀 Solo Pendientes (1×1)
                       </button>
                       <button onclick="AlfaApp.sendBatchDirectWhatsApp('SELECTED')" ${batch.running || selectedCount === 0 ? "disabled" : ""}
                               class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold shadow">
                         ☑ Enviar Seleccionadas (${selectedCount})
                       </button>
                     </div>
                     <label class="flex items-center gap-1.5 text-xs text-slate-300">
                       <span class="text-[11px] text-slate-400">Pausa:</span>
                       <select onchange="AlfaApp.setWaBatchDelay(this.value)"
                               class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-amber-300">
                         ${[3, 4, 6, 8]
                           .map((s) => `<option value="${s}" ${state.waBatchDelaySec === s ? "selected" : ""}>${s} seg</option>`)
                           .join("")}
                       </select>
                     </label>
                   </div>`
            }

            ${
              batch.running || batch.total > 0
                ? `<div class="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2">
                     <div class="flex items-center justify-between text-xs">
                       <span class="font-bold ${batch.running ? "text-cyan-300" : "text-emerald-300"}">
                         ${
                           batch.running
                             ? `⏳ Enviando ${batch.processed + 1}/${batch.total}: ${batch.currentLabel}`
                             : `✔ Último lote finalizado (${batch.sent} enviadas, ${batch.failed} error)`
                         }
                       </span>
                       <div class="flex items-center gap-2">
                         <span class="font-mono text-slate-400">${batch.processed}/${batch.total} (${pct}%)</span>
                         ${
                           batch.running
                             ? `<button onclick="AlfaApp.cancelWaBatch()" class="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]">⏹ Detener</button>`
                             : ""
                         }
                       </div>
                     </div>
                     <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                       <div class="h-full ${batch.running ? "bg-cyan-400" : "bg-emerald-500"} transition-all" style="width:${pct}%"></div>
                     </div>
                   </div>`
                : ""
            }
          </div>

          <!-- Banner Grupo de Conductores -->
          <div class="bg-gradient-to-r from-emerald-950/80 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 class="text-sm font-black text-white">Resumen del Grupo de Conductores</h4>
              <p class="text-xs text-slate-300">
                Enviadas hoy: <strong class="text-emerald-400">${sentCount} de ${state.plan.cards.length}</strong> conductores.
              </p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button onclick="AlfaApp.sendGroupRosterWhatsApp(false)"
                      class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold">
                📢 Enviar Resumen al Grupo
              </button>
              <button onclick="AlfaApp.sendGroupRosterWhatsApp(true)"
                      class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700">
                📋 Copiar Resumen
              </button>
            </div>
          </div>

          <!-- Lista de Conductores y Vehículos del Día -->
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
            <div class="flex flex-wrap justify-between items-center gap-2 mb-3">
              <h4 class="text-sm font-extrabold text-white">Tarjetas Individuales por Vehículo (${state.plan.cards.length})</h4>
              <div class="flex items-center gap-1.5 text-[11px]">
                <span class="text-slate-400">Seleccionar:</span>
                <button onclick="AlfaApp.selectAllWaCards('ALL')" class="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold">Todas</button>
                <button onclick="AlfaApp.selectAllWaCards('PENDING')" class="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold">Pendientes</button>
                <button onclick="AlfaApp.selectAllWaCards('NONE')" class="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-700 text-slate-400 border border-slate-700">Ninguna</button>
              </div>
            </div>
            <div class="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              ${rowsHtml}
            </div>
          </div>
        </div>

        <!-- Columna Derecha: Vista Previa Burbuja de WhatsApp + Acceso a Pantalla TV -->
        <div class="lg:col-span-4 space-y-4">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5 sticky top-4 space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h4 class="text-sm font-extrabold text-white">Vista Previa Mensaje WhatsApp</h4>
                <p class="text-[11px] text-slate-400">${selectedCard ? `${selectedCard.cardId} · Interno #${selectedCard.vehicle.interno}` : ""}</p>
              </div>
              ${
                selectedCard
                  ? `<button onclick="AlfaApp.sendCardWhatsApp('${selectedCard.cardId}')" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white">📲 Enviar</button>`
                  : ""
              }
            </div>

            <div class="bg-[#0b141a] border border-slate-700 rounded-2xl p-4">
              <div class="bg-[#005c4b] text-[#e9edef] rounded-xl p-3.5 text-xs whitespace-pre-wrap font-sans leading-relaxed shadow">
${previewMsg}
              </div>
            </div>

            <div class="border-t border-slate-700 pt-4 space-y-2.5">
              <div class="text-xs font-extrabold uppercase text-amber-300">Pantallas Externas en Tiempo Real</div>
              <button onclick="AlfaApp.openTVScreen()"
                      class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-extrabold text-xs shadow-lg flex items-center justify-center gap-2">
                📺 ABRIR PANTALLA PÚBLICA TV (SALA DE DESPACHO)
              </button>
              <button onclick="AlfaApp.openDriverMobileView('${selectedCard ? selectedCard.vehicle.interno : ""}')"
                      class="w-full py-2.5 px-4 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/40 text-indigo-200 font-bold text-xs flex items-center justify-center gap-2">
                📱 ABRIR TARJETA MÓVIL DEL CONDUCTOR
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderIncidentsTab() {
    const el = document.getElementById("panel-incidents-content");
    if (!el || !state.plan || !window.AlfaIncidentsEngine) return;

    const healthyCards = state.plan.cards.filter((c) => !c.isBrokenDown);
    if (!state.incFormInterno && healthyCards.length > 0) {
      state.incFormInterno = String(healthyCards[0].vehicle.interno);
    }
    if (!state.incFormHm) {
      state.incFormHm = formatSecondsToHM(getCurrentSecondsOfDay());
    }

    const inactiveBuses = state.fleet.filter((v) => !v.activo);
    const vehicleOptions = healthyCards
      .map(
        (c) =>
          `<option value="${c.vehicle.interno}" ${
            String(c.vehicle.interno) === String(state.incFormInterno) ? "selected" : ""
          }>${c.cardId} — Interno #${c.vehicle.interno} (${c.vehicle.placa}) · ${c.vehicle.conductor}</option>`
      )
      .join("");

    const reliefSuggestions = inactiveBuses
      .map(
        (v) =>
          `<button onclick="document.getElementById('inc-relief-input').value='${v.interno}'; AlfaApp.setIncFormField('incFormReliefInterno','${v.interno}')"
                   class="px-2 py-1 rounded bg-slate-800 hover:bg-amber-600 text-[11px] font-bold text-slate-200 hover:text-white border border-slate-700">
             #${v.interno} (${v.placa})
           </button>`
      )
      .join("");

    // Selector para Traspaso Puntual de 1 Sola Vuelta
    if (!state.swapSourceInterno && healthyCards.length > 0) {
      state.swapSourceInterno = String(healthyCards[0].vehicle.interno);
    }
    const swapSourceCard =
      healthyCards.find((c) => String(c.vehicle.interno) === String(state.swapSourceInterno)) ||
      healthyCards[0];
    const swapTrips = swapSourceCard ? swapSourceCard.trips : [];
    if (!state.swapTripUid && swapTrips.length > 0) {
      state.swapTripUid = swapTrips[0].uid;
    }

    const eligibleForSingleSwap = state.swapTripUid
      ? window.AlfaIncidentsEngine.findEligibleReceiversForTrip(state.plan, state.swapTripUid)
      : [];

    const summaries = state.plan.incidentsSummary || [];
    const summariesHtml = summaries.length
      ? summaries
          .map((s) => {
            const reaRows = (s.reassignments || [])
              .map(
                (r) => `
              <div class="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span class="font-mono font-black text-white">${r.startHm}</span>
                  <span class="font-bold text-amber-300 ml-1">${r.route}</span>
                  <span class="text-slate-400 mx-1">➔ Asume:</span>
                  <span class="font-black text-emerald-400">INT #${r.toInterno}</span>
                  <span class="text-slate-300">(${r.toCardId} · ${r.toPlaca})</span>
                </div>
                <div class="flex gap-1.5">
                  <button onclick="AlfaApp.sendSupportWhatsApp('${s.id}', '${r.uid}')"
                          class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px]">
                    📲 Avisar Apoyo WA
                  </button>
                  <button onclick="AlfaApp.reprintTrip('${r.uid}', false)"
                          class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px]">
                    🖨 Tirilla 80mm
                  </button>
                </div>
              </div>`
              )
              .join("");

            const orphansHtml =
              s.unassignedOrphans && s.unassignedOrphans.length > 0
                ? `<div class="mt-2 p-2.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200">
                     <strong>⚠ Salidas sin hueco libre en la flota actual (${s.unassignedOrphans.length}):</strong>
                     ${s.unassignedOrphans.map((o) => `${o.startHm} (${o.route})`).join(", ")}.
                     <em>Sugerencia: asigne un carro suplente de relevo.</em>
                   </div>`
                : "";

            return `
            <div class="p-4 rounded-2xl bg-slate-900 border border-rose-500/40 space-y-3">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-black uppercase">
                      ${s.type === "SINGLE_TRIP_TRANSFER" ? "CAMBIO DE VUELTA" : s.type === "BREAKDOWN_RELIEF_BUS" ? `RELEVADO POR #${s.reliefInterno}` : "VARADO · REDISTRIBUIDO"}
                    </span>
                    <span class="text-base font-black text-white">Interno #${s.interno} (${s.cardId} · ${s.placa})</span>
                    <span class="text-xs text-rose-300 font-bold">Desde ${s.fromHm}</span>
                  </div>
                  <div class="text-xs text-slate-400 mt-0.5">Motivo: ${s.reason}</div>
                </div>
                <button onclick="AlfaApp.removeIncident('${s.id}')"
                        class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-xs font-bold text-slate-200 hover:text-white border border-slate-700 transition">
                  ↩ Reintegrar / Anular
                </button>
              </div>
              <div class="space-y-1.5">
                ${reaRows || '<div class="text-xs text-slate-400">No tenía salidas futuras después de esa hora.</div>'}
              </div>
              ${orphansHtml}
            </div>`;
          })
          .join("")
      : `<div class="p-8 rounded-2xl bg-slate-900/50 border border-slate-800 text-center text-sm text-slate-400">
           ✔ Todos los vehículos operan con normalidad hoy. No hay carros varados registrados.
         </div>`;

    el.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Columna Izquierda: Reportar Varado / Carro de Relevo / Traspaso de 1 Vuelta -->
        <div class="lg:col-span-5 space-y-5">
          <div class="bg-slate-800/70 border border-rose-500/40 rounded-2xl p-5 space-y-4">
            <div>
              <span class="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                CONTINGENCIA EN VÍA EN TIEMPO REAL
              </span>
              <h3 class="text-lg font-black text-white mt-1">1. Reportar Vehículo Varado o Retirado</h3>
              <p class="text-xs text-slate-300 mt-0.5">
                Congela las salidas ya cumplidas y reparte únicamente las vueltas pendientes sin alterar las tarjetas base de los demás conductores.
              </p>
            </div>

            <div>
              <label class="block text-xs font-bold uppercase text-slate-400 mb-1">Vehículo Varado / Retirado</label>
              <select onchange="AlfaApp.setIncFormField('incFormInterno', this.value)"
                      class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-white">
                ${vehicleOptions}
              </select>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-bold uppercase text-slate-400 mb-1">Hora de Novedad</label>
                <input type="time" value="${state.incFormHm}"
                       onchange="AlfaApp.setIncFormField('incFormHm', this.value)"
                       class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-amber-300">
              </div>
              <div>
                <label class="block text-xs font-bold uppercase text-slate-400 mb-1">Motivo</label>
                <input type="text" value="${state.incFormReason}"
                       onchange="AlfaApp.setIncFormField('incFormReason', this.value)"
                       placeholder="Ej: Falla mecánica, Pinchazo..."
                       class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
              </div>
            </div>

            <button onclick="AlfaApp.reportBreakdownRedistribute()"
                    class="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-lg transition">
              🔄 OPCIÓN A: REDISTRIBUIR SUS VUELTAS ENTRE LA FLOTA ACTIVA (SIN CRUCES)
            </button>

            <div class="border-t border-slate-700 pt-3 space-y-2">
              <label class="block text-xs font-bold uppercase text-amber-300">Opción B: Meter Vehículo Suplente / Relevo Directo</label>
              <div class="flex gap-2">
                <input id="inc-relief-input" type="text" value="${state.incFormReliefInterno}"
                       onchange="AlfaApp.setIncFormField('incFormReliefInterno', this.value)"
                       placeholder="N° Interno Relevo (ej. 566)"
                       class="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white">
                <button onclick="AlfaApp.reportBreakdownReliefBus()"
                        class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs">
                  🚐 Asignar Relevo
                </button>
              </div>
              ${
                inactiveBuses.length > 0
                  ? `<div class="text-[11px] text-slate-400">Carros en reserva hoy (clic para elegir): <div class="flex flex-wrap gap-1 mt-1">${reliefSuggestions}</div></div>`
                  : `<div class="text-[11px] text-slate-400">Puede escribir el interno de cualquier vehículo suplente disponible.</div>`
              }
            </div>
          </div>

          <!-- Traspaso Quirúrgico de 1 Sola Vuelta -->
          <div class="bg-slate-800/60 border border-slate-700 rounded-2xl p-5 space-y-3">
            <h3 class="text-sm font-black text-white uppercase">2. Ceder / Cambiar una Sola Vuelta Puntual</h3>
            <p class="text-xs text-slate-400">Útil para permisos cortos (despinche rápido, tanqueo o almuerzo): muestra solo compañeros 100% libres y sin infracción anti-fatiga.</p>

            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-400 mb-1">Vehículo que cede la vuelta</label>
              <select onchange="AlfaApp.setIncFormField('swapSourceInterno', this.value)"
                      class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white">
                ${healthyCards
                  .map(
                    (c) =>
                      `<option value="${c.vehicle.interno}" ${
                        String(c.vehicle.interno) === String(state.swapSourceInterno) ? "selected" : ""
                      }>${c.cardId} — Interno #${c.vehicle.interno} (${c.vehicle.placa})</option>`
                  )
                  .join("")}
              </select>
            </div>

            <div>
              <label class="block text-[11px] font-bold uppercase text-slate-400 mb-1">Vuelta a ceder</label>
              <select onchange="AlfaApp.setIncFormField('swapTripUid', this.value)"
                      class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-cyan-300">
                ${swapTrips
                  .map(
                    (t) =>
                      `<option value="${t.uid}" ${t.uid === state.swapTripUid ? "selected" : ""}>
                         Vuelta ${t.tripNumber}: ${t.startHm} — ${t.route} (Fin ${t.endHm})
                       </option>`
                  )
                  .join("")}
              </select>
            </div>

            <div>
              <div class="text-[11px] font-bold uppercase text-emerald-400 mb-1.5">
                Compañeros Libres Compatibles (${eligibleForSingleSwap.length}):
              </div>
              <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                ${
                  eligibleForSingleSwap.slice(0, 10).map(
                    (cand) => `
                    <div class="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <span class="font-black text-emerald-400">#${cand.interno}</span>
                        <span class="text-slate-300 font-bold">(${cand.cardId} · ${cand.placa})</span>
                        <span class="text-[11px] text-slate-400 ml-1">· ${cand.currentTrips} vueltas</span>
                      </div>
                      <button onclick="AlfaApp.transferSingleTrip('${cand.interno}')"
                              class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px]">
                        Pasar Vuelta ➔
                      </button>
                    </div>`
                  ).join("") || '<div class="text-xs text-slate-500 py-2">Ningún vehículo activo tiene hueco libre en ese minuto.</div>'
                }
              </div>
            </div>
          </div>
        </div>

        <!-- Columna Derecha: Bitácora de Reasignaciones Activas + Envío de Avisos WhatsApp y Tirillas -->
        <div class="lg:col-span-7 space-y-4">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 class="text-lg font-black text-white">Bitácora de Varados, Relevos y Vueltas de Apoyo (${summaries.length})</h3>
                <p class="text-xs text-slate-400">Envíe con un clic el aviso por WhatsApp o imprima la tirilla de 80mm para cada vehículo que asume apoyo.</p>
              </div>
              ${
                summaries.length > 0
                  ? `<button onclick="AlfaApp.clearAllIncidents()" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-700 text-xs font-bold text-slate-300 hover:text-white border border-slate-700">Restaurar Todo</button>`
                  : ""
              }
            </div>
            <div class="space-y-3">
              ${summariesHtml}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderControlTab() {
    const el = document.getElementById("panel-control-content");
    if (!el || !state.plan || !window.AlfaControl) return;
    const C = window.AlfaControl;
    const cfg = C.getCfg();
    const nowMin = getCurrentSecondsOfDay() / 60;
    const money = (n) => "$" + Math.round(n || 0).toLocaleString("es-CO");

    const rows = C.evaluate(
      C.compactTrips(state.plan),
      C.loadCheckins(state.dateStr),
      cfg,
      C.loadJust(state.dateStr),
      nowMin
    );
    const sum = C.summarize(rows);
    const T = sum.total;

    let shown = rows;
    if (state.ctlFilter === "STARTED") shown = rows.filter((r) => r.trip.s <= nowMin + 5);
    else if (state.ctlFilter === "ISSUES")
      shown = rows.filter((r) => ["CAIDO", "ADELANTADO", "SIN_REGISTRO"].includes(r.status));
    shown = shown.slice().sort((a, b) => b.trip.s - a.trip.s).slice(0, 120);

    const badge = (r) => {
      if (r.status === "OK") return `<span class="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-extrabold">✔ A tiempo</span>`;
      if (r.status === "CAIDO")
        return `<span class="px-2 py-0.5 rounded-lg ${r.justified ? "bg-slate-700 text-slate-300" : "bg-rose-500/25 text-rose-300"} text-[11px] font-extrabold">⚠ Caído ${r.lateMin}m${r.justified ? " (justif.)" : ""}</span>`;
      if (r.status === "ADELANTADO") return `<span class="px-2 py-0.5 rounded-lg bg-amber-500/25 text-amber-300 text-[11px] font-extrabold">⚡ Adelantado ${r.earlyMin}m</span>`;
      if (r.status === "EN_RUTA") return `<span class="px-2 py-0.5 rounded-lg bg-blue-500/20 text-blue-300 text-[11px] font-bold">En ruta</span>`;
      if (r.status === "SIN_REGISTRO") return `<span class="px-2 py-0.5 rounded-lg bg-orange-500/20 text-orange-300 text-[11px] font-bold">Sin lectura</span>`;
      return `<span class="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-400 text-[11px]">Programada</span>`;
    };
    const chipColor = (st) =>
      st === "OK" ? "text-emerald-300" : st === "CAIDO" ? "text-rose-300" : st === "ADELANTADO" ? "text-amber-300" : "text-slate-500";

    const rowsHtml = shown
      .map((r) => {
        const t = r.trip;
        const mid = r.cps.slice(1, -1);
        const chips = mid.length
          ? mid
              .map((cp) =>
                cp.act !== null
                  ? `<span class="${chipColor(cp.status)} whitespace-nowrap">${cp.label}: <b>${C.minToHm(cp.act)}</b> <span class="opacity-70">(${cp.delay > 0 ? "+" : ""}${cp.delay})</span></span>`
                  : `<span class="text-slate-600 whitespace-nowrap">${cp.label}: ${C.minToHm(cp.exp)}</span>`
              )
              .join('<br>')
          : "";
        const arr = r.arrival
          ? `<b class="${chipColor(r.arrival.status)}">${C.minToHm(r.arrival.act)}</b> <span class="text-slate-500">/ ${C.minToHm(t.e)}</span>`
          : `<span class="text-slate-500">— / ${C.minToHm(t.e)}</span>`;
        return `
        <tr class="border-b border-slate-800/80 text-xs align-top hover:bg-slate-800/40">
          <td class="p-2 font-mono font-bold text-white">${C.minToHm(t.s)}</td>
          <td class="p-2"><span class="font-black text-emerald-400">#${t.i}</span> <span class="text-slate-500">${t.p}</span></td>
          <td class="p-2 font-bold text-slate-200">${t.r}</td>
          <td class="p-2 leading-5">${chips || '<span class="text-slate-600">—</span>'}</td>
          <td class="p-2 font-mono">${arr}</td>
          <td class="p-2">${badge(r)}${r.justified ? `<div class="text-[10px] text-slate-400 mt-0.5 max-w-[140px]">${r.justified}</div>` : ""}</td>
          <td class="p-2 text-right whitespace-nowrap">
            ${!r.arrival ? `<button onclick="AlfaApp.controlArrival('${t.u}', 'manual')" class="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px]">📍 Llegó</button>` : ""}
            ${["CAIDO", "ADELANTADO", "SIN_REGISTRO"].includes(r.status) ? `<button onclick="AlfaApp.controlJustify('${t.u}')" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]">✎ Justificar</button>` : ""}
          </td>
        </tr>`;
      })
      .join("");

    const vehHtml = sum.vehicles
      .filter((v) => v.measured > 0 || v.noReg > 0)
      .slice(0, 44)
      .map(
        (v) => `
        <tr class="border-b border-slate-800 text-xs">
          <td class="p-2 font-black text-emerald-400">#${v.interno}</td>
          <td class="p-2 text-slate-400">${v.placa}</td>
          <td class="p-2 text-center">${v.measured}</td>
          <td class="p-2 text-center text-emerald-300">${v.ok}</td>
          <td class="p-2 text-center text-rose-300 font-bold">${v.late} <span class="opacity-70">(${v.lateMin}m)</span></td>
          <td class="p-2 text-center text-amber-300">${v.early}</td>
          <td class="p-2 text-center text-orange-300">${v.noReg}</td>
          <td class="p-2 text-right font-bold">${money(v.cost)}</td>
        </tr>`
      )
      .join("");

    const inp = "w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400";
    const lbl = "block text-[11px] font-bold uppercase text-slate-400 mb-1";

    el.innerHTML = `
      <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        <div class="bg-slate-800/70 border border-slate-700 rounded-xl p-3"><div class="text-[11px] uppercase text-slate-400 font-semibold">Vueltas medidas</div><div class="text-2xl font-black text-white">${T.measured}</div></div>
        <div class="bg-slate-800/70 border border-emerald-500/30 rounded-xl p-3"><div class="text-[11px] uppercase text-slate-400 font-semibold">A tiempo</div><div class="text-2xl font-black text-emerald-400">${T.ok}</div></div>
        <div class="bg-slate-800/70 border border-rose-500/30 rounded-xl p-3"><div class="text-[11px] uppercase text-slate-400 font-semibold">Caídas</div><div class="text-2xl font-black text-rose-400">${T.late} <span class="text-sm font-bold">(${T.lateMin} min)</span></div></div>
        <div class="bg-slate-800/70 border border-amber-500/30 rounded-xl p-3"><div class="text-[11px] uppercase text-slate-400 font-semibold">Adelantadas</div><div class="text-2xl font-black text-amber-400">${T.early} <span class="text-sm font-bold">(${T.earlyMin} min)</span></div></div>
        <div class="bg-slate-800/70 border border-slate-700 rounded-xl p-3"><div class="text-[11px] uppercase text-slate-400 font-semibold">Valor por caídos</div><div class="text-2xl font-black text-white">${money(T.cost)}</div></div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-4 space-y-4">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 space-y-3">
            <h3 class="font-black text-white text-sm">1. Registrar llegada a terminal (QR de la tirilla)</h3>
            <input id="ctl-scan" type="text" autocomplete="off" placeholder="Pase el lector USB aquí o pegue el código"
                   onkeydown="if(event.key==='Enter'){AlfaApp.controlScan(this.value);}" class="${inp} font-mono">
            <div class="flex gap-2">
              <button onclick="AlfaApp.controlToggleCamera()" class="flex-1 py-2 rounded-xl ${state.ctlStopCam ? "bg-rose-600" : "bg-indigo-600 hover:bg-indigo-500"} text-white text-xs font-bold">${state.ctlStopCam ? "⏹ Cerrar cámara" : "📷 Usar cámara / webcam"}</button>
            </div>
            <p class="text-[11px] text-slate-400">El lector USB funciona como un teclado: haga clic en la caja y pase la tirilla. Sin lector, use el botón <b>📍 Llegó</b> de la tabla.</p>
          </div>

          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 space-y-3">
            <h3 class="font-black text-white text-sm">2. Reglas de caídos</h3>
            <div class="grid grid-cols-3 gap-2">
              <div><label class="${lbl}">Tolerancia tarde (min)</label><input type="number" min="0" value="${cfg.lateTol}" onchange="AlfaApp.setControlCfg('lateTol', this.value)" class="${inp}"></div>
              <div><label class="${lbl}">Tolerancia adelanto</label><input type="number" min="0" value="${cfg.earlyTol}" onchange="AlfaApp.setControlCfg('earlyTol', this.value)" class="${inp}"></div>
              <div><label class="${lbl}">$ por min caído</label><input type="number" min="0" step="100" value="${cfg.valuePerMin}" onchange="AlfaApp.setControlCfg('valuePerMin', this.value)" class="${inp}"></div>
            </div>
          </div>

          <div class="bg-slate-800/60 border border-emerald-500/40 rounded-2xl p-4 space-y-3">
            <h3 class="font-black text-white text-sm">3. Puntos de control con QR (por WhatsApp)</h3>
            <div class="grid grid-cols-1 gap-2">
              <a href="puntos_control_qr.html" target="_blank" class="block text-center py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs">🖨 Imprimir QR de los puntos de control</a>
              <a href="APP_CONDUCTOR_ALFA.html" download="APP_CONDUCTOR_ALFA.html" class="block text-center py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs">📦 Descargar App del Conductor (pasar por WhatsApp)</a>
            </div>
            <div>
              <label class="${lbl}">WhatsApp del Despacho (para recibir reportes)</label>
              <input type="tel" value="${cfg.dispatchPhone || ""}" placeholder="3XX XXX XXXX" onchange="AlfaApp.setControlCfg('dispatchPhone', this.value)" class="${inp} font-mono">
            </div>
            <div>
              <label class="${lbl}">📥 Pegar reportes de WhatsApp de conductores</label>
              <textarea id="ctl-wa-import" rows="3" placeholder="Pegue aquí 1 o varios mensajes enviados por los conductores desde la app (con líneas ALFA|R|...)..." class="${inp} text-xs font-mono"></textarea>
              <button onclick="AlfaApp.controlImportWhatsApp()" class="w-full mt-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs">✔ Importar Lecturas de WhatsApp</button>
            </div>
            <details class="text-[11px] text-slate-400 pt-1 border-t border-slate-700/70">
              <summary class="cursor-pointer font-bold">Opcional: sincronización en la nube (Firebase)</summary>
              <div class="space-y-2 mt-2">
                <div><label class="${lbl}">URL de la app publicada</label>
                  <input type="text" value="${cfg.baseUrl}" placeholder="https://mi-dominio.com/AGENTE_DESPACHO_ALFA" onchange="AlfaApp.setControlCfg('baseUrl', this.value)" class="${inp}"></div>
                <div><label class="${lbl}">URL Firebase Realtime DB</label>
                  <input type="text" value="${cfg.cloudUrl}" placeholder="https://xxxx-default-rtdb.firebaseio.com" onchange="AlfaApp.setControlCfg('cloudUrl', this.value)" class="${inp}"></div>
                <div class="flex items-center justify-between">
                  <span class="${C.cloudEnabled() ? "text-emerald-400" : "text-slate-400"} font-bold">${C.cloudEnabled() ? "● Nube conectada" : "● Modo WhatsApp / Local"}</span>
                  <button onclick="AlfaApp.controlSyncNow()" class="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold">↻ Sincronizar</button>
                </div>
              </div>
            </details>
          </div>
        </div>

        <div class="lg:col-span-8 space-y-4">
          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 class="font-black text-white text-sm">Control de vueltas · hora real vs programada</h3>
              <div class="flex gap-2">
                <select onchange="AlfaApp.setControlFilter(this.value)" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white">
                  <option value="STARTED" ${state.ctlFilter === "STARTED" ? "selected" : ""}>Vueltas ya iniciadas</option>
                  <option value="ISSUES" ${state.ctlFilter === "ISSUES" ? "selected" : ""}>Solo con novedad</option>
                  <option value="ALL" ${state.ctlFilter === "ALL" ? "selected" : ""}>Todo el día</option>
                </select>
                <button onclick="AlfaApp.exportControlCSV()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">⬇ Excel (CSV)</button>
              </div>
            </div>
            <div class="overflow-x-auto max-h-[520px] overflow-y-auto">
              <table class="w-full text-left">
                <thead class="sticky top-0 bg-slate-900">
                  <tr class="text-[10px] uppercase text-slate-400 border-b border-slate-700">
                    <th class="p-2">Salida</th><th class="p-2">Vehículo</th><th class="p-2">Ruta</th>
                    <th class="p-2">Hora de paso por puntos</th><th class="p-2">Llegada real / prog.</th><th class="p-2">Estado</th><th class="p-2"></th>
                  </tr>
                </thead>
                <tbody>${rowsHtml || '<tr><td colspan="7" class="p-6 text-center text-slate-500 text-sm">Aún no hay vueltas para mostrar con este filtro.</td></tr>'}</tbody>
              </table>
            </div>
          </div>

          <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4">
            <h3 class="font-black text-white text-sm mb-2">Puntualidad por vehículo (hoy)</h3>
            <div class="overflow-x-auto max-h-72 overflow-y-auto">
              <table class="w-full text-left">
                <thead class="sticky top-0 bg-slate-900"><tr class="text-[10px] uppercase text-slate-400 border-b border-slate-700">
                  <th class="p-2">Interno</th><th class="p-2">Placa</th><th class="p-2 text-center">Medidas</th><th class="p-2 text-center">A tiempo</th>
                  <th class="p-2 text-center">Caídas</th><th class="p-2 text-center">Adelant.</th><th class="p-2 text-center">Sin lectura</th><th class="p-2 text-right">Valor</th></tr></thead>
                <tbody>${vehHtml || '<tr><td colspan="8" class="p-4 text-center text-slate-500 text-sm">Sin datos todavía.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    if (state.ctlFocusScan) {
      state.ctlFocusScan = false;
      const i = document.getElementById("ctl-scan");
      if (i) i.focus();
    }
  }

  async function pollWaBridgeStatus(forceRender = false) {
    if (!window.AlfaWhatsAppTV || !window.AlfaWhatsAppTV.bridge) return;
    const prevRunning = Boolean(state.waBridge.batch && state.waBridge.batch.running);
    const prevKey = `${state.waBridge.online}|${state.waBridge.status}|${state.waBridge.qrSeq || 0}|${
      state.waBridge.batch ? state.waBridge.batch.processed : 0
    }|${prevRunning}`;

    const res = await window.AlfaWhatsAppTV.bridge.status();
    if (!res || res.offline || !res.ok) {
      state.waBridge = {
        online: false,
        status: "OFFLINE",
        ready: false,
        user: null,
        qrDataUrl: null,
        qrSeq: 0,
        qrUpdatedAt: "",
        batch: { running: false, total: 0, processed: 0, sent: 0, failed: 0, currentLabel: "", results: [] }
      };
    } else {
      state.waBridge = {
        online: true,
        status: res.status || "STARTING",
        ready: Boolean(res.ready),
        user: res.user || null,
        qrDataUrl: res.qrDataUrl || null,
        qrSeq: res.qrSeq || 0,
        qrUpdatedAt: res.qrUpdatedAt || "",
        batch: res.batch || { running: false, total: 0, processed: 0, sent: 0, failed: 0, currentLabel: "", results: [] }
      };

      // Sincronizar tarjetas marcadas como enviadas durante o al finalizar un lote 1x1
      if (state.waBridge.batch.running || (prevRunning && !state.waBridge.batch.running)) {
        const bRes = await window.AlfaWhatsAppTV.bridge.batchStatus();
        if (bRes && bRes.ok && bRes.batch && Array.isArray(bRes.batch.results)) {
          bRes.batch.results.forEach((r) => {
            if (r.ok && r.cardId) {
              window.AlfaWhatsAppTV.markCardSent(
                state.dateStr,
                state.modality,
                state.shiftType,
                r.cardId,
                (r.at || "").slice(0, 5) || formatSecondsToHM(getCurrentSecondsOfDay())
              );
            }
          });
        }
        if (prevRunning && !state.waBridge.batch.running) {
          showToast(
            `✔ Envío 1×1 finalizado: ${state.waBridge.batch.sent} enviadas, ${state.waBridge.batch.failed} con error.`
          );
        }
      }
    }

    const nextKey = `${state.waBridge.online}|${state.waBridge.status}|${state.waBridge.qrSeq || 0}|${
      state.waBridge.batch ? state.waBridge.batch.processed : 0
    }|${Boolean(state.waBridge.batch && state.waBridge.batch.running)}`;

    if ((forceRender || prevKey !== nextKey) && state.activeTab === "whatsapp") {
      const active = document.activeElement;
      const typing = active && (active.tagName === "INPUT" || active.tagName === "SELECT") && active.closest("#panel-whatsapp-content");
      if (!typing) renderWhatsAppTab();
    }
  }

  // ==================== MÓDULO MAPA GPS EN TIEMPO REAL (OCAÑA) ====================
  let gpsMapInstance = null;
  let gpsMarkersMap = {};
  let gpsGeofenceGroup = null;
  let gpsHistoryLayer = null;

  const ADMIN_GPS_PIN_KEY = "alfa_admin_gps_pin_v1";
  const ADMIN_GPS_SESS_KEY = "alfa_admin_gps_unlocked_v1";

  function getAdminGpsPin() {
    try {
      return localStorage.getItem(ADMIN_GPS_PIN_KEY) || "ALFA2026";
    } catch (e) {
      return "ALFA2026";
    }
  }

  function isAdminGpsUnlocked() {
    try {
      return sessionStorage.getItem(ADMIN_GPS_SESS_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function getAdminGpsDataForDate(dateStr) {
    const d = dateStr || state.dateStr;
    if (state.gpsRouteHistoryByDate && state.gpsRouteHistoryByDate[d]) {
      return state.gpsRouteHistoryByDate[d];
    }
    if (d === state.dateStr && state.gpsRouteHistory && Object.keys(state.gpsRouteHistory).length) {
      return { routes: state.gpsRouteHistory, checkpoints: state.gpsOfflineCheckpoints || {} };
    }
    try {
      const raw = localStorage.getItem("alfa_gps_history_v1_" + d);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { routes: parsed.routes || {}, checkpoints: parsed.checkpoints || {} };
      }
    } catch (e) {}
    return { routes: {}, checkpoints: {} };
  }

  function clearAdminGpsHistoryMap() {
    if (gpsHistoryLayer && gpsMapInstance) {
      gpsHistoryLayer.clearLayers();
    }
  }

  function drawAdminGpsHistoryOnMap(interno, dateStr) {
    if (!isAdminGpsUnlocked() || !gpsMapInstance || typeof window.L === "undefined") return;
    if (!gpsHistoryLayer) {
      gpsHistoryLayer = window.L.layerGroup().addTo(gpsMapInstance);
    }
    gpsHistoryLayer.clearLayers();

    const data = getAdminGpsDataForDate(dateStr);
    const pts = (data.routes && data.routes[String(interno)]) || [];
    if (!pts.length) {
      showToast(`Sin trazado GPS descargado para Int #${interno} en ${dateStr}.`);
      return;
    }

    const latlngs = pts
      .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
      .map((p) => [p.lat, p.lng]);
    if (!latlngs.length) return;

    const poly = window.L.polyline(latlngs, {
      color: "#f59e0b",
      weight: 4,
      opacity: 0.9
    }).addTo(gpsHistoryLayer);

    // Marcador de inicio y fin
    const first = pts[0];
    const last = pts[pts.length - 1];
    window.L.circleMarker([first.lat, first.lng], {
      radius: 7,
      color: "#10b981",
      fillColor: "#10b981",
      fillOpacity: 1
    }).bindPopup(`<b>🟢 Inicio recorrido Int #${interno}</b><br>Hora: ${first.time || ""}`).addTo(gpsHistoryLayer);

    window.L.circleMarker([last.lat, last.lng], {
      radius: 7,
      color: "#ef4444",
      fillColor: "#ef4444",
      fillOpacity: 1
    }).bindPopup(`<b>🔴 Último punto Int #${interno}</b><br>Hora: ${last.time || ""}`).addTo(gpsHistoryLayer);

    // Marcadores en cada punto de control detectado
    pts.filter((p) => p.cpHit && p.checkpoint).forEach((cp) => {
      window.L.circleMarker([cp.lat, cp.lng], {
        radius: 6,
        color: "#38bdf8",
        fillColor: "#0284c7",
        fillOpacity: 0.95
      })
        .bindPopup(
          `<div style="font-family:system-ui;font-size:12px;">
            <b>📍 ${cp.checkpoint}</b><br>
            Vehículo: Int #${interno}<br>
            Hora exacta: <b>${cp.time || ""}</b><br>
            Velocidad: ${cp.speed || 0} km/h
          </div>`
        )
        .addTo(gpsHistoryLayer);
    });

    gpsMapInstance.fitBounds(poly.getBounds(), { padding: [35, 35], maxZoom: 16 });
  }

  function renderAdminGpsHistoryPanel() {
    const el = document.getElementById("gps-admin-history-panel");
    if (!el) return;

    if (!isAdminGpsUnlocked()) {
      el.innerHTML = `
        <div class="bg-slate-900/90 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-sm font-black text-amber-300">🔒 Historial de Recorridos GPS y Puntos de Control (Solo Administrador)</div>
            <div class="text-xs text-slate-400 mt-0.5">
              Visible únicamente desde el programa principal con clave de Administrador. Se bloquea automáticamente al cerrar la pestaña.
            </div>
          </div>
          <div class="flex items-center gap-2">
            <input id="admin-gps-pin-input" type="password" placeholder="Clave Admin (ej. ALFA2026)"
                   onkeydown="if(event.key==='Enter') AlfaApp.unlockAdminGpsHistory()"
                   class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white w-48">
            <button onclick="AlfaApp.unlockAdminGpsHistory()"
                    class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold">
              🔓 Desbloquear
            </button>
          </div>
        </div>
      `;
      return;
    }

    const dateStr = state.adminGpsDate || state.dateStr;
    const data = getAdminGpsDataForDate(dateStr);
    const routes = data.routes || {};
    const internosConDatos = Object.keys(routes).sort((a, b) => Number(a) - Number(b));

    if (!state.adminGpsInterno && internosConDatos.length) {
      state.adminGpsInterno = internosConDatos[0];
    }
    const selInt = state.adminGpsInterno || "";
    const allPts = (selInt && routes[selInt]) || [];
    const cpPts = allPts.filter((p) => p.cpHit || p.checkpoint);
    const onlyCp = Boolean(state.adminGpsOnlyCp);
    const rowsToShow = (onlyCp ? cpPts : allPts).slice(-120).reverse();
    const maxSpeed = allPts.reduce((m, p) => Math.max(m, Number(p.speed || 0)), 0);
    const firstTime = allPts.length ? (allPts[0].time || "--:--") : "--:--";
    const lastTime = allPts.length ? (allPts[allPts.length - 1].time || "--:--") : "--:--";

    const vehicleOptions = (state.plan ? state.plan.cards : []).map((c) => {
      const i = String(c.vehicle.interno);
      const count = (routes[i] || []).length;
      return `<option value="${i}" ${selInt === i ? "selected" : ""}>Int #${i} · ${c.vehicle.placa} (${count} pts)</option>`;
    }).join("");

    const tableRows = rowsToShow.map((p) => `
      <tr class="border-t border-slate-800/80 hover:bg-slate-800/40">
        <td class="px-2.5 py-1.5 font-mono text-amber-300 font-bold">${p.time || "--:--:--"}</td>
        <td class="px-2.5 py-1.5">
          ${
            p.checkpoint
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${p.cpHit ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" : "bg-sky-500/20 text-sky-300 border border-sky-500/30"}">📍 ${p.checkpoint}</span>`
              : `<span class="text-slate-500">En ruta</span>`
          }
        </td>
        <td class="px-2.5 py-1.5 font-mono text-slate-200">${Number(p.speed || 0)} km/h</td>
        <td class="px-2.5 py-1.5 font-mono text-[11px] text-slate-400">${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)}</td>
        <td class="px-2.5 py-1.5 font-mono text-[11px] text-slate-500">±${Number(p.accuracy || 0)}m</td>
      </tr>
    `).join("");

    el.innerHTML = `
      <div class="bg-slate-800/80 border border-amber-500/50 rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-sm font-black text-amber-300">🔓 Auditoría de Recorridos GPS Descargados (Solo Administrador)</div>
            <div class="text-[11px] text-slate-400">
              Vehículos con recorrido descargado el <strong>${dateStr}</strong>: <strong class="text-emerald-300">${internosConDatos.length}</strong>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="AlfaApp.changeAdminGpsPin()" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-bold">🔑 Cambiar Clave</button>
            <button onclick="AlfaApp.lockAdminGpsHistory()" class="px-2.5 py-1 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-rose-200 border border-rose-500/40 text-[11px] font-bold">🔒 Bloquear</button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <input type="date" value="${dateStr}" onchange="AlfaApp.fetchAdminGpsHistoryDate(this.value)"
                 class="md:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white">
          <select onchange="AlfaApp.setAdminGpsInterno(this.value)"
                  class="md:col-span-5 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white">
            <option value="">-- Seleccione vehículo --</option>
            ${vehicleOptions}
          </select>
          <div class="md:col-span-4 flex flex-wrap gap-1.5 justify-end">
            <button onclick="AlfaApp.fetchAdminGpsHistoryDate('${dateStr}')" class="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold">🔄 Descargar</button>
            <button onclick="AlfaApp.drawAdminGpsHistoryNow()" class="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold">🗺️ Ver Ruta</button>
            <button onclick="AlfaApp.clearAdminGpsHistoryNow()" class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold">🧹</button>
            <button onclick="AlfaApp.exportAdminGpsHistoryCsv()" class="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">📥 CSV</button>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Puntos GPS</div>
            <div class="text-base font-black text-white">${allPts.length}</div>
          </div>
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Puntos de Control</div>
            <div class="text-base font-black text-emerald-400">${allPts.filter((p) => p.cpHit).length}</div>
          </div>
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Ventana Horaria</div>
            <div class="text-xs font-mono font-bold text-amber-300 mt-1">${firstTime} → ${lastTime}</div>
          </div>
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Vel. Máxima</div>
            <div class="text-base font-black text-cyan-300">${maxSpeed} km/h</div>
          </div>
        </div>

        <div class="flex items-center justify-between text-xs">
          <label class="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input type="checkbox" ${onlyCp ? "checked" : ""} onchange="AlfaApp.setAdminGpsOnlyCp(this.checked)" class="accent-amber-500">
            <span>Mostrar solo pasos por Puntos de Control</span>
          </label>
          <span class="text-[11px] text-slate-400">Mostrando ${rowsToShow.length} de ${onlyCp ? cpPts.length : allPts.length} registros</span>
        </div>

        <div class="max-h-[260px] overflow-y-auto border border-slate-800 rounded-xl bg-slate-950/70">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-900 text-[10px] uppercase text-slate-400 sticky top-0">
              <tr>
                <th class="px-2.5 py-2">Hora</th>
                <th class="px-2.5 py-2">Punto de Control</th>
                <th class="px-2.5 py-2">Velocidad</th>
                <th class="px-2.5 py-2">Coordenadas</th>
                <th class="px-2.5 py-2">Precisión</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows || '<tr><td colspan="5" class="px-3 py-5 text-center text-slate-500">Aún no hay puntos GPS descargados para este vehículo en esta fecha.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function initGpsMapIfNeeded() {
    const mapEl = document.getElementById("gps-map-canvas");
    if (!mapEl || gpsMapInstance || typeof window.L === "undefined" || !window.AlfaGpsTracker) return;
    mapEl.innerHTML = "";
    gpsMapInstance = window.L.map("gps-map-canvas", { zoomControl: true }).setView(
      window.AlfaGpsTracker.OCANA_CENTER,
      14
    );

    // Capas de mapa 100% funcionales desde file:// (sin API Key ni error 403)
    const googleStreets = window.L.tileLayer(
      "https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
      {
        subdomains: ["0", "1", "2", "3"],
        attribution: "&copy; Google Maps · Alfa Ocaña",
        maxZoom: 20
      }
    );
    const googleHybrid = window.L.tileLayer(
      "https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
      {
        subdomains: ["0", "1", "2", "3"],
        attribution: "&copy; Google Satélite · Ocaña",
        maxZoom: 20
      }
    );
    const esriStreet = window.L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "&copy; Esri Calles · Ocaña",
        maxZoom: 19
      }
    );
    const esriSat = window.L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "&copy; Esri Satélite · Ocaña",
        maxZoom: 19
      }
    );

    googleStreets.addTo(gpsMapInstance);
    window.L.control
      .layers(
        {
          "🗺️ Calles Ocaña (Google)": googleStreets,
          "🛰️ Satélite + Calles": googleHybrid,
          "🏙️ Calles Esri": esriStreet,
          "🌍 Satélite Esri": esriSat
        },
        null,
        { position: "topright" }
      )
      .addTo(gpsMapInstance);

    gpsGeofenceGroup = window.L.layerGroup().addTo(gpsMapInstance);
    Object.values(window.AlfaGpsTracker.getEffectiveLandmarks()).forEach((lm) => {
      window.L.circle([lm.lat, lm.lng], {
        radius: lm.radiusM,
        color: "#38bdf8",
        fillColor: "#0284c7",
        fillOpacity: 0.14,
        weight: 1.5,
        dashArray: "4 4"
      })
        .bindTooltip(`📍 ${lm.name} (${lm.radiusM}m)`, { direction: "top" })
        .addTo(gpsGeofenceGroup);
    });
  }

  function getVehicleGpsEnrichedList() {
    if (!state.plan) return [];
    const minNow = getCurrentSecondsOfDay() / 60;
    const nowMs = Date.now();
    return state.plan.cards.map((card) => {
      const interno = String(card.vehicle.interno);
      const pos = state.gpsPositions[interno] || null;
      const activeTrip = card.trips.find((t) => minNow >= t.startMin && minNow < t.endMin) || null;
      const nextTrip = card.trips.find((t) => t.startMin > minNow) || null;
      const ageSec = pos ? Math.max(0, Math.round((nowMs - pos.ts) / 1000)) : null;
      const hasFreshSignal = pos && (pos.source === "SIM" || ageSec <= 180);

      let status = "SIN_SENAL";
      if (card.isBrokenDown) status = "VARADO";
      else if (hasFreshSignal && activeTrip) status = "EN_RUTA";
      else if (hasFreshSignal) status = "TERMINAL";

      return {
        card,
        interno,
        pos,
        activeTrip,
        nextTrip,
        ageSec,
        hasFreshSignal,
        status
      };
    });
  }

  function updateGpsMapMarkers() {
    if (!gpsMapInstance || typeof window.L === "undefined") return;
    const list = getVehicleGpsEnrichedList();
    const seen = new Set();

    list.forEach((item) => {
      if (!item.pos) return;
      if (state.gpsFilter !== "ALL" && item.status !== state.gpsFilter) {
        if (gpsMarkersMap[item.interno]) {
          gpsMapInstance.removeLayer(gpsMarkersMap[item.interno]);
          delete gpsMarkersMap[item.interno];
        }
        return;
      }

      seen.add(item.interno);
      const bg =
        item.status === "VARADO"
          ? "#e11d48"
          : item.activeTrip
          ? item.activeTrip.color || "#2563eb"
          : "#475569";
      const border = state.gpsSelectedInterno === item.interno ? "#facc15" : "#ffffff";

      const icon = window.L.divIcon({
        className: "alfa-gps-pin",
        html: `<div style="background:${bg};color:#fff;border:2.5px solid ${border};border-radius:999px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.55);">${item.interno}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });

      const ageTxt = item.pos.source === "SIM" ? "Simulado en vivo" : `Hace ${item.ageSec}s`;
      const routeTxt = item.activeTrip
        ? `<strong style="color:${bg}">${item.activeTrip.route}</strong> (${item.activeTrip.startHm} → ${item.activeTrip.endHm})`
        : item.nextTrip
        ? `En espera · Próx: ${item.nextTrip.startHm} ${item.nextTrip.route}`
        : "Jornada finalizada / En terminal";

      const popupHtml = `
        <div style="font-family:Inter,Arial,sans-serif;font-size:12px;min-width:190px;color:#0f172a;">
          <div style="font-weight:900;font-size:13px;">🚌 Interno #${item.interno} · ${item.card.cardId}</div>
          <div style="font-size:11px;color:#475569;">${item.card.vehicle.placa} · ${item.card.vehicle.conductor}</div>
          <hr style="margin:5px 0;border-color:#e2e8f0;">
          <div>${routeTxt}</div>
          <div style="margin-top:4px;font-size:11px;color:#334155;">
            Vel: <strong>${Math.round(item.pos.speed || 0)} km/h</strong> · ${ageTxt}
          </div>
        </div>
      `;

      if (gpsMarkersMap[item.interno]) {
        gpsMarkersMap[item.interno].setLatLng([item.pos.lat, item.pos.lng]);
        gpsMarkersMap[item.interno].setIcon(icon);
        gpsMarkersMap[item.interno].setPopupContent(popupHtml);
      } else {
        const marker = window.L.marker([item.pos.lat, item.pos.lng], { icon })
          .bindPopup(popupHtml)
          .addTo(gpsMapInstance);
        gpsMarkersMap[item.interno] = marker;
      }
    });

    Object.keys(gpsMarkersMap).forEach((k) => {
      if (!seen.has(k)) {
        gpsMapInstance.removeLayer(gpsMarkersMap[k]);
        delete gpsMarkersMap[k];
      }
    });
  }

  function renderGpsSideList() {
    const sideEl = document.getElementById("gps-side-list");
    if (!sideEl) return;
    const list = getVehicleGpsEnrichedList();
    const q = (state.gpsSearch || "").trim().toLowerCase();
    const filtered = list.filter((it) => {
      if (state.gpsFilter !== "ALL" && it.status !== state.gpsFilter) return false;
      if (!q) return true;
      return (
        it.interno.includes(q) ||
        String(it.card.vehicle.placa || "").toLowerCase().includes(q) ||
        String(it.card.vehicle.conductor || "").toLowerCase().includes(q) ||
        (it.activeTrip && it.activeTrip.route.toLowerCase().includes(q))
      );
    });

    const itemsHtml = filtered
      .map((it) => {
        const isSel = state.gpsSelectedInterno === it.interno;
        const badge =
          it.status === "VARADO"
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">VARADO</span>`
            : it.status === "EN_RUTA"
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">EN RUTA</span>`
            : it.status === "TERMINAL"
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 font-bold">TERMINAL</span>`
            : `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-500">SIN SEÑAL</span>`;
        return `
          <div onclick="AlfaApp.focusGpsVehicle('${it.interno}')"
               class="p-2.5 rounded-xl border cursor-pointer transition ${
                 isSel ? "bg-slate-800 border-amber-400" : "bg-slate-900/80 border-slate-800 hover:border-slate-600"
               }">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="font-black text-sm text-white">#${it.interno}</span>
                <span class="text-[11px] text-slate-400">${it.card.vehicle.placa}</span>
              </div>
              ${badge}
            </div>
            <div class="text-[11px] mt-1 truncate ${it.activeTrip ? "font-bold" : "text-slate-400"}" style="${
              it.activeTrip ? `color:${it.activeTrip.color}` : ""
            }">
              ${
                it.activeTrip
                  ? `${it.activeTrip.route} (${it.activeTrip.startHm}→${it.activeTrip.endHm})`
                  : it.nextTrip
                  ? `Próx: ${it.nextTrip.startHm} ${it.nextTrip.route}`
                  : "Sin turno próximo"
              }
            </div>
            ${
              it.pos
                ? `<div class="text-[10px] text-slate-500 mt-0.5 flex justify-between">
                     <span>Vel: ${Math.round(it.pos.speed || 0)} km/h</span>
                     <span>${it.pos.source === "SIM" ? "Simulado" : `Hace ${it.ageSec}s`}</span>
                   </div>`
                : ""
            }
          </div>`;
      })
      .join("");

    sideEl.innerHTML = `
      <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h4 class="text-sm font-extrabold text-white">Vehículos en Mapa (${filtered.length})</h4>
          <button onclick="AlfaApp.centerGpsOcana()" class="text-[11px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-bold">
            🎯 Centrar Ocaña
          </button>
        </div>
        <input type="text" placeholder="Buscar #interno, placa o ruta..." value="${state.gpsSearch}"
               oninput="AlfaApp.setGpsSearch(this.value)"
               class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-400">
        <div class="flex flex-wrap gap-1.5 text-[11px]">
          ${[
            { id: "ALL", lbl: "Todos" },
            { id: "EN_RUTA", lbl: "En Ruta" },
            { id: "TERMINAL", lbl: "Terminal" },
            { id: "SIN_SENAL", lbl: "Sin Señal" }
          ]
            .map(
              (f) =>
                `<button onclick="AlfaApp.setGpsFilter('${f.id}')" class="px-2 py-1 rounded-lg font-bold border ${
                  state.gpsFilter === f.id
                    ? "bg-blue-600 text-white border-blue-400"
                    : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-700"
                }">${f.lbl}</button>`
            )
            .join("")}
        </div>
        <div class="space-y-2 max-h-[560px] overflow-y-auto pr-1">
          ${itemsHtml || '<div class="text-xs text-slate-500 text-center py-6">Sin vehículos en este filtro.</div>'}
        </div>
      </div>
    `;
  }

  function renderGpsTab() {
    if (!window.AlfaGpsTracker || !state.plan) return;
    initGpsMapIfNeeded();

    const cfg = window.AlfaGpsTracker.getCfg();
    const list = getVehicleGpsEnrichedList();
    const inRouteCount = list.filter((x) => x.status === "EN_RUTA").length;
    const termCount = list.filter((x) => x.status === "TERMINAL").length;
    const noSigCount = list.filter((x) => x.status === "SIN_SENAL").length;

    const topEl = document.getElementById("gps-top-bar");
    if (topEl) {
      topEl.innerHTML = `
        <div class="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <span class="text-base font-black text-white">🗺️ Mapa GPS en Tiempo Real — Ocaña</span>
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${
                cfg.mode === "FIREBASE"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-400/40"
                  : cfg.mode === "TRACCAR"
                  ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                  : "bg-purple-500/20 text-purple-300 border border-purple-400/40"
              }">
                ${cfg.mode === "FIREBASE" ? "🔥 FIREBASE EN VIVO" : cfg.mode === "TRACCAR" ? "🛰️ TRACCAR API" : "🎮 MODO SIMULADOR"}
              </span>
            </div>
            <div class="text-xs text-slate-400 mt-1">
              En ruta: <strong class="text-emerald-400">${inRouteCount}</strong> ·
              Terminal: <strong class="text-slate-200">${termCount}</strong> ·
              Sin señal: <strong class="text-rose-400">${noSigCount}</strong>
              ${state.gpsLastSync ? ` · Última lectura: ${state.gpsLastSync}` : ""}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button onclick="AlfaApp.setGpsMode('SIM')"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      cfg.mode === "SIM" ? "bg-purple-600 text-white border-purple-400" : "bg-slate-900 text-slate-300 border-slate-700"
                    }">🎮 Simulador Ocaña</button>
            <button onclick="AlfaApp.setGpsMode('FIREBASE')"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      cfg.mode === "FIREBASE" ? "bg-amber-600 text-white border-amber-400" : "bg-slate-900 text-slate-300 border-slate-700"
                    }">🔥 Firebase Gratis (App)</button>
            <button onclick="AlfaApp.setGpsMode('TRACCAR')"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      cfg.mode === "TRACCAR" ? "bg-cyan-600 text-white border-cyan-400" : "bg-slate-900 text-slate-300 border-slate-700"
                    }">🛰️ Traccar (GPS Físico)</button>
            <button onclick="AlfaApp.refreshGpsNow()"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700">🔄</button>
          </div>
        </div>
        ${
          state.gpsError
            ? `<div class="mt-2 bg-rose-950/70 border border-rose-500/40 rounded-xl px-4 py-2.5 text-xs text-rose-200 font-semibold">⚠ ${state.gpsError}</div>`
            : ""
        }
      `;
    }

    const cfgEl = document.getElementById("gps-config-panel");
    if (cfgEl) {
      cfgEl.innerHTML = `
        <div class="bg-slate-800/60 border border-slate-700/70 rounded-2xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="text-sm font-extrabold text-white">⚙ Conector GPS en Tiempo Real (Firebase Gratis / Traccar)</h4>
            <label class="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input id="gps-auto-geo" type="checkbox" ${cfg.autoGeofence ? "checked" : ""} onchange="AlfaApp.saveGpsConfig()" class="accent-emerald-500">
              <span>Marcar Puntos de Control automáticamente por Geocerca GPS</span>
            </label>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div class="bg-slate-900/80 border border-amber-500/30 rounded-xl p-3 space-y-2">
              <div class="font-extrabold text-amber-300">🔥 Opción B: Firebase Realtime Database (100% Gratis · 44 celulares)</div>
              <input id="gps-fb-url" type="url" placeholder="https://tu-proyecto-default-rtdb.firebaseio.com" value="${cfg.firebaseUrl}"
                     class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white">
              <input id="gps-fb-auth" type="password" placeholder="Secreto/Token (opcional si reglas públicas)" value="${cfg.firebaseAuth}"
                     class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white">
              <div class="flex gap-2">
                <button onclick="AlfaApp.saveGpsConfig()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold">💾 Guardar</button>
                <button onclick="AlfaApp.testGpsFirebase()" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold">🧪 Probar Firebase</button>
              </div>
              <div class="text-[11px] text-slate-400 leading-snug">
                <strong>Cómo activarlo gratis (3 min):</strong> 1) Entra a <em>console.firebase.google.com</em> → Crear proyecto → <em>Realtime Database</em> (modo prueba). 2) Copia la URL aquí y en <strong>APP_CONDUCTOR_ALFA.html</strong>. 3) El conductor pulsa <em>"Activar GPS en Vivo"</em>.
              </div>
            </div>

            <div class="bg-slate-900/80 border border-cyan-500/30 rounded-xl p-3 space-y-2">
              <div class="font-extrabold text-cyan-300">🛰️ Opción A: Servidor Traccar (App Traccar Client / GPS 4G GT06)</div>
              <input id="gps-tr-url" type="url" placeholder="http://tu-servidor:8082" value="${cfg.traccarUrl}"
                     class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white">
              <div class="grid grid-cols-2 gap-2">
                <input id="gps-tr-user" type="text" placeholder="Usuario / Correo" value="${cfg.traccarUser}"
                       class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white">
                <input id="gps-tr-pass" type="password" placeholder="Contraseña" value="${cfg.traccarPass}"
                       class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white">
              </div>
              <button onclick="AlfaApp.saveGpsConfig()" class="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold">💾 Guardar Traccar</button>
              <div class="text-[11px] text-slate-400 leading-snug">
                Nombra cada dispositivo con el número interno (ej. <code>502</code> o <code>ALFA-502</code>) y aparecerá automáticamente vinculado a su tarjeta del día.
              </div>
            </div>
          </div>
        </div>
      `;
    }

    renderGpsSideList();
    updateGpsMapMarkers();
    renderAdminGpsHistoryPanel();
  }

  async function pollGpsPositions(forceRender = false) {
    if (!window.AlfaGpsTracker || !state.plan) return;
    const cfg = window.AlfaGpsTracker.getCfg();
    const minNow = getCurrentSecondsOfDay() / 60;

    if (cfg.mode === "SIM") {
      state.gpsPositions = window.AlfaGpsTracker.buildSimulatedPositions(state.plan, minNow);
      state.gpsError = "";
      state.gpsLastSync = formatSecondsToHMS(getCurrentSecondsOfDay());
    } else if (cfg.mode === "FIREBASE") {
      const res = await window.AlfaGpsTracker.fetchFirebasePositions(cfg);
      state.gpsPositions = res.positions || {};
      state.gpsError = res.ok ? "" : res.error || "Error leyendo Firebase";
      state.gpsLastSync = formatSecondsToHMS(getCurrentSecondsOfDay());
      if (res.ok && cfg.autoGeofence) {
        window.AlfaGpsTracker.checkAutoGeofences(state.plan, state.gpsPositions, state.dateStr, minNow);
      }
      // Descarga recorridos offline y puntos de control históricos sincronizados por los celulares
      if (res.ok && window.AlfaGpsTracker.fetchFirebaseOfflineRoutes) {
        const nowMs = Date.now();
        if (!state._lastOfflineRouteSyncMs || (nowMs - state._lastOfflineRouteSyncMs) >= 15000) {
          state._lastOfflineRouteSyncMs = nowMs;
          const hist = await window.AlfaGpsTracker.fetchFirebaseOfflineRoutes(cfg, state.dateStr);
          if (hist.ok) {
            state.gpsRouteHistory = hist.routes || {};
            state.gpsOfflineCheckpoints = hist.checkpoints || {};
            if (cfg.autoGeofence && window.AlfaGpsTracker.ingestOfflineCheckpoints) {
              window.AlfaGpsTracker.ingestOfflineCheckpoints(state.plan, state.gpsOfflineCheckpoints, state.dateStr);
            }
          }
        }
      }
    } else if (cfg.mode === "TRACCAR") {
      const res = await window.AlfaGpsTracker.fetchTraccarPositions(cfg);
      state.gpsPositions = res.positions || {};
      state.gpsError = res.ok ? "" : res.error || "Error leyendo Traccar";
      state.gpsLastSync = formatSecondsToHMS(getCurrentSecondsOfDay());
      if (res.ok && cfg.autoGeofence) {
        window.AlfaGpsTracker.checkAutoGeofences(state.plan, state.gpsPositions, state.dateStr, minNow);
      }
    }

    if (state.activeTab === "gps") {
      if (forceRender) {
        renderGpsTab();
      } else {
        const active = document.activeElement;
        const typing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && active.closest("[data-tab-panel='gps']");
        updateGpsMapMarkers();
        if (!typing) {
          renderGpsSideList();
          const topEl = document.getElementById("gps-top-bar");
          if (topEl && !document.getElementById("gps-fb-url")) renderGpsTab();
        }
      }
    }
  }

  // Inicialización al cargar el DOM
  document.addEventListener("DOMContentLoaded", () => {
    loadInitialState();
    regeneratePlan();
    tickClockAndAgent();
    setInterval(tickClockAndAgent, 1000);
    setInterval(() => {
      if (state.activeTab === "whatsapp" || (state.waBridge.batch && state.waBridge.batch.running)) {
        pollWaBridgeStatus(false);
      }
    }, 2500);
    setInterval(() => {
      if (!window.AlfaGpsTracker) return;
      const mode = window.AlfaGpsTracker.getCfg().mode;
      if (state.activeTab === "gps" || mode === "FIREBASE" || mode === "TRACCAR") {
        pollGpsPositions(false);
      }
    }, 5000);

    // Control de caídos: recibe lecturas de los celulares y refresca sin molestar si se está escribiendo
    if (window.AlfaControl) {
      const safeRefresh = () => {
        const a = document.activeElement;
        const typing = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && a.closest("#panel-control-content");
        if (state.activeTab === "control" && !typing && !state.ctlStopCam) renderControlTab();
      };
      window.AlfaControl.onChange(safeRefresh);
      setInterval(async () => {
        if (window.AlfaControl.cloudEnabled()) {
          await window.AlfaControl.flushOutbox();
          const changed = await window.AlfaControl.pullCheckins(state.dateStr);
          if (changed) safeRefresh();
        }
        if (state.activeTab === "control") safeRefresh();
      }, 5000);
    }
  });
})();
