// fleet_manager.js - Gestión Integral del Parque Automotor, Propietarios, Conductores y Alertas Documentales
// Basado en DATOSDIC2026.xlsx (Microbuses y Automóviles Alfa Transportes S.A.)

const FleetManager = {
  ALERT_DAYS_THRESHOLD: 30,
  _editingOriginalInterno: null,
  _quickDriverInterno: null,

  // ── Consultas Base del Parque Automotor ──
  getActiveFleet() {
    const raw = (typeof DB !== 'undefined' && DB.cache && Array.isArray(DB.cache.vehiculos))
      ? DB.cache.vehiculos
      : ((typeof SEEDER_DATA !== 'undefined' && Array.isArray(SEEDER_DATA.vehiculos)) ? SEEDER_DATA.vehiculos : []);

    const seen = new Set();
    const out = [];
    raw.forEach(v => {
      if (!v || v.activo === false) return;
      const num = String(v.numInterno || '').trim();
      if (!num || seen.has(num)) return;
      seen.add(num);
      out.push(this.normalizeVehicle(v));
    });

    out.sort((a, b) => {
      const na = parseInt(a.numInterno, 10);
      const nb = parseInt(b.numInterno, 10);
      if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
      return String(a.numInterno).localeCompare(String(b.numInterno));
    });
    return out;
  },

  normalizeVehicle(v) {
    const num = String(v.numInterno || '').trim();
    const rawClase = String(v.clase || '').toUpperCase().trim();
    const isMicro = rawClase.includes('MICRO') || (!rawClase && num.startsWith('5'));
    const clase = isMicro ? 'MICROBUS' : 'AUTOMOVIL';

    // Resolver propietario desde el vehículo o colección propietarios
    let propNombre = v.propietarioNombre || '';
    let propCedula = v.propietarioCedula || '';
    let propTel = v.propietarioTelefono || '';

    if (!propNombre && typeof DB !== 'undefined' && DB.cache && Array.isArray(DB.cache.propietarios)) {
      const pMatch = DB.cache.propietarios.find(p =>
        String(p.numInterno || '').trim() === num ||
        (v.propietarioId && String(p.documento || p.id) === String(v.propietarioId))
      );
      if (pMatch) {
        propNombre = pMatch.nombre || '';
        propCedula = pMatch.documento || propCedula;
        propTel = pMatch.telefono || propTel;
      }
    }
    if (!propNombre && v.propietarioId && isNaN(Number(v.propietarioId))) {
      propNombre = v.propietarioId;
    }

    // Resolver conductor desde el vehículo o colección conductores
    let condNombre = v.conductorNombre !== undefined ? v.conductorNombre : '';
    let condCedula = v.conductorCedula !== undefined ? v.conductorCedula : '';
    let condTel = v.conductorTelefono !== undefined ? v.conductorTelefono : '';
    let condLicVenc = v.conductorLicenciaVenc !== undefined ? v.conductorLicenciaVenc : '';

    if (v.conductorNombre === undefined && typeof DB !== 'undefined' && DB.cache && Array.isArray(DB.cache.conductores)) {
      const cMatch = DB.cache.conductores.find(c =>
        String(c.numInterno || '').trim() === num ||
        (v.conductorId && String(c.documento || c.id) === String(v.conductorId))
      );
      if (cMatch) {
        condNombre = cMatch.nombre || cMatch.Nombre || '';
        condCedula = cMatch.documento || '';
        condTel = cMatch.telefono || '';
        condLicVenc = cMatch.licenciaExp || '';
      }
    }

    return {
      ...v,
      id: v.id || ('v_' + num),
      numInterno: num,
      placa: String(v.placa || '').toUpperCase().trim(),
      clase,
      tipoServicio: v.tipoServicio || 'PUBLICO',
      marca: v.marca || '',
      modelo: v.modelo || '',
      pasajeros: v.pasajeros || '',
      motor: v.motor || '',
      chasis: (v.chasis && v.chasis !== '-' && v.chasis !== '*****') ? v.chasis : '',
      vin: (v.vin && v.vin !== '-') ? v.vin : '',
      tarjetaPropiedad: v.tarjetaPropiedad || '',
      propietarioNombre: propNombre,
      propietarioCedula: propCedula,
      propietarioTelefono: propTel,
      propietarioId: propCedula || v.propietarioId || ('prop_' + num),
      conductorNombre: condNombre,
      conductorCedula: condCedula,
      conductorTelefono: condTel,
      conductorLicenciaVenc: condLicVenc,
      conductorId: condCedula || '',
      expSoat: v.expSoat || '',
      vencSoat: v.vencSoat || '',
      expTecno: v.expTecno || '',
      vencTecno: v.vencTecno || '',
      activo: v.activo !== false
    };
  },

  getVehicleByInterno(numInterno) {
    const target = String(numInterno || '').trim().toLowerCase();
    if (!target) return null;
    const list = this.getActiveFleet();
    return list.find(v =>
      v.numInterno.toLowerCase() === target ||
      (v.placa && v.placa.toLowerCase() === target)
    ) || null;
  },

  isMicrobus(numInternoOrVeh) {
    if (!numInternoOrVeh) return false;
    if (typeof numInternoOrVeh === 'object') {
      return String(numInternoOrVeh.clase || '').toUpperCase().includes('MICRO') || String(numInternoOrVeh.numInterno || '').startsWith('5');
    }
    const v = this.getVehicleByInterno(numInternoOrVeh);
    if (v) return v.clase === 'MICROBUS';
    const num = parseInt(numInternoOrVeh, 10);
    return (!isNaN(num) && num >= 500 && num < 600);
  },

  getVehicleLabel(numInterno) {
    const v = this.getVehicleByInterno(numInterno);
    if (v) {
      const prefix = v.clase === 'MICROBUS' ? 'Microbús' : 'Automóvil';
      return `${prefix} #${v.numInterno}${v.placa ? ' (' + v.placa + ')' : ''}`;
    }
    const val = parseInt(numInterno, 10);
    if (val >= 500 && val < 600) return 'Microbús #' + numInterno;
    if (val >= 600 && val < 700) return 'Automóvil #' + numInterno;
    return 'Vehículo #' + numInterno;
  },

  getRateByInterno(numInterno) {
    return this.isMicrobus(numInterno) ? 24000 : 21000;
  },

  // Tarifa unitaria de Póliza Contractual y Extracontractual por tarjeta:
  // Microbús: $6,000 | Automóvil: $3,500
  getPolizaRateByInterno(numInterno) {
    return this.isMicrobus(numInterno) ? 6000 : 3500;
  },

  // Conteo independiente de Póliza Contractual y Extracontractual desde el 1 de Enero del año indicado
  getPolizaAnnualSummary(numInterno, anio) {
    const targetYear = parseInt(anio, 10) || new Date().getFullYear();
    const rate = this.getPolizaRateByInterno(numInterno);
    let historial = [];
    if (typeof localStorage !== 'undefined') {
      try {
        historial = JSON.parse(localStorage.getItem('ALFA_HISTORIAL_RECAUDOS') || '[]');
      } catch (e) {}
    }

    const startPrefix = `${targetYear}-`;
    let totalPoliza = 0;
    let totalCuotas = 0;
    let ultimoPago = '';
    const recibosPoliza = [];

    historial.forEach(tx => {
      if (!tx || String(tx.numInterno) !== String(numInterno)) return;
      const valPol = Number(tx.valPoliza) || 0;
      if (valPol <= 0) return;

      // Determinar el año contable del recaudo (prioriza periodoAnio desde 1 de Enero; si no existe, usa fecha de emisión)
      const txYear = tx.periodoAnio !== undefined
        ? parseInt(tx.periodoAnio, 10)
        : (tx.fecha && String(tx.fecha).startsWith(startPrefix) ? targetYear : parseInt(String(tx.fecha || '').substring(0, 4), 10));

      if (txYear !== targetYear) return;
      // Garantizar conteo desde el 1 de Enero (mes >= 0)
      if (tx.periodoMes !== undefined && parseInt(tx.periodoMes, 10) < 0) return;

      const cuotasTx = (tx.cuotasPoliza !== undefined && Number(tx.cuotasPoliza) > 0)
        ? Number(tx.cuotasPoliza)
        : Math.round((valPol / rate) * 100) / 100;

      totalPoliza += valPol;
      totalCuotas += cuotasTx;
      if (!ultimoPago || String(tx.fecha) > ultimoPago) {
        ultimoPago = tx.fecha || '';
      }
      recibosPoliza.push(tx);
    });

    totalCuotas = Math.round(totalCuotas * 100) / 100;

    return {
      numInterno: String(numInterno),
      anio: targetYear,
      desdeFecha: `${targetYear}-01-01`,
      rate,
      cuotasPoliza: totalCuotas,
      totalPoliza,
      ultimoPago,
      recibosCount: recibosPoliza.length,
      recibos: recibosPoliza
    };
  },

  renderPolizaAnnualTab() {
    const tbody = document.getElementById('poliza-annual-tbody');
    const kpiBox = document.getElementById('poliza-annual-kpis');
    if (!tbody || !kpiBox) return;

    const anioSel = document.getElementById('poliza-anio-filter');
    const claseSel = document.getElementById('poliza-clase-filter');
    const searchInp = document.getElementById('poliza-search-filter');

    const defaultYear = new Date().getFullYear() < 2027 ? 2027 : new Date().getFullYear();
    const anio = anioSel ? (parseInt(anioSel.value, 10) || defaultYear) : defaultYear;
    const claseFilter = claseSel ? claseSel.value : 'ALL';
    const query = (searchInp?.value || '').trim().toLowerCase();

    const fleet = this.getActiveFleet();
    let totalGeneral = 0;
    let totalCuotasGeneral = 0;
    let totalMicrosDinero = 0;
    let totalMicrosCuotas = 0;
    let totalAutosDinero = 0;
    let totalAutosCuotas = 0;
    let vehiculosConAporte = 0;

    const rowsData = [];
    fleet.forEach(v => {
      const sum = this.getPolizaAnnualSummary(v.numInterno, anio);
      if (sum.totalPoliza > 0) vehiculosConAporte++;
      totalGeneral += sum.totalPoliza;
      totalCuotasGeneral += sum.cuotasPoliza;

      if (v.clase === 'MICROBUS') {
        totalMicrosDinero += sum.totalPoliza;
        totalMicrosCuotas += sum.cuotasPoliza;
      } else {
        totalAutosDinero += sum.totalPoliza;
        totalAutosCuotas += sum.cuotasPoliza;
      }

      if (claseFilter !== 'ALL' && v.clase !== claseFilter) return;
      if (query) {
        const hay = `${v.numInterno} ${v.placa} ${v.propietarioNombre} ${v.conductorNombre}`.toLowerCase();
        if (!hay.includes(query)) return;
      }
      rowsData.push({ veh: v, sum });
    });

    kpiBox.innerHTML = `
      <div style="background:rgba(168,85,247,0.12); border:1.5px solid #a855f7; border-radius:10px; padding:12px; text-align:center;">
        <div style="font-size:0.72rem; color:#d8b4fe; text-transform:uppercase; font-weight:bold;">🛡️ Total Bolsa Póliza (Desde 1 Ene ${anio})</div>
        <div style="font-size:1.45rem; font-weight:900; color:#e9d5ff; margin-top:3px;">$${totalGeneral.toLocaleString('es-CO')}</div>
        <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">${Math.round(totalCuotasGeneral * 100) / 100} cuotas recogidas · ${vehiculosConAporte}/${fleet.length} veh.</div>
      </div>
      <div style="background:#0f172a; border:1px solid #38bdf8; border-radius:10px; padding:12px; text-align:center;">
        <div style="font-size:0.72rem; color:#93c5fd; text-transform:uppercase; font-weight:bold;">🚌 Microbuses ($6,000 / tarjeta)</div>
        <div style="font-size:1.35rem; font-weight:900; color:#38bdf8; margin-top:3px;">$${totalMicrosDinero.toLocaleString('es-CO')}</div>
        <div style="font-size:0.72rem; color:#94a3b8; margin-top:2px;">${Math.round(totalMicrosCuotas * 100) / 100} cuotas acumuladas</div>
      </div>
      <div style="background:#0f172a; border:1px solid #10b981; border-radius:10px; padding:12px; text-align:center;">
        <div style="font-size:0.72rem; color:#6ee7b7; text-transform:uppercase; font-weight:bold;">🚘 Automóviles ($3,500 / tarjeta)</div>
        <div style="font-size:1.35rem; font-weight:900; color:#10b981; margin-top:3px;">$${totalAutosDinero.toLocaleString('es-CO')}</div>
        <div style="font-size:0.72rem; color:#94a3b8; margin-top:2px;">${Math.round(totalAutosCuotas * 100) / 100} cuotas acumuladas</div>
      </div>
    `;

    if (rowsData.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#94a3b8;">No hay vehículos para el filtro seleccionado.</td></tr>`;
      return;
    }

    tbody.innerHTML = rowsData.map(({ veh, sum }) => {
      const badge = veh.clase === 'MICROBUS'
        ? `<span style="background:#1e3a8a; color:#93c5fd; padding:2px 7px; border-radius:6px; font-size:0.7rem; font-weight:bold;">🚌 MICROBÚS</span>`
        : `<span style="background:#064e3b; color:#6ee7b7; padding:2px 7px; border-radius:6px; font-size:0.7rem; font-weight:bold;">🚘 AUTOMÓVIL</span>`;
      return `
        <tr style="border-bottom:1px solid rgba(255,255,255,0.06);">
          <td style="padding:9px 8px; font-weight:900; color:var(--gold);">#${this._esc(veh.numInterno)}</td>
          <td style="padding:9px 8px; font-family:monospace; font-weight:bold; color:white;">${this._esc(veh.placa || 'S/P')}</td>
          <td style="padding:9px 8px;">${badge}</td>
          <td style="padding:9px 8px; font-size:0.8rem; color:#e2e8f0;">${this._esc(veh.propietarioNombre || '---')}</td>
          <td style="padding:9px 8px; text-align:right; color:#cbd5e1;">$${sum.rate.toLocaleString('es-CO')}</td>
          <td style="padding:9px 8px; text-align:center; font-weight:bold; color:#d8b4fe;">${sum.cuotasPoliza} cuotas</td>
          <td style="padding:9px 8px; text-align:right; font-weight:900; color:#c084fc; font-size:0.95rem;">$${sum.totalPoliza.toLocaleString('es-CO')}</td>
          <td style="padding:9px 8px; text-align:center; font-size:0.76rem; color:#94a3b8;">
            ${sum.ultimoPago ? sum.ultimoPago : 'Sin aportes'}
            <button type="button" class="btn btn-primary" style="margin-left:6px; padding:3px 8px; font-size:0.7rem; background:#a855f7; border:none; color:white;" onclick="redirectToRecaudoForPayment('${veh.numInterno}')">💰 Recaudar</button>
          </td>
        </tr>
      `;
    }).join('');
  },

  exportPolizaAnnualExcel() {
    if (typeof XLSX === 'undefined') {
      return alert('⚠️ Librería Excel (XLSX) no disponible sin internet.');
    }
    const anio = parseInt(document.getElementById('poliza-anio-filter')?.value || '2027', 10);
    const claseFilter = document.getElementById('poliza-clase-filter')?.value || 'ALL';
    const fleet = this.getActiveFleet().filter(v => claseFilter === 'ALL' || v.clase === claseFilter);

    const aoa = [
      ['ALFA TRANSPORTES S.A. - CONTEO INDEPENDIENTE PÓLIZA CONTRACTUAL Y EXTRACONTRACTUAL'],
      [`ACUMULADO DESDE EL 1 DE ENERO DE ${anio} (${anio}-01-01)`],
      [`Generado: ${new Date().toLocaleString('es-CO')}`],
      [],
      ['N° INTERNO', 'PLACA', 'CLASE', 'PROPIETARIO', 'CONDUCTOR', 'TARIFA POR TARJETA ($)', 'CUOTAS RECOGIDAS (DESDE 1 ENE)', 'TOTAL RECAUDADO PÓLIZA ($)', 'ÚLTIMO ABONO']
    ];

    let sumCuotas = 0;
    let sumTotal = 0;
    fleet.forEach(v => {
      const s = this.getPolizaAnnualSummary(v.numInterno, anio);
      sumCuotas += s.cuotasPoliza;
      sumTotal += s.totalPoliza;
      aoa.push([
        v.numInterno, v.placa, v.clase, v.propietarioNombre, v.conductorNombre,
        s.rate, s.cuotasPoliza, s.totalPoliza, s.ultimoPago || ''
      ]);
    });

    aoa.push([]);
    aoa.push(['TOTALES', `${fleet.length} Vehículos`, '', '', '', '', Math.round(sumCuotas * 100) / 100, sumTotal, '']);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Polizas_${anio}`);
    XLSX.writeFile(wb, `Control_Polizas_Contractual_Extracontractual_${anio}.xlsx`);
  },

  // ── Semáforo de Vencimientos (SOAT / Técnico-Mecánica / Licencia) ──
  evaluateDateStatus(dateStr) {
    if (!dateStr || typeof dateStr !== 'string' || !dateStr.trim()) {
      return {
        code: 'SIN_FECHA',
        days: null,
        label: 'Sin fecha',
        shortLabel: 'Sin registrar',
        bg: 'rgba(100,116,139,0.2)',
        border: '#64748b',
        color: '#cbd5e1',
        icon: '⚪'
      };
    }
    const clean = dateStr.trim().substring(0, 10);
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) {
      return {
        code: 'SIN_FECHA',
        days: null,
        label: clean,
        shortLabel: clean,
        bg: 'rgba(100,116,139,0.2)',
        border: '#64748b',
        color: '#cbd5e1',
        icon: '⚪'
      };
    }

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const expMidnight = new Date(parts[0], parts[1] - 1, parts[2]);
    const diffDays = Math.round((expMidnight.getTime() - todayMidnight.getTime()) / 86400000);

    if (diffDays < 0) {
      const absD = Math.abs(diffDays);
      return {
        code: 'VENCIDO',
        days: diffDays,
        date: clean,
        label: `${clean} (Vencido hace ${absD}d)`,
        shortLabel: `Vencido (${absD}d)`,
        bg: 'rgba(239,68,68,0.18)',
        border: '#ef4444',
        color: '#fca5a5',
        icon: '🔴'
      };
    }
    if (diffDays <= this.ALERT_DAYS_THRESHOLD) {
      return {
        code: 'POR_VENCER',
        days: diffDays,
        date: clean,
        label: diffDays === 0 ? `${clean} (¡Vence HOY!)` : `${clean} (Vence en ${diffDays}d)`,
        shortLabel: diffDays === 0 ? '¡Vence HOY!' : `En ${diffDays} días`,
        bg: 'rgba(245,158,11,0.18)',
        border: '#f59e0b',
        color: '#fde68a',
        icon: '🟡'
      };
    }
    return {
      code: 'VIGENTE',
      days: diffDays,
      date: clean,
      label: `${clean} (${diffDays}d)`,
      shortLabel: `Vigente (${diffDays}d)`,
      bg: 'rgba(16,185,129,0.14)',
      border: '#10b981',
      color: '#6ee7b7',
      icon: '🟢'
    };
  },

  getVehicleDocSummary(veh) {
    const soat = this.evaluateDateStatus(veh.vencSoat);
    const tecno = this.evaluateDateStatus(veh.vencTecno);
    let worst = 'VIGENTE';
    if (soat.code === 'VENCIDO' || tecno.code === 'VENCIDO') worst = 'VENCIDO';
    else if (soat.code === 'POR_VENCER' || tecno.code === 'POR_VENCER') worst = 'POR_VENCER';
    else if (soat.code === 'SIN_FECHA' || tecno.code === 'SIN_FECHA') worst = 'SIN_FECHA';
    return { soat, tecno, worst };
  },

  renderDocBadgeHtml(docName, statusObj) {
    const dateLine = statusObj.date ? `<div style="font-family:monospace; font-weight:bold; font-size:0.78rem; color:white;">${statusObj.date}</div>` : '';
    return `
      <div style="background:${statusObj.bg}; border:1px solid ${statusObj.border}; color:${statusObj.color}; padding:4px 8px; border-radius:6px; display:inline-block; min-width:118px; text-align:center;">
        ${dateLine}
        <div style="font-size:0.68rem; font-weight:bold;">${statusObj.icon} ${statusObj.shortLabel}</div>
      </div>
    `;
  },

  renderInlineAlertBanner(veh) {
    if (!veh) return '';
    const { soat, tecno } = this.getVehicleDocSummary(veh);
    const alerts = [];
    if (soat.code === 'VENCIDO') alerts.push(`🔴 <b>SOAT VENCIDO</b> (${soat.date} · hace ${Math.abs(soat.days)} días)`);
    else if (soat.code === 'POR_VENCER') alerts.push(`🟡 <b>SOAT próximo a vencer</b> (${soat.date} · en ${soat.days} días)`);

    if (tecno.code === 'VENCIDO') alerts.push(`🔴 <b>TÉCNICO-MECÁNICA VENCIDA</b> (${tecno.date} · hace ${Math.abs(tecno.days)} días)`);
    else if (tecno.code === 'POR_VENCER') alerts.push(`🟡 <b>TÉCNICO-MECÁNICA próxima a vencer</b> (${tecno.date} · en ${tecno.days} días)`);

    if (alerts.length === 0) return '';
    const hasExpired = soat.code === 'VENCIDO' || tecno.code === 'VENCIDO';
    const border = hasExpired ? '#ef4444' : '#f59e0b';
    const bg = hasExpired ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)';
    return `
      <div style="margin-top:8px; padding:8px 12px; border-radius:8px; border:1px solid ${border}; background:${bg}; font-size:0.8rem; color:white; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>⚠️ <b>ALERTA DOCUMENTAL:</b> ${alerts.join(' &nbsp;|&nbsp; ')}</div>
        <button type="button" class="btn btn-secondary" style="padding:3px 10px; font-size:0.72rem; border-color:${border}; color:white;" onclick="FleetManager.openVehicleModal('${veh.numInterno}', 'docs')">Actualizar Fechas</button>
      </div>
    `;
  },

  // ── Sincronización Global de Selectores y Tablas ──
  refreshAllSelectorsAndViews() {
    const list = this.getActiveFleet();
    const micros = list.filter(v => v.clase === 'MICROBUS');
    const autos = list.filter(v => v.clase === 'AUTOMOVIL');

    // Actualizar contador de alertas en pestaña de Parque Automotor
    const tabBtn = document.getElementById('subtab-admin-fleet');
    if (tabBtn) {
      let alertCount = 0;
      list.forEach(v => {
        const s = this.getVehicleDocSummary(v);
        if (s.worst === 'VENCIDO' || s.worst === 'POR_VENCER') alertCount++;
      });
      const badge = alertCount > 0
        ? ` <span style="background:#ef4444; color:white; padding:1px 6px; border-radius:10px; font-size:0.7rem; margin-left:4px;">${alertCount}</span>`
        : '';
      tabBtn.innerHTML = `🚌 PARQUE AUTOMOTOR (${list.length})${badge}`;
    }

    const buildGroupedOptions = (includeAllOption, allLabel, onlyAutos = false) => {
      let html = includeAllOption ? `<option value="ALL">${allLabel}</option>` : '';
      if (!onlyAutos && micros.length > 0) {
        html += `<optgroup label="🚌 Microbuses (${micros.length}) — $24,000/día">`;
        micros.forEach(v => {
          html += `<option value="${v.numInterno}">Microbús #${v.numInterno} — ${v.placa || 'S/P'}${v.propietarioNombre ? ' (' + v.propietarioNombre.split(' ').slice(0, 2).join(' ') + ')' : ''}</option>`;
        });
        html += `</optgroup>`;
      }
      if (autos.length > 0) {
        html += `<optgroup label="🚘 Automóviles (${autos.length}) — $21,000/día">`;
        autos.forEach(v => {
          html += `<option value="${v.numInterno}">Automóvil #${v.numInterno} — ${v.placa || 'S/P'}${v.conductorNombre ? ' (' + v.conductorNombre.split(' ').slice(0, 2).join(' ') + ')' : ''}</option>`;
        });
        html += `</optgroup>`;
      }
      return html;
    };

    const preserveAndFill = (elId, includeAll, allLabel, onlyAutos = false) => {
      const el = document.getElementById(elId);
      if (!el) return;
      const prev = el.value;
      el.innerHTML = buildGroupedOptions(includeAll, allLabel, onlyAutos);
      if (prev && Array.from(el.options).some(o => o.value === prev)) {
        el.value = prev;
      } else if (!includeAll && list.length > 0) {
        const defaultAuto = autos[0] ? autos[0].numInterno : list[0].numInterno;
        if (Array.from(el.options).some(o => o.value === defaultAuto)) {
          el.value = defaultAuto;
        }
      }
    };

    preserveAndFill('driver-veh-select', false, '', false);
    preserveAndFill('admin-disp-interno', false, '', false);
    preserveAndFill('pay-interno-select', false, '', false);
    preserveAndFill('ledger-interno-select', true, '-- Toda la Flota Activa (Resumen General) --', false);
    preserveAndFill('report-interno-select', true, '-- Todos los Vehículos Activos --', false);

    this.renderFleetManagementView();
    this.updateRecaudoVehicleBanner();
    const polizaPane = document.getElementById('pane-admin-poliza');
    if (polizaPane && !polizaPane.classList.contains('hidden')) {
      this.renderPolizaAnnualTab();
    }
    if (typeof updateAdminVehicleInfo === 'function') updateAdminVehicleInfo();
    if (typeof renderLedgerView === 'function') {
      const ledgerPane = document.getElementById('pane-admin-ledger');
      if (ledgerPane && !ledgerPane.classList.contains('hidden')) renderLedgerView();
    }
    const quickInput = document.getElementById('quick-search-interno');
    const quickRes = document.getElementById('quick-search-result');
    if (quickInput && quickInput.value.trim() && quickRes && quickRes.style.display !== 'none' && typeof searchQuickVehicle === 'function') {
      searchQuickVehicle();
    }
  },

  // ── Sincronizar colecciones espejo (propietarios / conductores) en DB.cache ──
  _syncCollectionsForVehicle(vehObj) {
    if (typeof DB === 'undefined' || !DB.cache) return;
    if (!Array.isArray(DB.cache.propietarios)) DB.cache.propietarios = [];
    if (!Array.isArray(DB.cache.conductores)) DB.cache.conductores = [];

    const num = vehObj.numInterno;

    // Propietarios
    const pIdx = DB.cache.propietarios.findIndex(p => String(p.numInterno) === num);
    const propEntry = {
      id: 'p_' + num,
      numInterno: num,
      documento: vehObj.propietarioCedula || '',
      nombre: vehObj.propietarioNombre || '',
      telefono: vehObj.propietarioTelefono || '',
      placa: vehObj.placa || ''
    };
    if (pIdx !== -1) DB.cache.propietarios[pIdx] = propEntry;
    else DB.cache.propietarios.push(propEntry);

    // Conductores
    const cIdx = DB.cache.conductores.findIndex(c => String(c.numInterno) === num);
    if (vehObj.conductorNombre && vehObj.conductorNombre.trim()) {
      const condEntry = {
        id: 'c_' + num,
        numInterno: num,
        documento: vehObj.conductorCedula || '',
        nombre: vehObj.conductorNombre.trim(),
        telefono: vehObj.conductorTelefono || '',
        licenciaExp: vehObj.conductorLicenciaVenc || '',
        placa: vehObj.placa || '',
        tipo: vehObj.clase === 'MICROBUS' ? 'Microbús' : 'Automóvil colectivo'
      };
      if (cIdx !== -1) DB.cache.conductores[cIdx] = condEntry;
      else DB.cache.conductores.push(condEntry);
    } else if (cIdx !== -1) {
      DB.cache.conductores.splice(cIdx, 1);
    }
  },

  // ── Renderizado de la Vista Principal del Parque Automotor ──
  setQuickFilter(classVal, alertVal) {
    const classSel = document.getElementById('fleet-class-filter');
    const alertSel = document.getElementById('fleet-alert-filter');
    if (classSel && classVal !== null) classSel.value = classVal;
    if (alertSel && alertVal !== null) alertSel.value = alertVal;
    this.renderFleetManagementView();
  },

  renderFleetManagementView() {
    const tbody = document.getElementById('admin-fleet-tbody');
    if (!tbody) return;

    const allList = this.getActiveFleet();
    const totalMicros = allList.filter(v => v.clase === 'MICROBUS').length;
    const totalAutos = allList.filter(v => v.clase === 'AUTOMOVIL').length;

    let countVencidos = 0;
    let countPorVencer = 0;
    let countSinConductor = 0;

    allList.forEach(v => {
      const docSum = this.getVehicleDocSummary(v);
      if (docSum.worst === 'VENCIDO') countVencidos++;
      else if (docSum.worst === 'POR_VENCER') countPorVencer++;
      if (!v.conductorNombre || !v.conductorNombre.trim()) countSinConductor++;
    });

    const kpiContainer = document.getElementById('fleet-kpis-grid');
    if (kpiContainer) {
      kpiContainer.innerHTML = `
        <div onclick="FleetManager.setQuickFilter('ALL','ALL')" style="cursor:pointer; background:#0f172a; border:1px solid var(--gold); border-radius:10px; padding:12px; text-align:center;">
          <div style="font-size:0.72rem; color:#94a3b8; text-transform:uppercase;">Parque Automotor Activo</div>
          <div style="font-size:1.45rem; font-weight:900; color:var(--gold); margin-top:2px;">${allList.length} Vehículos</div>
          <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">🚌 ${totalMicros} Microbuses · 🚘 ${totalAutos} Automóviles</div>
        </div>
        <div onclick="FleetManager.setQuickFilter('ALL','VENCIDO')" style="cursor:pointer; background:rgba(239,68,68,0.1); border:1px solid #ef4444; border-radius:10px; padding:12px; text-align:center;">
          <div style="font-size:0.72rem; color:#fca5a5; text-transform:uppercase; font-weight:bold;">🔴 Documentos Vencidos</div>
          <div style="font-size:1.45rem; font-weight:900; color:#ef4444; margin-top:2px;">${countVencidos}</div>
          <div style="font-size:0.7rem; color:#fca5a5; margin-top:2px;">Clic para filtrar SOAT / Tecno vencidos</div>
        </div>
        <div onclick="FleetManager.setQuickFilter('ALL','POR_VENCER')" style="cursor:pointer; background:rgba(245,158,11,0.1); border:1px solid #f59e0b; border-radius:10px; padding:12px; text-align:center;">
          <div style="font-size:0.72rem; color:#fde68a; text-transform:uppercase; font-weight:bold;">🟡 Próximos a Vencer (≤30d)</div>
          <div style="font-size:1.45rem; font-weight:900; color:#f59e0b; margin-top:2px;">${countPorVencer}</div>
          <div style="font-size:0.7rem; color:#fde68a; margin-top:2px;">Alerta preventiva de renovación</div>
        </div>
        <div onclick="FleetManager.setQuickFilter('ALL','SIN_CONDUCTOR')" style="cursor:pointer; background:rgba(56,189,248,0.1); border:1px solid #38bdf8; border-radius:10px; padding:12px; text-align:center;">
          <div style="font-size:0.72rem; color:#7dd3fc; text-transform:uppercase; font-weight:bold;">👤 Conductores Vinculados</div>
          <div style="font-size:1.45rem; font-weight:900; color:#38bdf8; margin-top:2px;">${allList.length - countSinConductor} / ${allList.length}</div>
          <div style="font-size:0.7rem; color:#7dd3fc; margin-top:2px;">${countSinConductor} pendientes por vincular</div>
        </div>
      `;
    }

    const searchVal = (document.getElementById('fleet-search-input')?.value || '').trim().toLowerCase();
    const classFilter = document.getElementById('fleet-class-filter')?.value || 'ALL';
    const alertFilter = document.getElementById('fleet-alert-filter')?.value || 'ALL';

    const filtered = allList.filter(v => {
      if (classFilter !== 'ALL' && v.clase !== classFilter) return false;
      const docSum = this.getVehicleDocSummary(v);
      if (alertFilter === 'VENCIDO' && docSum.worst !== 'VENCIDO') return false;
      if (alertFilter === 'POR_VENCER' && docSum.worst !== 'POR_VENCER') return false;
      if (alertFilter === 'VIGENTE' && (docSum.soat.code !== 'VIGENTE' || docSum.tecno.code !== 'VIGENTE')) return false;
      if (alertFilter === 'SIN_FECHA' && docSum.soat.code !== 'SIN_FECHA' && docSum.tecno.code !== 'SIN_FECHA') return false;
      if (alertFilter === 'SIN_CONDUCTOR' && v.conductorNombre && v.conductorNombre.trim()) return false;

      if (searchVal) {
        const haystack = [
          v.numInterno,
          v.placa,
          v.propietarioNombre,
          v.propietarioCedula,
          v.conductorNombre,
          v.conductorCedula,
          v.marca,
          v.modelo
        ].join(' ').toLowerCase();
        if (!haystack.includes(searchVal)) return false;
      }
      return true;
    });

    const countLabel = document.getElementById('fleet-results-count');
    if (countLabel) {
      countLabel.innerText = `Mostrando ${filtered.length} de ${allList.length} vehículos`;
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:28px; color:#94a3b8;">No se encontraron vehículos con los filtros actuales.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(v => {
      const docSum = this.getVehicleDocSummary(v);
      const isMicro = v.clase === 'MICROBUS';
      const typeBadge = isMicro
        ? `<span style="background:#1e3a8a; color:#93c5fd; padding:2px 7px; border-radius:6px; font-size:0.68rem; font-weight:bold;">🚌 MICROBÚS ($24k)</span>`
        : `<span style="background:#064e3b; color:#6ee7b7; padding:2px 7px; border-radius:6px; font-size:0.68rem; font-weight:bold;">🚘 AUTOMÓVIL ($21k)</span>`;

      const samePerson = v.conductorNombre && v.propietarioNombre &&
        ((v.conductorCedula && v.propietarioCedula && v.conductorCedula === v.propietarioCedula) ||
         v.conductorNombre.trim().toLowerCase() === v.propietarioNombre.trim().toLowerCase());

      const driverCell = (v.conductorNombre && v.conductorNombre.trim())
        ? `
          <div style="font-weight:bold; color:#f8fafc; font-size:0.84rem;">${this._esc(v.conductorNombre)}</div>
          <div style="font-size:0.72rem; color:#94a3b8;">
            ${v.conductorCedula ? 'CC ' + this._esc(v.conductorCedula) : ''}
            ${v.conductorTelefono ? ' · 📞 ' + this._esc(v.conductorTelefono) : ''}
            ${samePerson ? ' <span style="color:var(--gold); font-weight:bold;">(Propietario)</span>' : ''}
          </div>
          <button type="button" class="btn btn-secondary" style="margin-top:4px; padding:2px 8px; font-size:0.7rem; border-color:#38bdf8; color:#7dd3fc;" onclick="FleetManager.openQuickDriverModal('${v.numInterno}')">🔄 Cambiar Conductor</button>
        `
        : `
          <div style="font-size:0.75rem; color:#94a3b8; margin-bottom:4px;">Sin conductor asignado</div>
          <button type="button" class="btn btn-primary" style="padding:3px 10px; font-size:0.72rem; background:#0284c7; border:none; color:white; font-weight:bold;" onclick="FleetManager.openQuickDriverModal('${v.numInterno}')">➕ Vincular Conductor</button>
        `;

      return `
        <tr style="border-bottom:1px solid rgba(255,255,255,0.07);">
          <td style="padding:10px 8px;">
            <div style="font-size:1.05rem; font-weight:900; color:var(--gold);">#${this._esc(v.numInterno)}</div>
            <div style="margin-top:3px;">${typeBadge}</div>
          </td>
          <td style="padding:10px 8px;">
            <div style="font-weight:900; font-size:0.95rem; color:white; font-family:monospace;">${this._esc(v.placa || 'SIN PLACA')}</div>
            <div style="font-size:0.74rem; color:#94a3b8;">${this._esc([v.marca, v.modelo].filter(Boolean).join(' ') || '---')}${v.pasajeros ? ' · ' + this._esc(v.pasajeros) + ' pas.' : ''}</div>
          </td>
          <td style="padding:10px 8px;">
            <div style="font-weight:bold; color:#e2e8f0; font-size:0.84rem;">${this._esc(v.propietarioNombre || 'SIN REGISTRAR')}</div>
            <div style="font-size:0.72rem; color:#94a3b8;">${v.propietarioCedula ? 'CC ' + this._esc(v.propietarioCedula) : 'Sin cédula'}${v.propietarioTelefono ? ' · 📞 ' + this._esc(v.propietarioTelefono) : ''}</div>
            <button type="button" class="btn btn-secondary" style="margin-top:4px; padding:2px 8px; font-size:0.68rem; color:var(--gold); border-color:rgba(212,175,55,0.4);" onclick="FleetManager.openVehicleModal('${v.numInterno}', 'owner')">🔄 Cambiar Propietario</button>
          </td>
          <td style="padding:10px 8px;">${driverCell}</td>
          <td style="padding:10px 8px; text-align:center;">${this.renderDocBadgeHtml('SOAT', docSum.soat)}</td>
          <td style="padding:10px 8px; text-align:center;">${this.renderDocBadgeHtml('Tecno', docSum.tecno)}</td>
          <td style="padding:10px 8px; text-align:center;">
            <div style="display:flex; gap:5px; justify-content:center; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" title="Ir a Recaudar este vehículo" style="padding:5px 8px; font-size:0.75rem; background:#10b981; border:none; color:black; font-weight:bold;" onclick="redirectToRecaudoForPayment('${v.numInterno}')">💰</button>
              <button type="button" class="btn btn-secondary" title="Editar Vehículo, Propietario o Documentos" style="padding:5px 8px; font-size:0.75rem; border-color:var(--gold); color:var(--gold);" onclick="FleetManager.openVehicleModal('${v.numInterno}')">✏️ Editar</button>
              <button type="button" class="btn btn-secondary" title="Eliminar / Dar de baja vehículo" style="padding:5px 8px; font-size:0.75rem; border-color:#ef4444; color:#ef4444;" onclick="FleetManager.deleteVehicle('${v.numInterno}')">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  // ── Ficha Informativa en la Pestaña de Recaudo ──
  updateRecaudoVehicleBanner() {
    const banner = document.getElementById('recaudo-vehicle-info-banner');
    const selectVeh = document.getElementById('pay-interno-select');
    if (!banner || !selectVeh) return;

    const interno = selectVeh.value;
    const v = this.getVehicleByInterno(interno);
    if (!v) {
      banner.innerHTML = '';
      return;
    }

    const rate = this.getRateByInterno(v.numInterno);
    const polizaRate = this.getPolizaRateByInterno(v.numInterno);
    const selAnio = parseInt(document.getElementById('pay-anio-select')?.value || new Date().getFullYear(), 10);
    const polizaAnual = this.getPolizaAnnualSummary(v.numInterno, selAnio);
    const tipoLabel = v.clase === 'MICROBUS' ? '🚌 Microbús' : '🚘 Automóvil';
    const condStr = (v.conductorNombre && v.conductorNombre.trim())
      ? `<strong style="color:#38bdf8;">${this._esc(v.conductorNombre)}</strong>${v.conductorTelefono ? ' (' + this._esc(v.conductorTelefono) + ')' : ''}`
      : `<span style="color:#f59e0b;">Sin conductor vinculado</span>`;

    banner.innerHTML = `
      <div style="background:#1e293b; border:1px solid var(--gold); border-radius:10px; padding:12px 14px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <div style="font-size:1.05rem; font-weight:900; color:var(--gold);">
              ${tipoLabel} #${this._esc(v.numInterno)} — Placa: <span style="color:white; font-family:monospace;">${this._esc(v.placa || 'S/P')}</span>
              <span style="font-size:0.78rem; color:#10b981; margin-left:8px;">(Cuota: $${rate.toLocaleString('es-CO')} · 🛡️ Póliza C./E.: $${polizaRate.toLocaleString('es-CO')}/tarjeta)</span>
            </div>
            <div style="font-size:0.82rem; color:#cbd5e1; margin-top:4px;">
              <b>Propietario:</b> ${this._esc(v.propietarioNombre || 'No registrado')}${v.propietarioCedula ? ' (CC ' + this._esc(v.propietarioCedula) + ')' : ''}
              &nbsp;|&nbsp;
              <b>Conductor:</b> ${condStr}
              &nbsp;|&nbsp;
              <span style="color:#d8b4fe;"><b>Acumulado Póliza (desde 1 Ene ${selAnio}):</b> ${polizaAnual.cuotasPoliza} cuotas ($${polizaAnual.totalPoliza.toLocaleString('es-CO')})</span>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" style="padding:5px 10px; font-size:0.75rem; border-color:#38bdf8; color:#7dd3fc; font-weight:bold;" onclick="FleetManager.openQuickDriverModal('${v.numInterno}')">👤 Vincular / Cambiar Conductor</button>
            <button type="button" class="btn btn-secondary" style="padding:5px 10px; font-size:0.75rem; border-color:var(--gold); color:var(--gold);" onclick="FleetManager.openVehicleModal('${v.numInterno}')">✏️ Ficha / Propietario</button>
          </div>
        </div>
        ${this.renderInlineAlertBanner(v)}
      </div>
    `;
  },

  // ── Modal Rápido: Vincular / Cambiar Conductor ──
  openQuickDriverModal(numInterno) {
    const v = this.getVehicleByInterno(numInterno);
    if (!v) return alert('Vehículo no encontrado.');
    this._quickDriverInterno = v.numInterno;

    const modal = document.getElementById('modal-driver-quick');
    if (!modal) return;

    document.getElementById('dq-veh-header').innerHTML =
      `<b>#${this._esc(v.numInterno)} (${this._esc(v.placa || 'S/P')})</b> — Propietario: <span style="color:var(--gold);">${this._esc(v.propietarioNombre || 'Sin registrar')}</span>${v.propietarioCedula ? ' (CC ' + this._esc(v.propietarioCedula) + ')' : ''}`;

    document.getElementById('dq-nombre').value = v.conductorNombre || '';
    document.getElementById('dq-cedula').value = v.conductorCedula || '';
    document.getElementById('dq-telefono').value = v.conductorTelefono || '';
    document.getElementById('dq-licencia-venc').value = v.conductorLicenciaVenc || '';

    // Llenar selector de conductores frecuentes / registrados en otros carros
    const knownSel = document.getElementById('dq-known-drivers');
    if (knownSel) {
      const mapKnown = new Map();
      this.getActiveFleet().forEach(item => {
        if (item.conductorNombre && item.conductorNombre.trim()) {
          const k = item.conductorNombre.trim().toUpperCase();
          if (!mapKnown.has(k)) {
            mapKnown.set(k, item);
          }
        }
      });
      let opts = '<option value="">-- O elegir un conductor ya registrado en la empresa --</option>';
      Array.from(mapKnown.values())
        .sort((a, b) => a.conductorNombre.localeCompare(b.conductorNombre))
        .forEach(c => {
          const payload = encodeURIComponent(JSON.stringify({
            nombre: c.conductorNombre,
            cedula: c.conductorCedula || '',
            telefono: c.conductorTelefono || '',
            lic: c.conductorLicenciaVenc || ''
          }));
          opts += `<option value="${payload}">${this._esc(c.conductorNombre)}${c.conductorCedula ? ' (CC ' + this._esc(c.conductorCedula) + ')' : ''}</option>`;
        });
      knownSel.innerHTML = opts;
    }

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    setTimeout(() => document.getElementById('dq-nombre')?.focus(), 80);
  },

  closeQuickDriverModal() {
    const modal = document.getElementById('modal-driver-quick');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
    this._quickDriverInterno = null;
  },

  copyOwnerToQuickDriver() {
    if (!this._quickDriverInterno) return;
    const v = this.getVehicleByInterno(this._quickDriverInterno);
    if (!v) return;
    if (!v.propietarioNombre) {
      return alert('Este vehículo aún no tiene nombre de propietario registrado.');
    }
    document.getElementById('dq-nombre').value = v.propietarioNombre || '';
    document.getElementById('dq-cedula').value = v.propietarioCedula || '';
    if (v.propietarioTelefono) {
      document.getElementById('dq-telefono').value = v.propietarioTelefono;
    }
  },

  applyKnownDriverToQuickModal(selectEl) {
    if (!selectEl || !selectEl.value) return;
    try {
      const data = JSON.parse(decodeURIComponent(selectEl.value));
      document.getElementById('dq-nombre').value = data.nombre || '';
      document.getElementById('dq-cedula').value = data.cedula || '';
      document.getElementById('dq-telefono').value = data.telefono || '';
      document.getElementById('dq-licencia-venc').value = data.lic || '';
    } catch (e) {}
  },

  saveQuickDriver(clearDriver = false) {
    const interno = this._quickDriverInterno;
    if (!interno) return;

    const list = DB.cache.vehiculos || [];
    const idx = list.findIndex(v => String(v.numInterno).trim() === String(interno).trim());
    if (idx === -1) return alert('No se encontró el vehículo en la base de datos.');

    const nombre = clearDriver ? '' : (document.getElementById('dq-nombre')?.value || '').trim();
    const cedula = clearDriver ? '' : (document.getElementById('dq-cedula')?.value || '').trim();
    const telefono = clearDriver ? '' : (document.getElementById('dq-telefono')?.value || '').trim();
    const licVenc = clearDriver ? '' : (document.getElementById('dq-licencia-venc')?.value || '').trim();

    if (!clearDriver && !nombre) {
      return alert('⚠️ Ingresa el nombre del conductor (o usa "Quitar Conductor" para dejarlo vacío).');
    }

    const updated = this.normalizeVehicle({
      ...list[idx],
      conductorNombre: nombre,
      conductorCedula: cedula,
      conductorTelefono: telefono,
      conductorLicenciaVenc: licVenc,
      conductorId: cedula || ''
    });

    list[idx] = updated;
    this._syncCollectionsForVehicle(updated);
    DB.set('vehiculos', updated.id, updated);

    this.closeQuickDriverModal();
    this.refreshAllSelectorsAndViews();
  },

  // ── Modal Completo: Agregar / Modificar Vehículo, Propietario y Documentos ──
  openVehicleModal(numInterno = null, focusSection = null) {
    const modal = document.getElementById('modal-vehicle-crud');
    if (!modal) return;

    const isEdit = Boolean(numInterno);
    const v = isEdit ? this.getVehicleByInterno(numInterno) : null;
    if (isEdit && !v) return alert('Vehículo no encontrado.');

    this._editingOriginalInterno = isEdit ? v.numInterno : null;

    document.getElementById('vc-modal-title').innerText = isEdit
      ? `✏️ Modificar Vehículo #${v.numInterno} (${v.placa || 'S/P'})`
      : '➕ Registrar Nuevo Vehículo en el Parque Automotor';

    document.getElementById('vc-interno').value = v ? v.numInterno : '';
    document.getElementById('vc-placa').value = v ? v.placa : '';
    document.getElementById('vc-clase').value = v ? v.clase : 'AUTOMOVIL';
    document.getElementById('vc-marca').value = v ? v.marca : '';
    document.getElementById('vc-modelo').value = v ? v.modelo : '';
    document.getElementById('vc-pasajeros').value = v ? v.pasajeros : '';
    document.getElementById('vc-licencia-transito').value = v ? v.tarjetaPropiedad : '';
    document.getElementById('vc-motor').value = v ? v.motor : '';
    document.getElementById('vc-chasis').value = v ? v.chasis : '';
    document.getElementById('vc-vin').value = v ? v.vin : '';

    document.getElementById('vc-prop-nombre').value = v ? v.propietarioNombre : '';
    document.getElementById('vc-prop-cedula').value = v ? v.propietarioCedula : '';
    document.getElementById('vc-prop-telefono').value = v ? v.propietarioTelefono : '';

    document.getElementById('vc-exp-soat').value = v ? v.expSoat : '';
    document.getElementById('vc-venc-soat').value = v ? v.vencSoat : '';
    document.getElementById('vc-exp-tecno').value = v ? v.expTecno : '';
    document.getElementById('vc-venc-tecno').value = v ? v.vencTecno : '';

    document.getElementById('vc-cond-nombre').value = v ? v.conductorNombre : '';
    document.getElementById('vc-cond-cedula').value = v ? v.conductorCedula : '';
    document.getElementById('vc-cond-telefono').value = v ? v.conductorTelefono : '';
    document.getElementById('vc-cond-lic-venc').value = v ? v.conductorLicenciaVenc : '';

    this.updateModalDocPreview();

    modal.classList.remove('hidden');
    modal.style.display = 'flex';

    setTimeout(() => {
      if (focusSection === 'owner') document.getElementById('vc-prop-nombre')?.focus();
      else if (focusSection === 'docs') document.getElementById('vc-venc-soat')?.focus();
      else if (!isEdit) document.getElementById('vc-interno')?.focus();
    }, 80);
  },

  closeVehicleModal() {
    const modal = document.getElementById('modal-vehicle-crud');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
    this._editingOriginalInterno = null;
  },

  onModalInternoInput() {
    const interno = (document.getElementById('vc-interno')?.value || '').trim();
    const claseSel = document.getElementById('vc-clase');
    if (!this._editingOriginalInterno && claseSel && interno) {
      if (interno.startsWith('5')) claseSel.value = 'MICROBUS';
      else if (interno.startsWith('6')) claseSel.value = 'AUTOMOVIL';
    }
  },

  copyOwnerToDriverInFullModal() {
    const pNom = (document.getElementById('vc-prop-nombre')?.value || '').trim();
    const pCed = (document.getElementById('vc-prop-cedula')?.value || '').trim();
    const pTel = (document.getElementById('vc-prop-telefono')?.value || '').trim();
    if (!pNom) return alert('Primero ingresa el nombre del propietario.');
    document.getElementById('vc-cond-nombre').value = pNom;
    document.getElementById('vc-cond-cedula').value = pCed;
    if (pTel) document.getElementById('vc-cond-telefono').value = pTel;
  },

  updateModalDocPreview() {
    const prevEl = document.getElementById('vc-doc-live-preview');
    if (!prevEl) return;
    const soatSt = this.evaluateDateStatus(document.getElementById('vc-venc-soat')?.value || '');
    const tecnoSt = this.evaluateDateStatus(document.getElementById('vc-venc-tecno')?.value || '');
    prevEl.innerHTML = `
      <span><b>Estado SOAT:</b> <span style="color:${soatSt.color};">${soatSt.icon} ${soatSt.label}</span></span>
      <span><b>Estado Técnico-Mecánica:</b> <span style="color:${tecnoSt.color};">${tecnoSt.icon} ${tecnoSt.label}</span></span>
    `;
  },

  saveVehicleFromModal() {
    const interno = (document.getElementById('vc-interno')?.value || '').trim();
    const placa = (document.getElementById('vc-placa')?.value || '').trim().toUpperCase();
    const clase = document.getElementById('vc-clase')?.value || 'AUTOMOVIL';

    if (!interno) return alert('⚠️ El Número Interno del vehículo es obligatorio.');
    if (!placa) return alert('⚠️ La Placa del vehículo es obligatoria.');

    const list = DB.cache.vehiculos || [];
    const duplicate = list.find(item =>
      item.activo !== false &&
      String(item.numInterno).trim() === interno &&
      String(item.numInterno).trim() !== String(this._editingOriginalInterno || '')
    );
    if (duplicate) {
      return alert(`⚠️ Ya existe un vehículo activo con el Número Interno #${interno} (Placa ${duplicate.placa}). Si deseas modificarlo, búscalo en la tabla y pulsa Editar.`);
    }

    const payload = this.normalizeVehicle({
      id: 'v_' + interno,
      numInterno: interno,
      placa,
      clase,
      tipoServicio: 'PUBLICO',
      marca: (document.getElementById('vc-marca')?.value || '').trim().toUpperCase(),
      modelo: (document.getElementById('vc-modelo')?.value || '').trim(),
      pasajeros: (document.getElementById('vc-pasajeros')?.value || '').trim(),
      tarjetaPropiedad: (document.getElementById('vc-licencia-transito')?.value || '').trim(),
      motor: (document.getElementById('vc-motor')?.value || '').trim(),
      chasis: (document.getElementById('vc-chasis')?.value || '').trim(),
      vin: (document.getElementById('vc-vin')?.value || '').trim(),
      propietarioNombre: (document.getElementById('vc-prop-nombre')?.value || '').trim().toUpperCase(),
      propietarioCedula: (document.getElementById('vc-prop-cedula')?.value || '').trim(),
      propietarioTelefono: (document.getElementById('vc-prop-telefono')?.value || '').trim(),
      expSoat: (document.getElementById('vc-exp-soat')?.value || '').trim(),
      vencSoat: (document.getElementById('vc-venc-soat')?.value || '').trim(),
      expTecno: (document.getElementById('vc-exp-tecno')?.value || '').trim(),
      vencTecno: (document.getElementById('vc-venc-tecno')?.value || '').trim(),
      conductorNombre: (document.getElementById('vc-cond-nombre')?.value || '').trim(),
      conductorCedula: (document.getElementById('vc-cond-cedula')?.value || '').trim(),
      conductorTelefono: (document.getElementById('vc-cond-telefono')?.value || '').trim(),
      conductorLicenciaVenc: (document.getElementById('vc-cond-lic-venc')?.value || '').trim(),
      activo: true
    });

    // Si cambió de número interno al editar, remover el anterior
    if (this._editingOriginalInterno && String(this._editingOriginalInterno) !== interno) {
      const oldId = 'v_' + this._editingOriginalInterno;
      DB.cache.vehiculos = list.filter(v => String(v.numInterno).trim() !== String(this._editingOriginalInterno));
      DB.delete('vehiculos', oldId);
    }

    this._syncCollectionsForVehicle(payload);
    DB.set('vehiculos', payload.id, payload);

    const wasEdit = Boolean(this._editingOriginalInterno);
    this.closeVehicleModal();
    this.refreshAllSelectorsAndViews();
    alert(wasEdit
      ? `✅ Vehículo #${interno} (${placa}) actualizado correctamente.`
      : `✅ Nuevo Vehículo #${interno} (${placa}) agregado al parque automotor.`);
  },

  deleteVehicle(numInterno) {
    const v = this.getVehicleByInterno(numInterno);
    if (!v) return;

    const ok = confirm(
      `⚠️ ¿Confirmas dar de baja / eliminar el vehículo #${v.numInterno} (Placa: ${v.placa || 'S/P'})?\n\n` +
      `Propietario: ${v.propietarioNombre || 'N/A'}\n` +
      `Nota: Los recibos históricos ya emitidos se conservarán en contabilidad, pero el vehículo saldrá de la flota activa.`
    );
    if (!ok) return;

    DB.cache.vehiculos = (DB.cache.vehiculos || []).filter(item => String(item.numInterno).trim() !== String(v.numInterno));
    DB.cache.propietarios = (DB.cache.propietarios || []).filter(p => String(p.numInterno).trim() !== String(v.numInterno));
    DB.cache.conductores = (DB.cache.conductores || []).filter(c => String(c.numInterno).trim() !== String(v.numInterno));
    DB.delete('vehiculos', v.id || ('v_' + v.numInterno));

    this.refreshAllSelectorsAndViews();
  },

  // ── Importar y Exportar Excel (Formato DATOSDIC2026.xlsx) ──
  triggerFleetExcelImport() {
    const inp = document.getElementById('fleet-excel-file-input');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  },

  _parseSheetDate(val) {
    if (val === undefined || val === null || val === '') return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      return val.toISOString().split('T')[0];
    }
    const s = String(val).trim();
    if (!s || s === '-' || s === '*****') return '';
    const num = Number(s);
    if (!isNaN(num) && num > 30000 && num < 65000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + Math.round(num) * 86400000);
      return dt.toISOString().split('T')[0];
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    return '';
  },

  handleFleetExcelImport(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') {
      return alert('⚠️ La librería Excel (SheetJS) requiere conexión la primera vez o recargar la página.');
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const sheetName = wb.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });

        // Conservar conductores ya asignados en la app por número interno
        const currentDrivers = new Map();
        this.getActiveFleet().forEach(v => {
          if (v.conductorNombre || v.propietarioTelefono) {
            currentDrivers.set(v.numInterno, v);
          }
        });

        const imported = [];
        rows.forEach((r, idx) => {
          if (idx < 2) return; // Saltar doble encabezado de DATOSDIC2026.xlsx
          const rawInt = String(r[0] || '').trim().replace(/\.0$/, '');
          if (!rawInt || isNaN(parseInt(rawInt, 10))) return;

          const prev = currentDrivers.get(rawInt);
          const claseRaw = String(r[7] || '').toUpperCase();
          const clase = (claseRaw.includes('MICRO') || rawInt.startsWith('5')) ? 'MICROBUS' : 'AUTOMOVIL';

          const veh = this.normalizeVehicle({
            id: 'v_' + rawInt,
            numInterno: rawInt,
            placa: String(r[1] || '').trim().toUpperCase(),
            propietarioNombre: String(r[2] || '').trim().replace(/\s+/g, ' '),
            propietarioCedula: String(r[3] || '').trim().replace(/\.0$/, ''),
            propietarioTelefono: prev?.propietarioTelefono || '',
            tipoServicio: String(r[4] || 'PUBLICO').trim() || 'PUBLICO',
            tarjetaPropiedad: String(r[5] || '').trim().replace(/\.0$/, ''),
            motor: String(r[6] || '').trim(),
            clase,
            modelo: String(r[8] || '').trim().replace(/\.0$/, ''),
            marca: String(r[9] || '').trim(),
            pasajeros: String(r[10] || '').trim().replace(/\.0$/, ''),
            chasis: String(r[11] || '').trim(),
            vin: String(r[12] || '').trim(),
            expTecno: this._parseSheetDate(r[13]),
            vencTecno: this._parseSheetDate(r[14]),
            expSoat: this._parseSheetDate(r[15]),
            vencSoat: this._parseSheetDate(r[16]),
            // Si el Excel trae columnas extra de conductor (R, S, T = 17, 18, 19), las lee; si no, conserva las actuales
            conductorNombre: String(r[17] || prev?.conductorNombre || '').trim(),
            conductorCedula: String(r[18] || prev?.conductorCedula || '').trim(),
            conductorTelefono: String(r[19] || prev?.conductorTelefono || '').trim(),
            conductorLicenciaVenc: this._parseSheetDate(r[20]) || prev?.conductorLicenciaVenc || '',
            activo: true
          });
          imported.push(veh);
        });

        if (imported.length === 0) {
          return alert('⚠️ No se detectaron filas válidas de vehículos en el archivo seleccionado.');
        }

        if (!confirm(`📂 Se detectaron ${imported.length} vehículos en "${file.name}".\n\n¿Deseas actualizar la base del Parque Automotor con este archivo? (Se conservarán los conductores ya vinculados y todo el historial de recaudos).`)) {
          return;
        }

        DB.cache.vehiculos = DB._dedupeVehiculos(imported);
        DB.cache.propietarios = [];
        DB.cache.conductores = [];
        DB.cache.vehiculos.forEach(v => this._syncCollectionsForVehicle(v));
        DB.saveLocalCache();

        this.refreshAllSelectorsAndViews();
        alert(`✅ Base actualizada exitosamente con ${DB.cache.vehiculos.length} vehículos.`);
      } catch (err) {
        alert('❌ Error al procesar el archivo Excel: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  },

  exportFleetToExcel() {
    if (typeof XLSX === 'undefined') {
      return alert('⚠️ Librería Excel (XLSX) no disponible sin internet.');
    }
    const list = this.getActiveFleet();
    const aoa = [
      ['N° INTERNO', 'PLACA', 'NOMBRE PROPIETARIO', '', '', '', '', '', '', '', '', '', '', 'TÉCNICO MECÁNICA', '', 'SOAT', '', 'CONDUCTOR VINCULADO', '', '', ''],
      ['', '', '', 'CEDULA', 'TIPO DE SERVICIO', 'N° LICENC', 'N° MOTOR', 'CLASE', 'MODELO', 'MARCA', 'N° PASAJEROS', 'N° CHASIS', 'N° DE VIN', 'Fecha Expedición', 'Fecha de Vigencia', 'Fecha Expedición', 'Fecha de Vigencia', 'Nombre Conductor', 'Cédula Conductor', 'Teléfono Conductor', 'Venc. Licencia']
    ];
    list.forEach(v => {
      aoa.push([
        v.numInterno, v.placa, v.propietarioNombre, v.propietarioCedula,
        v.tipoServicio || 'PUBLICO', v.tarjetaPropiedad, v.motor, v.clase,
        v.modelo, v.marca, v.pasajeros, v.chasis, v.vin,
        v.expTecno, v.vencTecno, v.expSoat, v.vencSoat,
        v.conductorNombre, v.conductorCedula, v.conductorTelefono, v.conductorLicenciaVenc
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Parque_Automotor_Alfa');
    const today = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `DATOS_FLOTA_ALFA_${today}.xlsx`);
  },

  // ── Copia de Seguridad Completa (Exportar / Importar entre PCs, 100% Offline) ──
  buildBackupPayload() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    // Sincronizar caché en memoria antes de empaquetar
    if (typeof DB !== 'undefined' && typeof DB.saveLocalCache === 'function') {
      DB.saveLocalCache();
    }

    let historialRecaudos = [];
    try {
      historialRecaudos = JSON.parse(localStorage.getItem('ALFA_HISTORIAL_RECAUDOS') || '[]');
    } catch (e) {}

    const recaudoCalendars = {};
    const extraKeys = {};
    if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith('ALFA_RECAUDO_')) {
          try {
            recaudoCalendars[k] = JSON.parse(localStorage.getItem(k));
          } catch (e) {
            recaudoCalendars[k] = localStorage.getItem(k);
          }
        } else if (
          (k.startsWith('alfa_') || k.startsWith('ALFA_')) &&
          k !== 'alfa_local_cache' &&
          k !== 'ALFA_HISTORIAL_RECAUDOS' &&
          k !== 'alfa_session' &&
          k !== 'alfa_last_backup_at'
        ) {
          extraKeys[k] = localStorage.getItem(k);
        }
      }
    }

    const cacheCopy = (typeof DB !== 'undefined' && DB.cache)
      ? JSON.parse(JSON.stringify(DB.cache))
      : {};

    const vehCount = Array.isArray(cacheCopy.vehiculos) ? cacheCopy.vehiculos.filter(v => v && v.activo !== false).length : 0;
    const calCount = Object.keys(recaudoCalendars).length;

    return {
      meta: {
        app: 'ALFA_TRANSPORTE_SISTEMA_RECAUDO',
        formatVersion: '1.0',
        seedVersion: (typeof localStorage !== 'undefined' && localStorage.getItem('alfa_fleet_seed_version')) || 'DATOSDIC2026_V1',
        exportedAtISO: now.toISOString(),
        exportedAtLocal: stamp,
        vehiculosCount: vehCount,
        recibosCount: Array.isArray(historialRecaudos) ? historialRecaudos.length : 0,
        calendariosCount: calCount
      },
      alfa_local_cache: cacheCopy,
      alfa_historial_recaudos: historialRecaudos,
      recaudo_calendars: recaudoCalendars,
      extra_keys: extraKeys
    };
  },

  openBackupModal() {
    const modal = document.getElementById('modal-system-backup');
    if (!modal) return;
    this.refreshBackupModalStats();
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  },

  closeBackupModal() {
    const modal = document.getElementById('modal-system-backup');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
  },

  refreshBackupModalStats() {
    const statsEl = document.getElementById('backup-current-stats');
    if (!statsEl) return;
    const snap = this.buildBackupPayload();
    const lastBackup = (typeof localStorage !== 'undefined' && localStorage.getItem('alfa_last_backup_at')) || 'Ninguna aún en este PC';
    statsEl.innerHTML = `
      <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; text-align:center; margin-bottom:8px;">
        <div style="background:#1e293b; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div style="font-size:0.68rem; color:#94a3b8;">VEHÍCULOS ACTIVOS</div>
          <div style="font-size:1.2rem; font-weight:900; color:var(--gold);">${snap.meta.vehiculosCount}</div>
        </div>
        <div style="background:#1e293b; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div style="font-size:0.68rem; color:#94a3b8;">RECIBOS EMITIDOS</div>
          <div style="font-size:1.2rem; font-weight:900; color:#10b981;">${snap.meta.recibosCount}</div>
        </div>
        <div style="background:#1e293b; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div style="font-size:0.68rem; color:#94a3b8;">PLANILLAS / MESES</div>
          <div style="font-size:1.2rem; font-weight:900; color:#38bdf8;">${snap.meta.calendariosCount}</div>
        </div>
      </div>
      <div style="font-size:0.74rem; color:#94a3b8; text-align:center;">
        🕒 Última copia descargada en este equipo: <strong style="color:#e2e8f0;">${this._esc(lastBackup)}</strong>
      </div>
    `;
  },

  exportFullSystemBackup() {
    try {
      const payload = this.buildBackupPayload();
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const fileStamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
      const fileName = `Copia_Seguridad_Alfa_${fileStamp}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('alfa_last_backup_at', payload.meta.exportedAtLocal);
      }
      this.refreshBackupModalStats();
    } catch (err) {
      alert('❌ Error al generar la copia de seguridad: ' + err.message);
    }
  },

  triggerImportBackupFile() {
    const inp = document.getElementById('system-backup-file-input');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  },

  applyBackupPayload(parsed, mode = 'replace') {
    if (!parsed || typeof parsed !== 'object' || (!parsed.alfa_local_cache && !parsed.recaudo_calendars && !parsed.alfa_historial_recaudos)) {
      throw new Error('El archivo seleccionado no es una copia de seguridad válida de Alfa Transportes.');
    }

    const seedVer = parsed.meta?.seedVersion || 'DATOSDIC2026_V1';

    if (mode === 'replace') {
      // Limpiar llaves previas de calendarios para dejar el PC idéntico a la copia
      if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number') {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ALFA_RECAUDO_')) toRemove.push(k);
        }
        toRemove.forEach(k => localStorage.removeItem(k));
      }

      if (parsed.alfa_local_cache && typeof DB !== 'undefined') {
        Object.keys(parsed.alfa_local_cache).forEach(k => {
          DB.cache[k] = parsed.alfa_local_cache[k];
        });
        DB.cache.vehiculos = DB._dedupeVehiculos(DB.cache.vehiculos || []);
      }

      const hist = Array.isArray(parsed.alfa_historial_recaudos) ? parsed.alfa_historial_recaudos : [];
      localStorage.setItem('ALFA_HISTORIAL_RECAUDOS', JSON.stringify(hist));

      const cals = parsed.recaudo_calendars || {};
      Object.keys(cals).forEach(k => {
        const val = typeof cals[k] === 'string' ? cals[k] : JSON.stringify(cals[k]);
        localStorage.setItem(k, val);
      });

      const extras = parsed.extra_keys || {};
      Object.keys(extras).forEach(k => {
        if (extras[k] !== null && extras[k] !== undefined) {
          localStorage.setItem(k, String(extras[k]));
        }
      });
    } else {
      // Modo fusionar (merge): combina vehículos, recibos sin duplicar reciboId y días pagados en calendarios
      if (parsed.alfa_local_cache && Array.isArray(parsed.alfa_local_cache.vehiculos) && typeof DB !== 'undefined') {
        const mapVeh = new Map();
        (DB.cache.vehiculos || []).forEach(v => { if (v && v.numInterno) mapVeh.set(String(v.numInterno), v); });
        parsed.alfa_local_cache.vehiculos.forEach(v => { if (v && v.numInterno) mapVeh.set(String(v.numInterno), v); });
        DB.cache.vehiculos = DB._dedupeVehiculos(Array.from(mapVeh.values()));
        DB.cache.propietarios = [];
        DB.cache.conductores = [];
        DB.cache.vehiculos.forEach(v => this._syncCollectionsForVehicle(this.normalizeVehicle(v)));
      }

      let localHist = [];
      try { localHist = JSON.parse(localStorage.getItem('ALFA_HISTORIAL_RECAUDOS') || '[]'); } catch (e) {}
      const incomingHist = Array.isArray(parsed.alfa_historial_recaudos) ? parsed.alfa_historial_recaudos : [];
      const seenRec = new Set(localHist.map(r => r.reciboId));
      incomingHist.forEach(tx => {
        if (tx && tx.reciboId && !seenRec.has(tx.reciboId)) {
          seenRec.add(tx.reciboId);
          localHist.push(tx);
        }
      });
      localHist.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      localStorage.setItem('ALFA_HISTORIAL_RECAUDOS', JSON.stringify(localHist));
      if (typeof DB !== 'undefined' && DB.cache) {
        DB.cache.transacciones_recaudo = localHist;
      }

      const cals = parsed.recaudo_calendars || {};
      Object.keys(cals).forEach(k => {
        const incObj = typeof cals[k] === 'string' ? JSON.parse(cals[k]) : cals[k];
        let curObj = null;
        try {
          const rawCur = localStorage.getItem(k);
          if (rawCur) curObj = JSON.parse(rawCur);
        } catch (e) {}
        if (!curObj) {
          localStorage.setItem(k, JSON.stringify(incObj));
        } else {
          curObj.dias = { ...(incObj.dias || {}), ...(curObj.dias || {}) };
          // Priorizar días pagados (estado 1) de cualquiera de los dos
          Object.keys(incObj.dias || {}).forEach(d => {
            if (incObj.dias[d]?.estado === 1) curObj.dias[d] = incObj.dias[d];
          });
          localStorage.setItem(k, JSON.stringify(curObj));
        }
      });
    }

    // Sincronizar DB.cache.recaudos desde todas las llaves ALFA_RECAUDO_*
    if (typeof DB !== 'undefined' && DB.cache && typeof localStorage !== 'undefined' && typeof localStorage.length === 'number') {
      const recList = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('ALFA_RECAUDO_')) {
          try { recList.push(JSON.parse(localStorage.getItem(k))); } catch (e) {}
        }
      }
      DB.cache.recaudos = recList;
    }

    localStorage.setItem('alfa_fleet_seed_version', seedVer);
    if (typeof DB !== 'undefined' && typeof DB.saveLocalCache === 'function') {
      DB.saveLocalCache();
    }
  },

  handleImportBackupFile(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;

    const mode = document.querySelector('input[name="backup-restore-mode"]:checked')?.value || 'replace';
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        const meta = parsed.meta || {};
        const vehC = meta.vehiculosCount ?? (parsed.alfa_local_cache?.vehiculos?.length || 0);
        const recC = meta.recibosCount ?? (parsed.alfa_historial_recaudos?.length || 0);
        const calC = meta.calendariosCount ?? Object.keys(parsed.recaudo_calendars || {}).length;
        const fechaExp = meta.exportedAtLocal || meta.exportedAtISO || 'Desconocida';

        const modeDesc = mode === 'replace'
          ? '🔄 REEMPLAZAR TODO (este PC quedará exactamente igual a la copia)'
          : '➕ COMBINAR DATOS (unir recibos y días pagados sin borrar lo actual)';

        const ok = confirm(
          `📂 Archivo de Copia de Seguridad detectado:\n\n` +
          `• Fecha de la copia: ${fechaExp}\n` +
          `• Vehículos incluidos: ${vehC}\n` +
          `• Recibos de recaudo: ${recC}\n` +
          `• Calendarios mensuales: ${calC}\n\n` +
          `Modo seleccionado: ${modeDesc}\n\n` +
          `¿Confirmas restaurar esta copia de seguridad ahora?`
        );
        if (!ok) return;

        this.applyBackupPayload(parsed, mode);
        this.closeBackupModal();
        this.refreshAllSelectorsAndViews();
        if (typeof onRecaudoParamChange === 'function') onRecaudoParamChange('init');
        if (typeof renderLedgerView === 'function') renderLedgerView();
        alert(`✅ ¡Copia de seguridad restaurada exitosamente!\n\nSe cargaron ${vehC} vehículos, ${recC} recibos y ${calC} calendarios mensuales.`);
      } catch (err) {
        alert('❌ Error al leer o restaurar la copia de seguridad: ' + err.message);
      }
    };
    reader.readAsText(file, 'utf-8');
  },

  _esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
};

window.FleetManager = FleetManager;
