// Motor de Cambios en Tiempo Real sobre Rutas y Viajes Disponibles del Día - Alfa S.A.
// Permite: agregar viajes extra, inyectar refuerzos por franja, cambiar hora, cambiar ruta,
// reasignar vehículo y cancelar/reactivar salidas específicas sin alterar el resto de la operación.

(function () {
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function rebuildCardMeta(card, modality) {
    card.trips.sort((a, b) => a.startMin - b.startMin);
    const total = card.trips.length;
    card.trips.forEach((t, idx) => {
      const meta = window.AlfaSchedulerEngine.getRouteMeta(modality, t.route);
      t.cardId = card.cardId;
      t.interno = card.vehicle.interno;
      t.placa = card.vehicle.placa;
      t.conductor = card.vehicle.conductor;
      t.capacidad = card.vehicle.capacidad || 14;
      t.routeCode = meta.code;
      t.color = meta.color;
      t.tripNumber = idx + 1;
      t.totalCardTrips = total;

      const nxt = card.trips[idx + 1];
      const isHookedAC =
        t.route === "AGUAS CLARAS" &&
        nxt &&
        nxt.route === "LLANO" &&
        nxt.startMin === t.startMin + 102;
      t.isHookedAC = isHookedAC;
      t.duration = isHookedAC ? 102 : meta.duration;
      t.endMin = t.startMin + t.duration;
      t.endHm = window.AlfaSchedulerEngine.minToHm(t.endMin);
      t.endAmPm = window.AlfaSchedulerEngine.formatAmPm(t.endHm);
      t.startAmPm = window.AlfaSchedulerEngine.formatAmPm(t.startHm);
      t.checkpoints = (meta.checkpoints || []).map((cp) => {
        const chm = window.AlfaSchedulerEngine.minToHm(t.startMin + cp.offset);
        return { label: cp.label, hm: chm, ampm: window.AlfaSchedulerEngine.formatAmPm(chm) };
      });
      t.nextRoute = nxt ? nxt.route : null;
      t.nextHm = nxt ? nxt.startHm : null;
      t.nextAmPm = nxt ? nxt.startAmPm : null;
      t.restMin = nxt ? Math.max(0, nxt.startMin - t.endMin) : null;
    });
  }

  function buildNewTripObject(modality, routeName, startHm, card, uid) {
    const E = window.AlfaSchedulerEngine;
    const meta = E.getRouteMeta(modality, routeName);
    const startMin = E.hmToMin(startHm);
    const endMin = startMin + meta.duration;
    const endHm = E.minToHm(endMin);
    return {
      uid: uid || `EXTRA_${card.cardId}_${startHm.replace(":", "")}_${Math.floor(Math.random() * 900 + 100)}`,
      cardId: card.cardId,
      tripNumber: card.trips.length + 1,
      totalCardTrips: card.trips.length + 1,
      interno: card.vehicle.interno,
      placa: card.vehicle.placa,
      conductor: card.vehicle.conductor,
      capacidad: card.vehicle.capacidad || 14,
      route: routeName,
      routeCode: meta.code,
      color: meta.color,
      startHm,
      startAmPm: E.formatAmPm(startHm),
      startMin,
      duration: meta.duration,
      endHm,
      endAmPm: E.formatAmPm(endHm),
      endMin,
      nextRoute: null,
      nextHm: null,
      nextAmPm: null,
      restMin: null,
      isHookedAC: false,
      isCustomAdded: true,
      checkpoints: (meta.checkpoints || []).map((cp) => {
        const chm = E.minToHm(startMin + cp.offset);
        return { label: cp.label, hm: chm, ampm: E.formatAmPm(chm) };
      })
    };
  }

  // Encuentra el mejor vehículo libre para un nuevo viaje o cambio (cero solapamientos + reglas anti-fatiga)
  function findBestCardForSlot(plan, routeName, startHm, excludeCardId) {
    const E = window.AlfaSchedulerEngine;
    const I = window.AlfaIncidentsEngine;
    const meta = E.getRouteMeta(plan.modality, routeName);
    const startMin = E.hmToMin(startHm);
    const dummy = { route: routeName, startMin, endMin: startMin + meta.duration };

    const candidates = [];
    plan.cards.forEach((c) => {
      if (c.isBrokenDown) return;
      if (excludeCardId && c.cardId === excludeCardId) return;
      const check = I
        ? I.canInsertTripsIntoCard(plan.modality, c.trips, [dummy])
        : { ok: !c.trips.some((t) => !(dummy.endMin <= t.startMin || dummy.startMin >= t.endMin)) };
      if (check.ok) {
        candidates.push({ card: c, score: c.trips.length * 100 + (c.trips.length ? c.trips[c.trips.length - 1].endMin * 0.05 : 0) });
      }
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.score - b.score);
      return { card: candidates[0].card, clean: true };
    }

    // Fallback: si todos tienen restricción anti-fatiga, buscar al menos uno sin solapamiento horario
    const noOverlap = plan.cards.filter(
      (c) =>
        !c.isBrokenDown &&
        (!excludeCardId || c.cardId !== excludeCardId) &&
        !c.trips.some((t) => !(dummy.endMin <= t.startMin || dummy.startMin >= t.endMin))
    );
    if (noOverlap.length > 0) {
      noOverlap.sort((a, b) => a.trips.length - b.trips.length);
      return { card: noOverlap[0], clean: false };
    }
    return null;
  }

  // Aplica todas las ediciones en tiempo real (modificar hora/ruta/vehículo, cancelar/reactivar, agregar extra) sobre el plan
  function applyLiveEditsToPlan(basePlan, editsState) {
    const plan = clone(basePlan);
    const edits = editsState || { cancelled: {}, modified: {}, added: [] };
    const cancelledMap = edits.cancelled || {};
    const modifiedMap = edits.modified || {};
    const addedList = edits.added || [];
    const E = window.AlfaSchedulerEngine;

    plan.cancelledTrips = [];
    plan.liveEditsCount =
      Object.keys(cancelledMap).length +
      Object.keys(modifiedMap).length +
      addedList.length;

    // 1. Aplicar cancelaciones y modificaciones a viajes existentes
    const movedToAnotherCard = [];

    plan.cards.forEach((card) => {
      const kept = [];
      card.trips.forEach((t) => {
        if (cancelledMap[t.uid]) {
          plan.cancelledTrips.push({
            ...t,
            isCancelled: true,
            cancelReason: cancelledMap[t.uid].reason || "Cancelado en vivo"
          });
          return;
        }

        const mod = modifiedMap[t.uid];
        if (mod) {
          if (mod.route) t.route = mod.route;
          if (mod.startHm) {
            t.startHm = mod.startHm;
            t.startMin = E.hmToMin(mod.startHm);
          }
          const meta = E.getRouteMeta(plan.modality, t.route);
          t.duration = meta.duration;
          t.endMin = t.startMin + t.duration;
          t.endHm = E.minToHm(t.endMin);
          t.isModifiedLive = true;

          if (mod.targetInterno && String(mod.targetInterno) !== String(card.vehicle.interno)) {
            movedToAnotherCard.push({ trip: t, targetInterno: String(mod.targetInterno) });
            return;
          }
        }
        kept.push(t);
      });
      card.trips = kept;
    });

    // Reubicar viajes que cambiaron de vehículo
    movedToAnotherCard.forEach(({ trip, targetInterno }) => {
      const destCard = plan.cards.find((c) => String(c.vehicle.interno) === targetInterno);
      if (destCard) {
        destCard.trips.push(trip);
      } else if (plan.cards[0]) {
        plan.cards[0].trips.push(trip);
      }
    });

    // 2. Aplicar viajes extra agregados en tiempo real
    addedList.forEach((addItem) => {
      if (cancelledMap[addItem.uid]) return;
      const mod = modifiedMap[addItem.uid] || {};
      const finalRoute = mod.route || addItem.route;
      const finalHm = mod.startHm || addItem.startHm;
      const desiredInterno = mod.targetInterno || addItem.interno;

      let destCard = null;
      if (desiredInterno && desiredInterno !== "AUTO") {
        destCard = plan.cards.find((c) => String(c.vehicle.interno) === String(desiredInterno));
      }
      if (!destCard) {
        const best = findBestCardForSlot(plan, finalRoute, finalHm, null);
        destCard = best ? best.card : plan.cards.find((c) => !c.isBrokenDown) || plan.cards[0];
      }
      if (!destCard) return;

      const tripObj = buildNewTripObject(plan.modality, finalRoute, finalHm, destCard, addItem.uid);
      destCard.trips.push(tripObj);

      // Si es AGUAS CLARAS y el usuario pidió enganchar LLANO (+102 min), agregar también el enganche
      if (finalRoute === "AGUAS CLARAS" && addItem.hookLlano) {
        const llanoHm = E.minToHm(E.hmToMin(finalHm) + 102);
        const llanoTrip = buildNewTripObject(
          plan.modality,
          "LLANO",
          llanoHm,
          destCard,
          `${addItem.uid}_LLANO`
        );
        destCard.trips.push(llanoTrip);
      }
    });

    // 3. Recalcular metadatos, lista cronológica maestra y conteos de auditoría
    const allDispatches = [];
    const routeCounts = {};
    let overlaps = 0;

    plan.cards.forEach((card) => {
      rebuildCardMeta(card, plan.modality);
      for (let i = 0; i < card.trips.length; i++) {
        const t = card.trips[i];
        routeCounts[t.route] = (routeCounts[t.route] || 0) + 1;
        allDispatches.push(t);
        if (i + 1 < card.trips.length && t.endMin > card.trips[i + 1].startMin) {
          overlaps++;
        }
      }
    });

    allDispatches.sort((a, b) => a.startMin - b.startMin || String(a.interno).localeCompare(String(b.interno)));
    allDispatches.forEach((d, idx) => {
      d.globalSeq = idx + 1;
    });

    plan.dispatches = allDispatches;
    plan.audit.routeCounts = routeCounts;
    plan.audit.totalAssigned = allDispatches.length;
    plan.audit.overlaps = overlaps;
    plan.audit.isClean = overlaps === 0 && plan.audit.consecViolations === 0;

    return plan;
  }

  // Lista todos los vehículos con su estado de compatibilidad para un viaje puntual (usado en el selector en vivo)
  function getVehicleOptionsForSlot(plan, routeName, startHm, currentUid) {
    const E = window.AlfaSchedulerEngine;
    const I = window.AlfaIncidentsEngine;
    const meta = E.getRouteMeta(plan.modality, routeName);
    const startMin = E.hmToMin(startHm);
    const dummy = { route: routeName, startMin, endMin: startMin + meta.duration };

    return plan.cards
      .filter((c) => !c.isBrokenDown)
      .map((c) => {
        const otherTrips = c.trips.filter((t) => t.uid !== currentUid);
        const check = I
          ? I.canInsertTripsIntoCard(plan.modality, otherTrips, [dummy])
          : { ok: true };
        return {
          interno: c.vehicle.interno,
          cardId: c.cardId,
          placa: c.vehicle.placa,
          tripsCount: otherTrips.length,
          ok: check.ok,
          reason: check.ok ? "Libre" : check.reason
        };
      })
      .sort((a, b) => (a.ok === b.ok ? a.tripsCount - b.tripsCount : a.ok ? -1 : 1));
  }

  window.AlfaLiveTrips = {
    applyLiveEditsToPlan,
    findBestCardForSlot,
    getVehicleOptionsForSlot
  };
})();
