// Generador e Impresor de Tirillas Térmicas 80mm (72mm ancho útil) - Alfa Transportes S.A.

(function () {
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatTicketNum(n) {
    return String(n || 1).padStart(5, "0");
  }

  // Genera el HTML de una Tirilla de Despacho por Viaje Individual (80mm)
  function renderTripTicketHTML(trip, metaInfo) {
    const {
      dateStr = "",
      modalityLabel = "",
      ticketNo = 1,
      dispatchedAt = ""
    } = metaInfo || {};

    const checkpointsRows = (trip.checkpoints || [])
      .map(
        (cp) => `
        <tr>
          <td style="padding:2px 0; border-bottom:1px dotted #999;">${escapeHtml(cp.label)}</td>
          <td style="padding:2px 0; border-bottom:1px dotted #999; text-align:right; font-weight:700;">${escapeHtml(cp.hm)}</td>
        </tr>`
      )
      .join("");

    const nextBlock = trip.nextRoute
      ? `<div style="margin-top:6px; border:1px dashed #000; padding:4px; font-size:11px;">
           <div style="font-weight:700; text-transform:uppercase;">Próximo Turno Programado:</div>
           <div style="display:flex; justify-content:space-between; margin-top:2px;">
             <span><strong>${escapeHtml(trip.nextHm)}</strong> - ${escapeHtml(trip.nextRoute)}</span>
             <span>${trip.isHookedAC ? "ENGANCHE" : `Desc: ${trip.restMin ?? 0}m`}</span>
           </div>
         </div>`
      : `<div style="margin-top:6px; border:1px dashed #000; padding:4px; text-align:center; font-size:11px; font-weight:700;">
           ÚLTIMO RECORRIDO DE LA JORNADA
         </div>`;

    return `
      <div class="tirilla-ticket">
        <div style="text-align:center; border-bottom:2px solid #000; padding-bottom:4px; margin-bottom:5px;">
          <div style="font-size:14px; font-weight:900; letter-spacing:0.5px;">ALFA TRANSPORTES S.A.</div>
          <div style="font-size:9.5px; font-weight:600;">SOC. TRANSPORTADORA Y COMERCIALIZADORA</div>
          <div style="font-size:9.5px;">Ocaña, N. de S. | Control de Auto-Despacho</div>
        </div>

        <div style="display:flex; justify-content:space-between; font-size:10.5px; margin-bottom:4px;">
          <span><strong>TIRILLA N°:</strong> ${formatTicketNum(ticketNo)}</span>
          <span><strong>FECHA:</strong> ${escapeHtml(dateStr)}</span>
        </div>

        <div style="border:2px solid #000; padding:5px; margin-bottom:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:9.5px; font-weight:700;">VEHÍCULO INTERNO</div>
              <div style="font-size:24px; font-weight:900; line-height:1;">N° ${escapeHtml(trip.interno)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px; font-weight:800; border:1px solid #000; padding:1px 5px; display:inline-block;">TARJETA ${escapeHtml(trip.cardId)}</div>
              <div style="font-size:12px; font-weight:800; margin-top:3px;">PLACA: ${escapeHtml(trip.placa)}</div>
            </div>
          </div>
          <div style="font-size:10px; margin-top:4px; border-top:1px solid #000; padding-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            <strong>COND:</strong> ${escapeHtml(trip.conductor)}
          </div>
        </div>

        <div style="background:#000; color:#fff; text-align:center; padding:5px 4px; margin-bottom:6px; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
          <div style="font-size:9.5px; letter-spacing:1px;">RUTA ASIGNADA (VUELTA ${trip.tripNumber}/${trip.totalCardTrips})</div>
          <div style="font-size:16px; font-weight:900; margin-top:1px;">${escapeHtml(trip.route)}</div>
          ${trip.reassignedFrom ? `<div style="font-size:9.5px; font-weight:800; margin-top:2px; border-top:1px dashed #fff; padding-top:2px;">★ VUELTA DE APOYO / RELEVO (POR INT #${escapeHtml(trip.reassignedFrom)})</div>` : ""}
        </div>

        <div style="display:flex; justify-content:space-between; border-top:1px solid #000; border-bottom:1px solid #000; padding:4px 0; margin-bottom:6px;">
          <div style="text-align:center; width:48%; border-right:1px solid #000;">
            <div style="font-size:9.5px; font-weight:700;">HORA SALIDA</div>
            <div style="font-size:17px; font-weight:900;">${escapeHtml(trip.startHm)}</div>
            <div style="font-size:9px;">${escapeHtml(trip.startAmPm)}</div>
          </div>
          <div style="text-align:center; width:48%;">
            <div style="font-size:9.5px; font-weight:700;">LLEGADA EST.</div>
            <div style="font-size:17px; font-weight:900;">${escapeHtml(trip.endHm)}</div>
            <div style="font-size:9px;">Dur: ${trip.duration} min</div>
          </div>
        </div>

        <div style="font-size:10.5px; margin-bottom:4px;">
          <div style="font-weight:800; text-transform:uppercase; margin-bottom:2px;">Puntos de Control / Relojes:</div>
          <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
            <tbody>
              ${checkpointsRows}
            </tbody>
          </table>
        </div>

        ${nextBlock}

        ${
          window.AlfaControl && window.AlfaControl.qrSvg(window.AlfaControl.tripPayload(dateStr, trip.uid), 30)
            ? `<div style="margin-top:8px; text-align:center; border-top:1px dashed #000; padding-top:6px;">
                 <div style="font-size:9.5px; font-weight:800; text-transform:uppercase; margin-bottom:3px;">Escanear al llegar a terminal</div>
                 ${window.AlfaControl.qrSvg(window.AlfaControl.tripPayload(dateStr, trip.uid), 30)}
                 <div style="font-size:8.5px; margin-top:2px;">Debe llegar: <strong>${escapeHtml(trip.endHm)}</strong> · Int ${escapeHtml(trip.interno)}</div>
               </div>`
            : ""
        }

        <div style="margin-top:10px; padding-top:6px; border-top:1px solid #000; font-size:9px; text-align:center;">
          <div>Modalidad: ${escapeHtml(modalityLabel)} | Emitido: ${escapeHtml(dispatchedAt || trip.startHm)}</div>
          <div style="margin-top:12px; border-top:1px solid #000; width:75%; margin-left:auto; margin-right:auto; padding-top:2px;">
            FIRMA DESPACHADOR / SELLO CONTROL
          </div>
        </div>
      </div>
    `;
  }

  // Genera el HTML de una Tirilla de Tarjeta Completa del Día por Vehículo (80mm)
  function renderFullCardTicketHTML(card, metaInfo) {
    const {
      dateStr = "",
      modalityLabel = "",
      shiftLabel = ""
    } = metaInfo || {};

    const rows = card.trips
      .map((t) => {
        const cpsLine =
          t.checkpoints && t.checkpoints.length
            ? `<tr>
                <td colspan="4" style="padding:1px 2px 4px 10px; border-bottom:1px dashed #999; font-size:8.5px; color:#111; line-height:1.25;">
                  <strong>PC:</strong> ${t.checkpoints.map((cp) => `${escapeHtml(cp.label)} ${escapeHtml(cp.hm)}`).join(" | ")}
                </td>
              </tr>`
            : "";
        return `
        <tr>
          <td style="padding:3px 2px 1px 2px; ${cpsLine ? "" : "border-bottom:1px solid #ccc;"} font-weight:800; text-align:center;">${t.tripNumber}</td>
          <td style="padding:3px 2px 1px 2px; ${cpsLine ? "" : "border-bottom:1px solid #ccc;"} font-weight:900; font-size:12px;">${escapeHtml(t.startHm)}</td>
          <td style="padding:3px 2px 1px 2px; ${cpsLine ? "" : "border-bottom:1px solid #ccc;"} font-weight:700;">${escapeHtml(t.route)}${t.reassignedFrom ? ` <span style="font-size:9px;">[APOYO #${escapeHtml(t.reassignedFrom)}]</span>` : ""}</td>
          <td style="padding:3px 2px 1px 2px; ${cpsLine ? "" : "border-bottom:1px solid #ccc;"} text-align:right; font-size:10px;">${escapeHtml(t.endHm)}</td>
        </tr>${cpsLine}`;
      })
      .join("");

    return `
      <div class="tirilla-ticket">
        <div style="text-align:center; border-bottom:2px solid #000; padding-bottom:4px; margin-bottom:5px;">
          <div style="font-size:14px; font-weight:900;">ALFA TRANSPORTES S.A.</div>
          <div style="font-size:10px; font-weight:700;">TARJETA DIARIA DE RECORRIDOS</div>
          <div style="font-size:9.5px;">Fecha: ${escapeHtml(dateStr)} | ${escapeHtml(modalityLabel)}</div>
          <div style="font-size:9px;">${escapeHtml(shiftLabel)}</div>
        </div>

        <div style="border:2px solid #000; padding:5px; margin-bottom:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <div style="font-size:9.5px; font-weight:700;">INTERNO</div>
              <div style="font-size:22px; font-weight:900; line-height:1;">N° ${escapeHtml(card.vehicle.interno)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:13px; font-weight:900; background:#000; color:#fff; padding:1px 6px; display:inline-block; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
                TARJETA ${escapeHtml(card.cardId)}
              </div>
              <div style="font-size:11px; font-weight:800; margin-top:2px;">PLACA: ${escapeHtml(card.vehicle.placa)}</div>
            </div>
          </div>
          <div style="font-size:10px; margin-top:4px; border-top:1px solid #000; padding-top:2px;">
            <strong>COND:</strong> ${escapeHtml(card.vehicle.conductor)}
          </div>
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:6px;">
          <thead>
            <tr style="border-bottom:2px solid #000; font-size:9.5px; text-transform:uppercase;">
              <th style="padding:2px; text-align:center;">#</th>
              <th style="padding:2px; text-align:left;">Salida</th>
              <th style="padding:2px; text-align:left;">Ruta Asignada</th>
              <th style="padding:2px; text-align:right;">Fin</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="4" style="text-align:center; padding:8px;">Sin viajes asignados</td></tr>'}
          </tbody>
        </table>

        <div style="display:flex; justify-content:space-between; font-size:10px; font-weight:700; border-top:1px dashed #000; padding-top:4px;">
          <span>Total Recorridos: ${card.trips.length}</span>
          <span>Cero Solapamientos</span>
        </div>

        <div style="margin-top:12px; font-size:9px; text-align:center;">
          <div style="border-top:1px solid #000; width:75%; margin:10px auto 2px auto; padding-top:2px;">
            SELLO DESPACHO ALFA S.A.
          </div>
        </div>
      </div>
    `;
  }

  // Abre la tirilla en una ventana aparte (proceso independiente) para NO detener el Agente y la cierra a los 20s
  function printTicketsHTML(ticketsArray) {
    if (!ticketsArray || !ticketsArray.length) return;

    const bodyHtml = ticketsArray
      .map((html, idx) => {
        const isLast = idx === ticketsArray.length - 1;
        return `<div class="${isLast ? "tirilla-page-last" : "tirilla-page-break"}">${html}</div>`;
      })
      .join("");

    const win = window.open("", "_blank", "width=420,height=740");
    if (win) {
      win.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Tirilla 80mm - Alfa S.A.</title>
  <style>
    @page { size: 80mm auto; margin: 0; }
    body { margin: 0; padding: 2mm; width: 76mm; background: #fff; color: #000; font-family: 'Courier New', monospace; }
    .tirilla-ticket { width: 72mm; margin: 0 auto; }
    .tirilla-page-break { page-break-after: always; break-after: page; }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    setTimeout(function() { try { window.print(); } catch(e) {} }, 150);
    setTimeout(function() { try { window.close(); } catch(e) {} }, 20000);
  </script>
</body>
</html>`);
      win.document.close();
      setTimeout(() => { try { if (!win.closed) win.close(); } catch (e) {} }, 20000);
      return;
    }

    // Fallback si el navegador bloquea ventanas emergentes
    const container = document.getElementById("thermal-print-root");
    if (!container) return;
    container.innerHTML = bodyHtml;
    setTimeout(() => { window.print(); }, 80);
  }

  // Abre vista dedicada de 80mm en pestaña aparte (ideal para guardar como PDF de 80mm o revisar lote)
  function openTicketsInNewTab(ticketsArray, title) {
    if (!ticketsArray || !ticketsArray.length) return;
    const win = window.open("", "_blank", "width=420,height=740");
    if (!win) {
      alert("Permita las ventanas emergentes para abrir la vista externa de tirilla 80mm.");
      return;
    }
    const pagesHtml = ticketsArray
      .map((html, idx) => {
        const isLast = idx === ticketsArray.length - 1;
        return `<div class="${isLast ? "tirilla-page-last" : "tirilla-page-break"}">${html}</div>`;
      })
      .join("");

    win.document.write(`<!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtml(title || "Tirilla 80mm - Alfa Transportes")}</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          * { box-sizing: border-box; }
          body {
            font-family: 'Courier New', Courier, monospace, Arial;
            margin: 0;
            padding: 8px;
            background: #e2e8f0;
            color: #000;
          }
          .no-print-bar {
            width: 76mm;
            margin: 0 auto 10px auto;
            display: flex;
            gap: 6px;
          }
          .no-print-bar button {
            flex: 1;
            padding: 8px;
            font-weight: bold;
            cursor: pointer;
            border: 1px solid #0f172a;
            border-radius: 6px;
            background: #0f172a;
            color: #fff;
          }
          .tirilla-ticket {
            width: 72mm;
            margin: 0 auto 12px auto;
            background: #fff;
            padding: 3mm 2mm;
            box-shadow: 0 2px 8px rgba(0,0,0,0.15);
          }
          .tirilla-page-break {
            page-break-after: always;
            break-after: page;
          }
          @media print {
            body { background: #fff; padding: 0; margin: 0; width: 80mm; }
            .no-print-bar { display: none !important; }
            .tirilla-ticket {
              width: 72mm;
              margin: 0 auto;
              box-shadow: none;
              padding: 2mm 1mm;
            }
          }
        </style>
      </head>
      <body>
        <div class="no-print-bar">
          <button onclick="window.print()">Imprimir 80mm (${ticketsArray.length})</button>
          <button onclick="window.close()" style="background:#475569;">Cerrar</button>
        </div>
        ${pagesHtml}
      </body>
      </html>`);
    win.document.close();
  }

  window.AlfaTirillaPrinter = {
    renderTripTicketHTML,
    renderFullCardTicketHTML,
    printTicketsHTML,
    openTicketsInNewTab
  };
})();
