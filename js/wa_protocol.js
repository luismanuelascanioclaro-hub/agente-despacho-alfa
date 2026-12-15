// Formato de los mensajes de WhatsApp entre el panel de despacho y la app del conductor.
// Son líneas de texto planas: sobreviven a copiar/pegar y a reenviar por WhatsApp.
//
//  Tarjeta (panel -> conductor):
//    ALFA|C|2026-12-01|502|573001112233|2,1|13,404,477,404,422,447,477;11,...
//         fecha  interno  tel. despacho  tolerancias  viajes: ruta,salida,llegada,minuto de cada punto
//
//  Lectura (conductor -> panel):
//    ALFA|R|2026-12-01|502|P|13|2|425.40|qr
//         fecha  interno  tipo ruta punto minuto-del-día  origen (qr | manual)
(function () {
  function cleanPhone(raw) {
    const d = String(raw || "").replace(/\D/g, "");
    if (!d) return "";
    return d.length === 10 && d.startsWith("3") ? "57" + d : d;
  }

  function encodeCardLine(o) {
    const trips = (o.trips || []).map((t) => [t.c, t.s, t.e].concat(t.k).join(",")).join(";");
    return `ALFA|C|${o.date}|${o.interno}|${cleanPhone(o.phone)}|${o.lateTol},${o.earlyTol}|${trips}`;
  }

  function decodeCardLine(text) {
    const m = String(text || "").match(/ALFA\|C\|(\d{4}-\d{2}-\d{2})\|([^|\s]+)\|([^|\s]*)\|(\d+),(\d+)\|([^\s]*)/);
    if (!m) return null;
    const trips = m[6]
      .split(";")
      .filter(Boolean)
      .map((s) => {
        const a = s.split(",").map(Number);
        return { c: String(a[0]), s: a[1], e: a[2], k: a.slice(3) };
      });
    return {
      date: m[1],
      interno: m[2],
      phone: m[3],
      lateTol: Number(m[4]),
      earlyTol: Number(m[5]),
      trips
    };
  }

  function encodeReportLine(r) {
    return `ALFA|R|${r.date}|${r.interno}|P|${r.code}|${r.idx}|${Number(r.min).toFixed(2)}|${r.src || "qr"}`;
  }

  function decodeReportLines(text) {
    const re = /ALFA\|R\|(\d{4}-\d{2}-\d{2})\|([^|\s]+)\|P\|([^|\s]+)\|(\d+)\|([\d.]+)\|([a-z]+)/g;
    const out = [];
    let m;
    while ((m = re.exec(String(text || "")))) {
      out.push({
        date: m[1],
        interno: m[2],
        code: m[3],
        idx: Number(m[4]),
        min: parseFloat(m[5]),
        src: m[6]
      });
    }
    return out;
  }

  window.AlfaWA = { cleanPhone, encodeCardLine, decodeCardLine, encodeReportLine, decodeReportLines };
})();
