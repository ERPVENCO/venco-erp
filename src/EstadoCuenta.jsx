import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { descargarXLSX, diaBogota } from "./reportes/ReporteFinanzas";

// Estado de cuenta por proveedor: compras a crédito (+), pagos (−) y saldo corrido.
const cop = (v) => (v < 0 ? "-$ " : "$ ") + Math.round(Math.abs(v || 0)).toLocaleString("es-CO");
const dmy = (f) => String(f || "").split("-").reverse().join("/");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Qué cambia entre cuentas por pagar (proveedores) y por cobrar (clientes)
const CFG = {
  cxp: { vista: "vista_cuentas_por_pagar", id: "compra_id", nom: "proveedor_nombre", sin: "Sin proveedor", terceros: "proveedores", tercero: "proveedor", pagosTabla: "egresos", link: "compra_id",
    filtroPagos: (q) => q.eq("tipo_registro", "abono_cxp"), cargo: "Compras", pago: "Pagos", cargoTxt: "compra", pagoTxt: "pago", pagoDet: "Pago", docDet: "Compra a crédito",
    fecha: (c) => String(c.fecha_compra || "").slice(0, 10), factura: (c) => c.factura_proveedor, saldoTxt: "Saldo pendiente", cuenta: "la cuenta por pagar" },
  cxc: { vista: "vista_cuentas_por_cobrar", id: "venta_id", nom: "cliente_nombre", sin: "Sin cliente", terceros: "clientes", tercero: "cliente", pagosTabla: "ingresos", link: "venta_id",
    filtroPagos: (q) => q.not("venta_id", "is", null), cargo: "Ventas", pago: "Cobros", cargoTxt: "venta", pagoTxt: "cobro", pagoDet: "Cobro", docDet: "Venta a crédito",
    fecha: (c) => diaBogota(c.creado_en), factura: () => "", saldoTxt: "Saldo por cobrar", cuenta: "la cuenta por cobrar" },
};
const campo = { padding: "8px 10px", borderRadius: 6, border: "1px solid #ccc", fontSize: 13 };
const boton = { ...campo, cursor: "pointer", fontWeight: 700, background: "#fff" };

export default function EstadoCuenta({ tipo = "cxp", proveedorInicial = "", onClose }) {
  const K = CFG[tipo] || CFG.cxp;
  const COLS = ["Fecha", "Documento", "Detalle", K.cargo, K.pago, "Saldo"];
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [prov, setProv] = useState(proveedorInicial || "");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [tel, setTel] = useState("");
  const [generando, setGenerando] = useState(false);
  const [enlace, setEnlace] = useState("");
  useEffect(() => setEnlace(""), [prov, desde, hasta, tel]);

  useEffect(() => {
    (async () => {
      const [c, p, t] = await Promise.all([
        supabase.from(K.vista).select("*").range(0, 9999),
        K.filtroPagos(supabase.from(K.pagosTabla).select("*")).range(0, 9999),
        supabase.from(K.terceros).select("*").range(0, 9999),
      ]);
      if (c.error || p.error) return setError((c.error || p.error).message);
      setDatos({ compras: c.data || [], pagos: p.data || [], terceros: t.data || [] });
    })();
  }, []);

  const nombre = (c) => String(c[K.nom] || K.sin).trim();
  const nombres = datos ? [...new Set(datos.compras.map(nombre))].sort() : [];
  const elegido = nombres.find((n) => n.toLowerCase() === prov.trim().toLowerCase());

  useEffect(() => {
    const t = datos?.terceros.find((x) => String(x.empresa || "").trim() === elegido);
    setTel(t?.telefono || t?.celular || t?.whatsapp || "");
  }, [elegido, datos]);

  // movimientos en orden de fecha; las compras van antes que los pagos del mismo día
  const compras = elegido ? datos.compras.filter((c) => nombre(c) === elegido) : [];
  const porId = Object.fromEntries(compras.map((c) => [c[K.id], c]));
  const movs = [
    ...compras.map((c) => ({ f: K.fecha(c), o: 0, doc: c.folio, det: K.factura(c) ? "Factura " + K.factura(c) : K.docDet, cargo: Number(c.total) || 0, pago: 0 })),
    ...(datos?.pagos || []).filter((p) => porId[p[K.link]]).map((p) => ({ f: String(p.fecha || "").slice(0, 10), o: 1, doc: porId[p[K.link]].folio, det: K.pagoDet + " " + (p.metodo_pago || ""), cargo: 0, pago: Number(p.monto) || 0 })),
  ].sort((a, b) => a.f.localeCompare(b.f) || a.o - b.o);

  let saldo = 0, anterior = 0;
  const filas = [];
  movs.forEach((m) => {
    if (hasta && m.f > hasta) return;
    saldo += m.cargo - m.pago;
    if (desde && m.f < desde) anterior = saldo;
    else filas.push({ ...m, saldo });
  });
  const totC = filas.reduce((s, m) => s + m.cargo, 0);
  const totP = filas.reduce((s, m) => s + m.pago, 0);
  const periodo = `${desde ? "Desde " + dmy(desde) : "Desde el inicio"} ${hasta ? "hasta " + dmy(hasta) : "hasta hoy"}`;
  const saldoVista = compras.reduce((s, c) => s + (Number(c.saldo) || 0), 0);
  const descuadre = !hasta && elegido && Math.abs(saldo - saldoVista) >= 1;

  const tabla = [
    ...(desde ? [["", "", "Saldo anterior", "", "", cop(anterior)]] : []),
    ...filas.map((m) => [dmy(m.f), m.doc, m.det, m.cargo ? cop(m.cargo) : "", m.pago ? cop(m.pago) : "", cop(m.saldo)]),
    ["", "", "TOTAL", cop(totC), cop(totP), cop(saldo)],
  ];

  function imprimir() {
    const w = window.open("", "_blank");
    if (!w) return setError("El navegador bloqueó la ventana. Permite las ventanas emergentes e intenta de nuevo.");
    const tr = (f, t) => "<tr>" + f.map((v, i) => `<${t}${i > 2 ? ' class="n"' : ""}>${esc(v)}</${t}>`).join("") + "</tr>";
    w.document.write(`<title>Estado de cuenta ${esc(elegido)}</title><style>body{font-family:Arial;font-size:12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px;text-align:left}th{background:#D9C46A}.n{text-align:right}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style>
<h2>Ahumados M&amp;Y · Estado de cuenta</h2><p><b>${esc(elegido)}</b><br>${periodo}</p><table><thead>${tr(COLS, "th")}</thead><tbody>${tabla.map((f) => tr(f, "td")).join("")}</tbody></table><h3>${K.saldoTxt}: ${cop(saldo)}</h3>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  // PDF A4: cada página se dibuja aparte para no partir filas
  async function crearPDF() {
    const pdf = new jsPDF("p", "mm", "a4");
    const fila = (f, t, extra = "") => `<tr style="${extra}">` + f.map((v, i) => `<${t} style="border:1px solid #999;padding:5px;text-align:${i > 2 ? "right" : "left"}">${esc(v)}</${t}>`).join("") + "</tr>";
    const porPagina = 30;
    const paginas = Math.max(1, Math.ceil(tabla.length / porPagina));
    for (let i = 0; i < paginas; i++) {
      const hoja = document.createElement("div");
      hoja.style.cssText = "position:fixed;left:-10000px;top:0;width:780px;padding:24px;background:#fff;color:#000;font:12px Arial";
      hoja.innerHTML = `<h2 style="margin:0 0 6px">Ahumados M&amp;Y · Estado de cuenta</h2><p><b>${esc(elegido)}</b><br>${periodo}</p>
<table style="width:100%;border-collapse:collapse">${fila(COLS, "th", "background:#D9C46A")}${tabla.slice(i * porPagina, (i + 1) * porPagina).map((f) => fila(f, "td")).join("")}</table>
${i === paginas - 1 ? `<h3>${K.saldoTxt}: ${cop(saldo)}</h3>` : ""}<p style="text-align:right;color:#666">Página ${i + 1} de ${paginas}</p>`;
      document.body.appendChild(hoja);
      try {
        const lienzo = await html2canvas(hoja, { scale: 2, backgroundColor: "#ffffff" });
        const escala = Math.min(190 / lienzo.width, 277 / lienzo.height);
        if (i) pdf.addPage();
        pdf.addImage(lienzo.toDataURL("image/jpeg", 0.92), "JPEG", 10, 10, lienzo.width * escala, lienzo.height * escala);
      } finally {
        hoja.remove();
      }
    }
    return pdf;
  }

  const nombrePDF = () => `estado-cuenta-${String(elegido).replace(/[^\p{L}\p{N}]+/gu, "-")}.pdf`;

  async function enviarOdescargar(enviar) {
    setError("");
    setEnlace("");
    setGenerando(true);
    try {
      const pdf = await crearPDF();
      if (!enviar) pdf.save(nombrePDF());
      else {
        const texto = `Estado de cuenta ${elegido}. ${periodo}. ${K.saldoTxt}: ${cop(saldo)}`;
        const archivo = new File([pdf.output("blob")], nombrePDF(), { type: "application/pdf" });
        let compartido = false;
        if (navigator.canShare?.({ files: [archivo] })) {
          try {
            await navigator.share({ files: [archivo], text: texto });
            compartido = true;
          } catch (e) {
            if (e.name === "AbortError") compartido = true;
          }
        }
        if (!compartido) {
          pdf.save(nombrePDF());
          let n = String(tel).replace(/\D/g, "");
          if (n.length === 10) n = "57" + n;
          setEnlace(`https://wa.me/${n}?text=${encodeURIComponent(texto)}`);
        }
      }
    } catch (e) {
      setError("No se pudo generar el PDF: " + e.message);
    }
    setGenerando(false);
  }

  function excel() {
    descargarXLSX(`estado-cuenta-${elegido}`, [{ nombre: "Estado de cuenta", titulo: `Estado de cuenta · ${elegido}`, subtitulo: periodo, cols: COLS,
      filas: [...(desde ? [["", "", "Saldo anterior", null, null, anterior]] : []), ...filas.map((m) => [dmy(m.f), m.doc, m.det, m.cargo || null, m.pago || null, m.saldo]), ["Total", "", "", totC, totP, saldo]] }]);
  }

  return (
    <div className="no-print" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 3000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div style={{ background: "#fff", borderRadius: 10, width: "min(900px,100%)", maxHeight: "92vh", display: "flex", flexDirection: "column", gap: 10, padding: 16, color: "#222" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <b style={{ fontSize: 17 }}>Estado de cuenta</b>
          <button style={boton} onClick={onClose}>Cerrar</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
          <input style={{ ...campo, flex: "1 1 200px" }} list="ec-prov" placeholder={`Escribe el ${K.tercero}…`} value={prov} onChange={(e) => setProv(e.target.value)} />
          <datalist id="ec-prov">{nombres.map((n) => <option key={n} value={n} />)}</datalist>
          Desde <input type="date" style={campo} value={desde} onChange={(e) => setDesde(e.target.value)} />
          Hasta <input type="date" style={campo} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        {error && <div style={{ color: "#B22222", fontSize: 13 }}>{error}</div>}
        {!datos && !error && <div>Cargando…</div>}
        {datos && !elegido && <div style={{ fontSize: 13 }}>Elige un {K.tercero} de la lista para ver sus movimientos.</div>}
        {elegido && (
          <>
            <div style={{ overflow: "auto", flex: 1 }}>
              <table style={{ width: "100%", minWidth: 620, borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead><tr>{COLS.map((c, i) => <th key={c} style={{ position: "sticky", top: 0, background: "#D9C46A", border: "1px solid #bbb", padding: 6, textAlign: i > 2 ? "right" : "left" }}>{c}</th>)}</tr></thead>
                <tbody>{tabla.map((f, i) => (
                  <tr key={i} style={{ fontWeight: i === tabla.length - 1 ? 800 : 400 }}>
                    {f.map((v, j) => <td key={j} style={{ border: "1px solid #ddd", padding: "5px 6px", textAlign: j > 2 ? "right" : "left", whiteSpace: "nowrap" }}>{v}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {enlace && <div style={{ fontSize: 13 }}>El PDF se descargó. <a href={enlace} target="_blank" rel="noreferrer">Abre WhatsApp</a> y adjúntalo en el chat.</div>}
            {descuadre && <div style={{ color: "#B22222", fontSize: 12 }}>Revisa: {K.cuenta} muestra {cop(saldoVista)} y este extracto {cop(saldo)}.</div>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <input style={{ ...campo, width: 150 }} placeholder="Celular WhatsApp" value={tel} onChange={(e) => setTel(e.target.value)} />
              <button style={{ ...boton, background: "#128C4A", color: "#fff" }} disabled={generando} onClick={() => enviarOdescargar(true)}>{generando ? "Generando…" : "Enviar PDF por WhatsApp"}</button>
              <button style={boton} disabled={generando} onClick={() => enviarOdescargar(false)}>Descargar PDF</button>
              <button style={boton} onClick={imprimir}>Imprimir</button>
              <button style={boton} onClick={excel}>Descargar Excel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}