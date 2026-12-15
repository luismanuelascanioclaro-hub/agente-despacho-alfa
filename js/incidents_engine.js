// Motor Quirúrgico de Gestión de Carros Varados, Relevos e Intercambio de Vueltas en Tiempo Real - Alfa S.A.

(function () {
  function clonePlan(basePlan) {
    return JSON.parse(JSON.stringify(basePlan));
  }

  // Valida si insertar uno o dos viajes en una tarjeta cumple 0 solapamientos y reglas anti-fatiga
  function canInsertTripsIntoCard(modality, cardTrips, candidateTrips) {
    const combined = [...cardTrips, ...candidateTrips].sort((a, b) => a.startMin - b.startMin);

    // 1. Cero solapamientos estrictos
    for (let i = 0; i < combined.length - 1; i++) {
      if (combined[i].endMin > combined[i + 1].startMin) {
        return { ok: false, reason: "Solapamiento de horario" };
      }
    }

    // 2. Límites diarios de fatiga
    const hatCount = combined.filter((t) => t.route === "HATILLO").length;
    if (hatCount > 1) return { ok: false, reason: "Excede máximo 1 Hatillo diario" };

    const ermCount = combined.filter((t) => t.route === "ERMITA").length;
    if (ermCount > 2) return { ok: false, reason: "Excede máximo 2 Ermitas diarias" };

    // 3. Bloqueos anti-consecutivos inmediatos
    for (let i = 0; i < combined.length - 1; i++) {
      const r1 = combined[i].route;
      const r2 = combined[i + 1].route;
      const gap = combined[i + 1].startMin - combined[i].endMin;

      if (r1 === "ERMITA" && r2 === "ERMITA") {
        return { ok: false, reason: "Doble Ermita consecutiva" };
      }
      if (modality === "DIRECTOS") {
        if ((r1 === "HATILLO" && r2 === "NUEVA ESPAÑA") || (r2 === "HATILLO" && r1 === "NUEVA ESPAÑA")) {
          return { ok: false, reason: "Hatillo y Nueva España consecutivos" };
        }
        if ((r1 === "CIRCUNVALAR UFPS" && r2 === "NUEVA ESPAÑA") || (r2 === "CIRCUNVALAR UFPS" && r1 === "NUEVA ESPAÑA")) {
          return { ok: false, reason: "Circunvalar y Nueva España consecutivos" };
        }
      } else {
        if (((r1 === "HATILLO" && r2 === "NUEVA ESPAÑA") || (r2 === "HATILLO" && r1 === "NUEVA ESPAÑA")) && gap < 45) {
          return { ok: false, reason: "Hatillo y Nueva España pegados" };
        }
      }
    }

    return { ok: true };
  }

  function scoreReceiverCard(cardTrips, candidateTrips) {
    const firstNew = candidateTrips[0];
    const lastNew = candidateTrips[candidateTrips.length - 1];

    let prevEnd = 5 * 60;
    let nextStart = 21 * 60;

    for (const t of cardTrips) {
      if (t.endMin <= firstNew.startMin) prevEnd = Math.max(prevEnd, t.endMin);
      if (t.startMin >= lastNew.endMin) nextStart = Math.min(nextStart, t.startMin);
    }

    const beforeSlack = firstNew.startMin - prevEnd;
    const afterSlack = nextStart - lastNew.endMin;
    const minSlack = Math.min(beforeSlack, afterSlack);
    return cardTrips.length * 100 - Math.min(minSlack, 120);
  }

  function rebuildCardTripMetadata(card) {
    card.trips.sort((a, b) => a.startMin - b.startMin);
    const total = card.trips.length;
    card.trips.forEach((t, idx) => {
      t.cardId = card.cardId;
      t.interno = card.vehicle.interno;
      t.placa = card.vehicle.placa;
      t.conductor = card.vehicle.conductor;
      t.capacidad = card.vehicle.capacidad || 14;
      t.tripNumber = idx + 1;
      t.totalCardTrips = total;
      const nxt = card.trips[idx + 1];
      t.nextRoute = nxt ? nxt.route : null;
      t.nextHm = nxt ? nxt.startHm : null;
      t.nextAmPm = nxt ? nxt.startAmPm : null;
      t.restMin = nxt ? Math.max(0, nxt.startMin - t.endMin) : null;
    });
  }

  // Re-encadena en caliente todas las salidas >= cutMin entre los vehículos activos sanos, congelando 100% el pasado (< cutMin)
  function rebalanceFuturePoolAcrossHealthyCards(plan, cutMin, brokenInterno, dispatchedMap) {
    const healthyCards = plan.cards.filter((c) => !c.isBrokenDown);
    const futurePool = [];

    // Extraer salidas futuras no despachadas de las tarjetas sanas + las huérfanas pendientes
    healthyCards.forEach((card) => {
      const frozen = [];
      card.trips.forEach((t) => {
        if ((dispatchedMap && dispatchedMap[t.uid]) || t.startMin < cutMin) {
          frozen.push(t);
        } else {
          futurePool.push({ ...t, originalOwnerInterno: card.vehicle.interno });
        }
      });
      card.trips = frozen;
    });

    // También incluir las huérfanas que habían quedado sin hueco directo
    while (plan.orphanUnassigned.length > 0) {
      const orph = plan.orphanUnassigned.shift();
      futurePool.push({ ...orph, originalOwnerInterno: brokenInterno });
    }

    // Si en Aguas Claras hay pares AC + Llano (+102m), procesarlos juntos desde el inicio de AC
    const hookedLlanoUids = new Set();
    const groupedFuture = [];
    futurePool.sort((a, b) => a.startMin - b.startMin);

    for (let i = 0; i < futurePool.length; i++) {
      const cur = futurePool[i];
      if (hookedLlanoUids.has(cur.uid)) continue;
      if (cur.route === "AGUAS CLARAS") {
        const partner = futurePool.find(
          (x) =>
            !hookedLlanoUids.has(x.uid) &&
            x.route === "LLANO" &&
            x.startMin === cur.startMin + 102 &&
            x.originalOwnerInterno === cur.originalOwnerInterno
        );
        if (partner) {
          hookedLlanoUids.add(partner.uid);
          groupedFuture.push([cur, partner]);
          continue;
        }
      }
      groupedFuture.push([cur]);
    }

    const prioMap = {
      "AGUAS CLARAS": 0,
      "NUEVA ESPAÑA": 1,
      "HATILLO": 2,
      "CIRCUNVALAR UFPS": 3,
      "DIRECTO UFPS": 4,
      "JUAN XXIII": 4,
      "LLANO": 4,
      "ERMITA": 5
    };
    groupedFuture.sort(
      (a, b) => a[0].startMin - b[0].startMin || (prioMap[a[0].route] ?? 4) - (prioMap[b[0].route] ?? 4)
    );

    const newReassignments = [];
    const stillUnassigned = [];

    groupedFuture.forEach((group) => {
      const eligible = [];
      healthyCards.forEach((card) => {
        const check = canInsertTripsIntoCard(plan.modality, card.trips, group);
        if (check.ok) {
          // Preferir conservar el dueño original si está libre para minimizar cambios, y balancear vueltas
          const sameOwnerBonus =
            String(card.vehicle.interno) === String(group[0].originalOwnerInterno) ? -15 : 0;
          const lastEnd = card.trips.length ? card.trips[card.trips.length - 1].endMin : 0;
          eligible.push({
            card,
            score: card.trips.length * 60 + lastEnd * 0.1 + sameOwnerBonus
          });
        }
      });

      if (eligible.length > 0) {
        eligible.sort((a, b) => a.score - b.score);
        const winner = eligible[0].card;
        group.forEach((gt) => {
          if (String(gt.originalOwnerInterno) === String(brokenInterno)) {
            gt.reassignedFrom = brokenInterno;
            gt.isReliefTrip = true;
            newReassignments.push({
              uid: gt.uid,
              route: gt.route,
              startHm: gt.startHm,
              endHm: gt.endHm,
              fromInterno: brokenInterno,
              toInterno: winner.vehicle.interno,
              toPlaca: winner.vehicle.placa,
              toCardId: winner.cardId,
              toConductor: winner.vehicle.conductor
            });
          }
          delete gt.originalOwnerInterno;
          winner.trips.push(gt);
        });
      } else {
        group.forEach((gt) => {
          delete gt.originalOwnerInterno;
          stillUnassigned.push(gt);
          plan.orphanUnassigned.push(gt);
        });
      }
    });

    healthyCards.forEach((c) => rebuildCardTripMetadata(c));
    return { newReassignments, stillUnassigned };
  }

  // Aplica todas las novedades activas del día sobre el plan base
  function applyIncidentsToPlan(basePlan, incidentsList, fullFleet, dispatchedMap) {
    const plan = clonePlan(basePlan);
    plan.incidentsSummary = [];
    plan.orphanUnassigned = [];

    if (!incidentsList || !incidentsList.length) {
      return plan;
    }

    const brokenInternos = new Set();

    incidentsList.forEach((inc) => {
      if (!inc || inc.resolved) return;

      if (inc.type === "BREAKDOWN_REDISTRIBUTE" || inc.type === "BREAKDOWN_DIRECT_GAPS_ONLY") {
        const targetCard = plan.cards.find((c) => String(c.vehicle.interno) === String(inc.interno));
        if (!targetCard) return;

        brokenInternos.add(String(inc.interno));
        targetCard.isBrokenDown = true;
        targetCard.breakdownHm = inc.fromHm;
        targetCard.breakdownReason = inc.reason || "Falla mecánica / Novedad en vía";

        const cutMin = window.AlfaSchedulerEngine.hmToMin(inc.fromHm);
        const keptTrips = [];
        const orphanTrips = [];

        targetCard.trips.forEach((t) => {
          if ((dispatchedMap && dispatchedMap[t.uid]) || t.startMin < cutMin) {
            keptTrips.push(t);
          } else {
            orphanTrips.push(t);
          }
        });

        targetCard.trips = keptTrips;
        rebuildCardTripMetadata(targetCard);

        // Paso 1: Intentar insertar directamente en huecos libres sin mover ningún turno de los demás carros
        const orphanGroups = [];
        for (let i = 0; i < orphanTrips.length; i++) {
          const cur = orphanTrips[i];
          const nxt = orphanTrips[i + 1];
          if (cur.route === "AGUAS CLARAS" && nxt && nxt.route === "LLANO" && nxt.startMin === cur.startMin + 102) {
            orphanGroups.push([cur, nxt]);
            i++;
          } else {
            orphanGroups.push([cur]);
          }
        }

        const reassignments = [];
        let couldNotAssign = [];

        orphanGroups.forEach((group) => {
          const candidates = [];
          plan.cards.forEach((candCard) => {
            if (candCard.isBrokenDown || brokenInternos.has(String(candCard.vehicle.interno))) return;
            if (String(candCard.vehicle.interno) === String(inc.interno)) return;
            const check = canInsertTripsIntoCard(plan.modality, candCard.trips, group);
            if (check.ok) {
              candidates.push({
                card: candCard,
                score: scoreReceiverCard(candCard.trips, group)
              });
            }
          });

          if (candidates.length > 0) {
            candidates.sort((a, b) => a.score - b.score);
            const winner = candidates[0].card;
            group.forEach((gt) => {
              gt.reassignedFrom = inc.interno;
              gt.isReliefTrip = true;
              winner.trips.push(gt);
              reassignments.push({
                uid: gt.uid,
                route: gt.route,
                startHm: gt.startHm,
                endHm: gt.endHm,
                fromInterno: inc.interno,
                toInterno: winner.vehicle.interno,
                toPlaca: winner.vehicle.placa,
                toCardId: winner.cardId,
                toConductor: winner.vehicle.conductor
              });
            });
            rebuildCardTripMetadata(winner);
          } else {
            group.forEach((gt) => {
              gt.orphanFrom = inc.interno;
              couldNotAssign.push(gt);
              plan.orphanUnassigned.push(gt);
            });
          }
        });

        // Paso 2: Si quedaron vueltas sin hueco directo y el modo es BREAKDOWN_REDISTRIBUTE,
        // re-encadenar en caliente desde cutMin hacia adelante para cubrir el 100% de las rutas sin perder salidas
        if (couldNotAssign.length > 0 && inc.type === "BREAKDOWN_REDISTRIBUTE") {
          const reb = rebalanceFuturePoolAcrossHealthyCards(
            plan,
            cutMin,
            inc.interno,
            dispatchedMap
          );
          reassignments.push(...reb.newReassignments);
          couldNotAssign = reb.stillUnassigned;
        }

        reassignments.sort((a, b) => window.AlfaSchedulerEngine.hmToMin(a.startHm) - window.AlfaSchedulerEngine.hmToMin(b.startHm));

        plan.incidentsSummary.push({
          id: inc.id,
          type: inc.type,
          interno: inc.interno,
          placa: targetCard.vehicle.placa,
          cardId: targetCard.cardId,
          fromHm: inc.fromHm,
          reason: targetCard.breakdownReason,
          reassignments,
          unassignedOrphans: couldNotAssign
        });
      } else if (inc.type === "BREAKDOWN_RELIEF_BUS") {
        const targetCard = plan.cards.find((c) => String(c.vehicle.interno) === String(inc.interno));
        if (!targetCard) return;

        brokenInternos.add(String(inc.interno));
        targetCard.isBrokenDown = true;
        targetCard.breakdownHm = inc.fromHm;
        targetCard.breakdownReason = inc.reason || "Relevado por vehículo suplente";

        const cutMin = window.AlfaSchedulerEngine.hmToMin(inc.fromHm);
        const keptTrips = [];
        const transferredTrips = [];

        targetCard.trips.forEach((t) => {
          if ((dispatchedMap && dispatchedMap[t.uid]) || t.startMin < cutMin) {
            keptTrips.push(t);
          } else {
            transferredTrips.push(t);
          }
        });

        targetCard.trips = keptTrips;
        rebuildCardTripMetadata(targetCard);

        const reliefVeh =
          (fullFleet || []).find((v) => String(v.interno) === String(inc.reliefInterno)) || {
            interno: String(inc.reliefInterno),
            placa: inc.reliefPlaca || "RELEVO",
            conductor: inc.reliefConductor || "CONDUCTOR DE RELEVO",
            telefono: inc.reliefTelefono || "",
            capacidad: 14
          };

        let receiverCard = plan.cards.find((c) => String(c.vehicle.interno) === String(reliefVeh.interno));
        const reassignments = [];
        const couldNotAssign = [];

        if (!receiverCard) {
          receiverCard = {
            cardId: `${targetCard.cardId}-REL`,
            isReliefCard: true,
            vehicle: JSON.parse(JSON.stringify(reliefVeh)),
            trips: []
          };
          plan.cards.push(receiverCard);
        }

        transferredTrips.forEach((gt) => {
          const check = canInsertTripsIntoCard(plan.modality, receiverCard.trips, [gt]);
          if (check.ok) {
            gt.reassignedFrom = inc.interno;
            gt.isReliefTrip = true;
            receiverCard.trips.push(gt);
            reassignments.push({
              uid: gt.uid,
              route: gt.route,
              startHm: gt.startHm,
              endHm: gt.endHm,
              fromInterno: inc.interno,
              toInterno: receiverCard.vehicle.interno,
              toPlaca: receiverCard.vehicle.placa,
              toCardId: receiverCard.cardId,
              toConductor: receiverCard.vehicle.conductor
            });
          } else {
            couldNotAssign.push(gt);
            plan.orphanUnassigned.push(gt);
          }
        });

        rebuildCardTripMetadata(receiverCard);

        plan.incidentsSummary.push({
          id: inc.id,
          type: inc.type,
          interno: inc.interno,
          placa: targetCard.vehicle.placa,
          cardId: targetCard.cardId,
          reliefInterno: receiverCard.vehicle.interno,
          reliefCardId: receiverCard.cardId,
          fromHm: inc.fromHm,
          reason: targetCard.breakdownReason,
          reassignments,
          unassignedOrphans: couldNotAssign
        });
      } else if (inc.type === "SINGLE_TRIP_TRANSFER") {
        const fromCard = plan.cards.find((c) => String(c.vehicle.interno) === String(inc.fromInterno));
        const toCard = plan.cards.find((c) => String(c.vehicle.interno) === String(inc.toInterno));
        if (!fromCard || !toCard) return;

        const tIdx = fromCard.trips.findIndex((t) => t.uid === inc.tripUid);
        if (tIdx === -1) return;

        const tripObj = fromCard.trips[tIdx];
        const check = canInsertTripsIntoCard(plan.modality, toCard.trips, [tripObj]);
        if (!check.ok) return;

        fromCard.trips.splice(tIdx, 1);
        tripObj.reassignedFrom = inc.fromInterno;
        tripObj.isReliefTrip = true;
        toCard.trips.push(tripObj);

        rebuildCardTripMetadata(fromCard);
        rebuildCardTripMetadata(toCard);

        plan.incidentsSummary.push({
          id: inc.id,
          type: inc.type,
          interno: inc.fromInterno,
          placa: fromCard.vehicle.placa,
          cardId: fromCard.cardId,
          fromHm: tripObj.startHm,
          reason: inc.reason || `Cambio de vuelta ${tripObj.startHm} (${tripObj.route})`,
          reassignments: [
            {
              uid: tripObj.uid,
              route: tripObj.route,
              startHm: tripObj.startHm,
              endHm: tripObj.endHm,
              fromInterno: inc.fromInterno,
              toInterno: toCard.vehicle.interno,
              toPlaca: toCard.vehicle.placa,
              toCardId: toCard.cardId,
              toConductor: toCard.vehicle.conductor
            }
          ],
          unassignedOrphans: []
        });
      }
    });

    const allDispatches = [];
    plan.cards.forEach((c) => {
      c.trips.forEach((t) => allDispatches.push(t));
    });
    allDispatches.sort((a, b) => a.startMin - b.startMin || String(a.interno).localeCompare(String(b.interno)));
    allDispatches.forEach((d, idx) => {
      d.globalSeq = idx + 1;
    });
    plan.dispatches = allDispatches;

    let overlaps = 0;
    plan.cards.forEach((c) => {
      for (let i = 0; i < c.trips.length - 1; i++) {
        if (c.trips[i].endMin > c.trips[i + 1].startMin) overlaps++;
      }
    });
    plan.audit.overlaps = overlaps;
    plan.audit.totalAssigned = allDispatches.length;

    return plan;
  }

  function findEligibleReceiversForTrip(plan, tripUid) {
    let sourceCard = null;
    let tripObj = null;
    for (const c of plan.cards) {
      const f = c.trips.find((t) => t.uid === tripUid);
      if (f) {
        sourceCard = c;
        tripObj = f;
        break;
      }
    }
    if (!tripObj || !sourceCard) return [];

    const results = [];
    plan.cards.forEach((c) => {
      if (c.isBrokenDown || c.cardId === sourceCard.cardId) return;
      const check = canInsertTripsIntoCard(plan.modality, c.trips, [tripObj]);
      if (check.ok) {
        results.push({
          cardId: c.cardId,
          interno: c.vehicle.interno,
          placa: c.vehicle.placa,
          conductor: c.vehicle.conductor,
          currentTrips: c.trips.length,
          score: scoreReceiverCard(c.trips, [tripObj])
        });
      }
    });
    results.sort((a, b) => a.score - b.score);
    return results;
  }

  function buildSupportWhatsAppText(reassignment, dateStr, modalityLabel, reason) {
    return [
      `🚨 *AVISO DE RELEVO / APOYO - ALFA S.A.*`,
      `📅 *Fecha:* ${dateStr} | *Modalidad:* ${modalityLabel}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🚌 *VEHÍCULO DE APOYO:* *Interno #${reassignment.toInterno}* (${reassignment.toPlaca}) · Tarjeta ${reassignment.toCardId}`,
      `👤 *Conductor:* ${reassignment.toConductor}`,
      `🔧 *Cubre novedad de:* Interno #${reassignment.fromInterno} _(${reason || "Varado en vía"})_`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🛣️ *NUEVA VUELTA ASIGNADA:* *${reassignment.route}*`,
      `⏰ *HORA DE SALIDA:* *${reassignment.startHm}* _(Fin est.: ${reassignment.endHm})_`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `✅ _Turno verificado sin cruce con sus demás recorridos del día._`
    ].join("\n");
  }

  window.AlfaIncidentsEngine = {
    canInsertTripsIntoCard,
    applyIncidentsToPlan,
    findEligibleReceiversForTrip,
    buildSupportWhatsAppText
  };
})();
