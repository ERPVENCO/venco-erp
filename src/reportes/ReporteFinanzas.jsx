import { useEffect, useMemo, useState } from 'react'
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, Area, AreaChart, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, Legend, CartesianGrid, LabelList, ReferenceLine, RadialBarChart, RadialBar, PolarAngleAxis,
} from 'recharts'
import { supabase } from '../supabase'

/* =====================================================================
   REPORTE DE FINANZAS (parte 1)
   Cada sección es una función más abajo. Para agregar una sección:
   1) escribe su componente (como FlujoCaja), 2) súmala al router del final
   y a VISTAS_FINANZAS, 3) agrégala a la lista `secciones` de Finanzas en ReportesHome.
   Las partes 2 y 3 (ReporteFinanzas2.jsx y ReporteFinanzas3.jsx) importan de aquí:
   por eso lo de nivel superior lleva `export`.
   ===================================================================== */

/* ---------- constantes y colores ---------- */
// Paleta y constantes compartidas por todos los reportes nuevos.
// (Copiadas de Reportes.jsx para no tocarlo; más adelante Reportes.jsx puede importarlas de aquí.)
export const C = {
  crema: '#FFF6DC', dorado: '#D9C46A', tarjeta: '#FFFBCC', texto: '#1E1A12',
  verde: '#00B050', rojo: '#E5252A', azul: '#2E75B6', marca: '#B22222', naranja: '#ED7D31',
  saldo: '#A9D18E', cobrar: '#F4B183', pagar: '#9DC3E6',
}
export const PIE = ['#2E75B6', '#ED7D31', '#A5A5A5', '#70AD47', '#FFC000', '#5B9BD5', '#7F6000', '#C55A9B']
export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const sombraSuave = '0 2px 10px rgba(90,70,0,.10)'

/* ---------- formato ---------- */
export const $ = (v) => (v < 0 ? '-$ ' : '$ ') + Math.round(Math.abs(v || 0)).toLocaleString('es-CO')
export const compacto = (v) => {
  const a = Math.abs(v || 0), s = v < 0 ? '-' : ''
  if (a >= 1e6) return s + (a / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' M'
  if (a >= 1e3) return s + Math.round(a / 1e3).toLocaleString('es-CO') + ' k'
  return s + Math.round(a)
}
export const sum = (rows, k = 'monto') => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)
// variación porcentual de a frente a p (null si no hay base de comparación)
export const variacion = (a, p) => (p > 0 ? ((a - p) / p) * 100 : null)
// opacidad para resaltar el elemento seleccionado en un gráfico
export const atenuar = (sel, v) => (sel === null || sel === v ? 1 : 0.3)

/* ---------- piezas visuales (base estilo Power BI) ---------- */
/* ---------- piezas sueltas de gráficos ---------- */
export const rejilla = <CartesianGrid strokeDasharray="2 5" vertical={false} stroke="#e8dfb6" />
export const ejeY = <YAxis tickFormatter={compacto} width={46} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
export const grid = (min = 320) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 14, alignItems: 'start' })
export const altoPanel = () => Math.max(230, Math.floor((window.innerHeight - 330) / 2))
export const caja = { background: C.crema, border: '1px solid #E3D79A', borderRadius: 16, boxShadow: sombraSuave, padding: 14 }

// Degradados para barras y áreas: se ponen como primer hijo del gráfico ({degradados})
// y se usan con fill="url(#gVerde)", "url(#gRojo)", "url(#gAzul)", "url(#gNaranja)", "url(#gAreaAzul)"
export const degradados = (
  <defs>
    {[['gVerde', C.verde], ['gRojo', C.rojo], ['gAzul', C.azul], ['gNaranja', C.naranja]].map(([id, c]) => (
      <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={c} stopOpacity={0.95} />
        <stop offset="100%" stopColor={c} stopOpacity={0.55} />
      </linearGradient>
    ))}
    <linearGradient id="gAreaAzul" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={C.azul} stopOpacity={0.45} />
      <stop offset="100%" stopColor={C.azul} stopOpacity={0.02} />
    </linearGradient>
  </defs>
)

const COLOR_SERIE = { Ingresos: C.verde, Egresos: C.rojo, Neto: C.azul, Acum: C.azul, AcumP: C.naranja, NetoP: C.naranja, Inicial: C.naranja, Final: C.azul, Saldo: C.azul, Facturado: C.azul, Recibido: C.verde, RecibidoP: C.naranja }
const sinUrl = (c) => (c && !String(c).startsWith('url') ? c : null)
const colorDe = (p) => COLOR_SERIE[p.dataKey] || sinUrl(p.color) || sinUrl(p.payload?.fill) || C.azul

// Tooltip blanco con sombra, como en Power BI
export function TooltipPBI({ active, payload, label, formato = $ }) {
  if (!active || !payload || !payload.length) return null
  return (
    <div style={{ background: '#fff', border: '1px solid #eadfa9', borderRadius: 10, boxShadow: '0 6px 18px rgba(60,45,0,.18)', padding: '8px 12px', fontSize: 12.5, minWidth: 140 }}>
      {label != null && <div style={{ fontWeight: 900, marginBottom: 4 }}>{label}</div>}
      {payload[0]?.payload?.rango && <div style={{ fontSize: 11, color: '#6b6652', marginBottom: 4 }}>{payload[0].payload.rango}</div>}
      {payload.filter((p) => p.value != null).map((p, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
          <span><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: colorDe(p), marginRight: 6 }} />{p.name}</span>
          <b>{formato(p.value)}</b>
        </div>
      ))}
    </div>
  )
}
export const tip = <Tooltip content={<TooltipPBI />} cursor={{ fill: 'rgba(217,196,106,.2)' }} />

/* ---------- tarjetas ---------- */
// serie = [{ v: 10 }, { v: 12 }, ...] dibuja un minigráfico debajo del valor
// ayuda = texto que se abre al tocar el "?" de la tarjeta
export function Kpi({ label, value, color = C.azul, sub, subColor, serie, ayuda }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: C.crema, border: '1px solid #E3D79A', borderRadius: 14, boxShadow: sombraSuave, padding: '10px 12px 8px 16px', flex: '1 1 150px', minWidth: 0 }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, background: color }} />
      {ayuda && (
        <button onClick={() => setAbierto(!abierto)} title="¿Qué significa?" style={{ position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: '50%', border: '1px solid #cdbf7a', background: abierto ? C.marca : '#fff', color: abierto ? '#fff' : C.marca, fontWeight: 900, fontSize: 12, cursor: 'pointer', padding: 0 }}>?</button>
      )}
      <div style={{ fontSize: 12, fontWeight: 700, color: '#6b6652', paddingRight: ayuda ? 26 : 0 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.15 }}>{value}</div>
      {sub && (
        <span style={{ display: 'inline-block', marginTop: 4, padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, color: subColor || '#6b6652', background: subColor ? subColor + '1f' : 'rgba(0,0,0,.06)' }}>{sub}</span>
      )}
      {ayuda && abierto && (
        <div style={{ marginTop: 8, padding: '8px 10px', background: '#fff', border: '1px solid #EFE4B0', borderRadius: 8, fontSize: 12, lineHeight: 1.45, fontWeight: 500 }}>{ayuda}</div>
      )}
      {serie && (
        <div style={{ height: 26, marginTop: 4 }}>
          <ResponsiveContainer>
            <AreaChart data={serie} margin={{ top: 2, bottom: 2, left: 0, right: 0 }}>
              <Area dataKey="v" type="monotone" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.15} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

// Tarjeta con un gráfico de recharts adentro (alto fijo para que la rejilla no baile)
export function Panel({ titulo, nota, children, alto }) {
  return (
    <div className="pbi-panel" style={{ ...caja, minWidth: 0 }}>
      {titulo && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontWeight: 900, fontSize: 14.5 }}>{titulo}</div>
          {nota && <div style={{ fontSize: 11.5, color: '#6b6652' }}>{nota}</div>}
        </div>
      )}
      <div className="pbi-chart" style={{ height: alto || altoPanel() }}><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </div>
  )
}

// Tarjeta para tablas u otro contenido (con scroll en pantalla; al imprimir se muestra completa)
export function Detalle({ titulo, children, alto, ancho }) {
  return (
    <div className={alto ? 'detalle-largo' : undefined} style={{ ...caja, minWidth: 0, gridColumn: ancho ? '1 / -1' : 'auto' }}>
      <div style={{ fontWeight: 900, fontSize: 14.5, marginBottom: 8 }}>{titulo}</div>
      <div className="detalle-scroll" style={{ maxHeight: alto || undefined, overflow: 'auto' }}>{children}</div>
    </div>
  )
}

export function Tabla({ cols, filas, izq = [] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
      <thead>
        <tr>{cols.map((c, i) => <th key={c} style={{ position: 'sticky', top: 0, background: C.dorado, padding: '7px 10px', textAlign: i && !izq.includes(i) ? 'right' : 'left', fontWeight: 800 }}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {filas.map((f, i) => (
          <tr key={i} style={{ background: i % 2 ? '#FBEFC8' : 'transparent', fontWeight: i === filas.length - 1 && f[0] === 'Total' ? 800 : 400 }}>
            {f.map((v, j) => <td key={j} style={{ padding: '6px 10px', textAlign: j && !izq.includes(j) ? 'right' : 'left', color: typeof v === 'string' && v.startsWith('-') ? C.rojo : typeof v === 'string' && v.startsWith('+') ? '#0a7a3d' : 'inherit' }}>{v}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// Selector tipo "píldora": opciones = [['dia','Día'], ['mes','Mes']]
export function Segmentado({ opciones, valor, onChange }) {
  return (
    <div style={{ display: 'inline-flex', background: '#F1EAD0', borderRadius: 10, padding: 3, gap: 2 }}>
      {opciones.map(([k, n]) => {
        const on = valor === k
        return (
          <button key={k} onClick={() => onChange(k)} style={{ border: 'none', cursor: 'pointer', borderRadius: 8, padding: '5px 12px', fontWeight: 800, fontSize: 12.5, background: on ? '#fff' : 'transparent', color: on ? C.marca : C.texto, boxShadow: on ? '0 1px 4px rgba(90,70,0,.25)' : 'none' }}>{n}</button>
        )
      })}
    </div>
  )
}

// Ventana lateral con el detalle de lo que se tocó en una gráfica.
// kpis = [['Total', '$ 1.000'], ...] · desglose = { titulo, items: [{ name, value }] }
// filtrar = { texto, fn } (botón para filtrar todo el reporte) · exportar = { archivo, hojas }
// Uso: const [dr, setDr] = useState(null) · onClick de la gráfica: setDr({ titulo, kpis, desglose, cols, filas })
//      al final del componente: {dr && <VentanaDetalle {...dr} onClose={() => setDr(null)} />}
export function VentanaDetalle({ titulo, subtitulo, kpis = [], desglose, cols, filas, izq = [], filtrar, exportar, onClose }) {
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [onClose])
  const maxD = desglose ? Math.max(1, ...desglose.items.map((x) => x.value)) : 1
  return (
    <div className="no-print" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(30,26,18,.45)', zIndex: 3000, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 'min(660px, 100%)', height: '100%', background: C.crema, boxShadow: '-10px 0 30px rgba(0,0,0,.3)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: C.dorado, padding: '14px 16px', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 18 }}>{titulo}</div>
            {subtitulo && <div style={{ fontSize: 12, fontWeight: 700 }}>{subtitulo}</div>}
          </div>
          <button onClick={onClose} style={{ ...botonAccion, padding: '4px 10px' }}>✕</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
            {kpis.map(([t, v]) => (
              <div key={t} style={{ background: '#FFFDF3', border: '1px solid #E3D79A', borderRadius: 10, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#6b6652' }}>{t}</div>
                <div style={{ fontSize: 17, fontWeight: 900 }}>{v}</div>
              </div>
            ))}
          </div>
          {desglose && desglose.items.length > 1 && (
            <div>
              <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 6 }}>{desglose.titulo}</div>
              {desglose.items.map((x, i) => (
                <div key={x.name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', fontSize: 12.5 }}>
                  <div style={{ width: 130, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</div>
                  <div style={{ flex: 1, height: 8, borderRadius: 4, background: '#eadfa9' }}><div style={{ width: (x.value / maxD) * 100 + '%', height: '100%', borderRadius: 4, background: PIE[i % PIE.length] }} /></div>
                  <b style={{ minWidth: 64, textAlign: 'right' }}>{compacto(x.value)}</b>
                </div>
              ))}
            </div>
          )}
          {filtrar && <button onClick={() => { filtrar.fn(); onClose() }} style={{ ...botonAccion, background: C.marca, color: '#fff', border: 'none' }}>{filtrar.texto}</button>}
          <Tabla cols={cols} filas={filas} izq={izq} />
        </div>
        {exportar && (
          <div style={{ padding: 10, borderTop: '1px solid #E3D79A', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => descargarXLSX(exportar.archivo, exportar.hojas)} style={botonAccion}>⬇ Excel (.xlsx)</button>
            <button onClick={onClose} style={botonAccion}>Cerrar</button>
          </div>
        )}
      </div>
    </div>
  )
}

// ----- Excel (.xlsx) con formato: título, encabezado en negrita y color, bordes y formato de moneda -----
// El archivo se arma a mano (un .xlsx es un zip de XML), así no hay que instalar ninguna librería.
const CRC_TABLA = (() => {
  const tb = []
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0 }
  return tb
})()
const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_TABLA[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 }

// zip sin compresión: archivos = [{ nombre, texto }]
function zipSimple(archivos) {
  const enc = new TextEncoder()
  const ahora = new Date()
  const hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1)
  const dia = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate()
  const trozos = [], central = []
  let pos = 0
  archivos.forEach((a) => {
    const nombre = enc.encode(a.nombre), datos = enc.encode(a.texto), crc = crc32(datos)
    const loc = new DataView(new ArrayBuffer(30))
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, 0, true)
    loc.setUint16(10, hora, true); loc.setUint16(12, dia, true); loc.setUint32(14, crc, true)
    loc.setUint32(18, datos.length, true); loc.setUint32(22, datos.length, true); loc.setUint16(26, nombre.length, true); loc.setUint16(28, 0, true)
    trozos.push(new Uint8Array(loc.buffer), nombre, datos)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true)
    cen.setUint16(12, hora, true); cen.setUint16(14, dia, true); cen.setUint32(16, crc, true)
    cen.setUint32(20, datos.length, true); cen.setUint32(24, datos.length, true); cen.setUint16(28, nombre.length, true)
    cen.setUint16(30, 0, true); cen.setUint16(32, 0, true); cen.setUint16(34, 0, true); cen.setUint16(36, 0, true); cen.setUint32(38, 0, true); cen.setUint32(42, pos, true)
    central.push(new Uint8Array(cen.buffer), nombre)
    pos += 30 + nombre.length + datos.length
  })
  const tamCentral = central.reduce((s, p) => s + p.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(4, 0, true); fin.setUint16(6, 0, true)
  fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true); fin.setUint16(20, 0, true)
  const todo = [...trozos, ...central, new Uint8Array(fin.buffer)]
  const salida = new Uint8Array(todo.reduce((s, p) => s + p.length, 0))
  let o = 0
  todo.forEach((p) => { salida.set(p, o); o += p.length })
  return salida
}

const xmlEsc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const colLetra = (i) => { let s = '', n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) } return s }

const ESTILOS_XLSX = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot; #,##0;[Red]-&quot;$&quot; #,##0"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9C46A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBEFC8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF8C8C8C"/></left><right style="thin"><color rgb="FF8C8C8C"/></right><top style="thin"><color rgb="FF8C8C8C"/></top><bottom style="thin"><color rgb="FF8C8C8C"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

// hoja = { nombre, titulo, subtitulo, cols: [...], filas: [[...]], tipos?: ['texto','moneda','numero'] }
// En las filas, un número se muestra como moneda ($), un texto como texto, y null/'' queda vacío. Una fila que empieza con "Total" sale resaltada.
function hojaXml(h) {
  const nCol = h.cols.length
  const texto = (ref, s, v) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`
  const ancho = h.cols.map((c, j) => Math.min(48, Math.max(10, String(c).length + 4, ...h.filas.map((f) => (typeof f[j] === 'number' ? Math.round(f[j]).toLocaleString('es-CO').length + 5 : String(f[j] ?? '').length + 2)))))
  const filas = []
  filas.push(`<row r="1" ht="24" customHeight="1">${texto('A1', 1, h.titulo)}</row>`)
  filas.push(`<row r="2">${texto('A2', 2, h.subtitulo || '')}</row>`)
  filas.push(`<row r="4" ht="30" customHeight="1">${h.cols.map((c, j) => texto(colLetra(j) + '4', 3, c)).join('')}</row>`)
  h.filas.forEach((f, i) => {
    const r = 5 + i
    const total = String(f[0]).startsWith('Total')
    const celdas = h.cols.map((_, j) => {
      const ref = colLetra(j) + r, v = f[j]
      const tipo = h.tipos && h.tipos[j] ? h.tipos[j] : typeof v === 'number' ? 'moneda' : 'texto'
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${total ? 8 : tipo === 'numero' ? 6 : 5}"><v>${v}</v></c>`
      if (v == null || v === '') return `<c r="${ref}" s="${total ? 7 : 4}"/>`
      return texto(ref, total ? 7 : 4, v)
    }).join('')
    filas.push(`<row r="${r}">${celdas}</row>`)
  })
  const ultima = colLetra(nCol - 1)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${ancho.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filas.join('')}</sheetData>${nCol > 1 ? `<mergeCells count="2"><mergeCell ref="A1:${ultima}1"/><mergeCell ref="A2:${ultima}2"/></mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`
}

function construirXLSX(hojas) {
  const usados = new Set()
  const nombres = hojas.map((h, i) => {
    let n = String(h.nombre || 'Hoja ' + (i + 1)).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Hoja ' + (i + 1)
    while (usados.has(n.toLowerCase())) n = n.slice(0, 28) + ' ' + (i + 1)
    usados.add(n.toLowerCase())
    return n
  })
  const N = hojas.length
  const archivos = [
    { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nombre: 'xl/workbook.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { nombre: 'xl/_rels/workbook.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${N + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { nombre: 'xl/styles.xml', texto: ESTILOS_XLSX },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, texto: hojaXml(h) })),
  ]
  return zipSimple(archivos)
}

export function descargarXLSX(archivo, hojas) {
  const bytes = construirXLSX(hojas)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = archivo + '.xlsx'
  a.click()
  URL.revokeObjectURL(url)
}

export const botonAccion = { background: '#fff', border: '1px solid #E3D79A', borderRadius: 10, padding: '6px 12px', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', boxShadow: sombraSuave }

// Reglas de impresión / PDF: sin barras ni botones, tablas completas y colores de fondo
const REGLAS_IMP = [
  ['.no-print, button', 'display: none !important'],
  ['.solo-print', 'display: block !important'],
  ['.pbi-root, .pbi-main, .pbi-grid', 'display: block !important'],
  ['.pbi-kpis', 'display: flex !important; flex-wrap: wrap; margin-bottom: 10px'],
  ['.pbi-grid > *', 'break-inside: avoid; margin-bottom: 12px'],
  ['.pbi-grid > .detalle-largo', 'break-inside: auto'],
  ['.detalle-scroll', 'max-height: none !important; overflow: visible !important'],
  ['.pbi-chart', 'overflow: hidden !important'],
  ['.pbi-grid > *, .cartera-fila > *', 'min-width: 0'],
  ['.cartera-fila > *', 'break-inside: avoid'],
  ['table', 'width: 100%'],
  ['thead', 'display: table-header-group'],
  ['tr', 'break-inside: avoid'],
]
const reglasImp = (prefijo) => REGLAS_IMP.map(([sel, decl]) => sel.split(',').map((s) => prefijo + s.trim()).join(', ') + ` { ${decl} }`).join('\n')
// Las mismas reglas valen al imprimir (@media print) y en pantalla mientras body tiene la clase "imprimiendo".
// Esa clase fija el ancho de la página (hoja carta/A4 horizontal), así los gráficos se miden con el ancho real de impresión.
export const CSS_IMPRESION = `@media print {
  @page { size: landscape; margin: 10mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${reglasImp('  ')}
}
body.imprimiendo #root { width: 980px !important; max-width: 980px !important; margin: 0 auto !important; padding: 0 !important; }
body.imprimiendo * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${reglasImp('body.imprimiendo ')}`

// Imprimir / guardar como PDF: pone el diseño de impresión, espera a que los gráficos se redibujen (y terminen su animación) y abre la impresión.
export function imprimirPagina() {
  const aviso = document.createElement('div')
  aviso.textContent = 'Preparando la impresión…'
  aviso.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);background:#B22222;color:#fff;padding:8px 18px;border-radius:10px;font-weight:800;z-index:99999;box-shadow:0 4px 14px rgba(0,0,0,.3)'
  document.body.appendChild(aviso)
  document.body.classList.add('imprimiendo')
  const limpiar = () => { document.body.classList.remove('imprimiendo'); aviso.remove(); window.removeEventListener('afterprint', limpiar) }
  window.addEventListener('afterprint', limpiar)
  setTimeout(() => { aviso.remove(); window.print() }, 1800)
  setTimeout(limpiar, 5 * 60 * 1000)
}

// Cartera por cobrar y por pagar (totales) para las casillas del lateral.
let CACHE_CAR = null
let EN_CURSO_CAR = null
function cargarCartera() {
  if (CACHE_CAR && Date.now() - CACHE_CAR.t < 2 * 60 * 1000) return Promise.resolve(CACHE_CAR.d)
  if (!EN_CURSO_CAR) {
    EN_CURSO_CAR = (async () => {
      const q = (t) => supabase.from(t).select('saldo').range(0, 9999)
      const [a, b] = await Promise.all([q('vista_cuentas_por_cobrar'), q('vista_cuentas_por_pagar')])
      const d = { cobrar: a.error ? null : (a.data || []).reduce((s, r) => s + (Number(r.saldo) || 0), 0), pagar: b.error ? null : (b.data || []).reduce((s, r) => s + (Number(r.saldo) || 0), 0) }
      if (!a.error && !b.error) CACHE_CAR = { t: Date.now(), d }
      return d
    })().finally(() => { EN_CURSO_CAR = null })
  }
  return EN_CURSO_CAR
}
export function useCartera() {
  const [d, setD] = useState(() => (CACHE_CAR ? CACHE_CAR.d : { cobrar: null, pagar: null }))
  useEffect(() => {
    let vivo = true
    cargarCartera().then((x) => { if (vivo) setD(x) })
    return () => { vivo = false }
  }, [])
  return d
}

// ---------- base de todos los reportes (estilo Power BI) ----------
//   Barra lateral con Año + Mes + los filtros de cada reporte (y abajo, las casillas de resumen),
//   barra de controles (período, comparar, exportar, imprimir), fila de KPIs y rejilla de gráficos.
//
//   titulo    = nombre del reporte (sale en la impresión y en el Excel)
//   filtros   = [{ titulo, opciones: ['A','B'], valor: 'A' | null, onChange: (nuevo | null) => {} }]
//   lateral   = (fila) => <ResumenLateral .../>   casillas bajo los filtros (fila=true cuando se imprime)
//   controles = <Segmentado .../> sueltos (arriba a la izquierda)
//   exportar  = { archivo: 'nombre-del-archivo', hojas: [{ nombre, cols, filas, tipos? }] }
//   kpis      = <Kpi .../> sueltos
//   children  = <Panel/> y <Detalle/> (la rejilla se arma sola)
export function DashboardBase({ titulo = 'Reporte', anio, setAnio, mes, setMes, filtros = [], lateral, controles, exportar, kpis, nota, children }) {
  const hayFiltro = mes !== null || filtros.some((f) => f.valor != null)
  const activos = [mes !== null ? MESES[mes] : null, ...filtros.map((f) => f.valor)].filter(Boolean)
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const extras = filtros.filter((f) => f.valor != null).map((f) => `${f.titulo}: ${f.valor}`)
  const subtitulo = `Ahumados M&Y · ${periodoTxt}${extras.length ? ' · ' + extras.join(' · ') : ''} · Generado el ${new Date().toLocaleDateString('es-CO')}`
  const tit = { fontWeight: 900, fontSize: 13, marginBottom: 6 }
  const seg = (on) => ({ padding: '5px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, background: on ? C.dorado : '#f4f1e6', outline: on ? `2px solid ${C.marca}` : 'none' })
  return (
    <div className="pbi-root" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <style>{CSS_IMPRESION}</style>
      <aside className="no-print" style={{ width: 200, ...caja, padding: 12, display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0, position: 'sticky', top: 8, maxHeight: 'calc(100vh - 24px)' }}>
        <div style={{ display: 'grid', gap: 14, overflowY: 'auto', flex: '1 1 auto', minHeight: 140, paddingRight: 2, alignContent: 'start' }}>
          <div>
            <div style={tit}>Año</div>
            <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} style={{ width: '100%', padding: 6, borderRadius: 6, fontWeight: 700 }}>
              {[0, 1, 2].map((i) => { const y = new Date().getFullYear() - i; return <option key={y}>{y}</option> })}
            </select>
          </div>
          <div>
            <div style={tit}>Mes</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
              {MESES.map((m, i) => <div key={m} onClick={() => setMes(mes === i ? null : i)} style={{ ...seg(mes === i), textAlign: 'center' }}>{m}</div>)}
            </div>
          </div>
          {filtros.map((f) => (
            <div key={f.titulo}>
              <div style={tit}>{f.titulo}</div>
              <div style={{ display: 'grid', gap: 4 }}>
                {f.opciones.map((o) => <div key={o} onClick={() => f.onChange(f.valor === o ? null : o)} style={seg(f.valor === o)}>{o}</div>)}
              </div>
            </div>
          ))}
          {hayFiltro && (
            <button onClick={() => { setMes(null); filtros.forEach((f) => f.onChange(null)) }} style={{ background: C.marca, color: '#fff', border: 'none', borderRadius: 8, padding: 8, fontWeight: 800, cursor: 'pointer' }}>Borrar filtros</button>
          )}
        </div>
        {lateral && <div style={{ flexShrink: 0, borderTop: '1px solid #E3D79A', paddingTop: 8 }}>{lateral(false)}</div>}
      </aside>

      <div className="pbi-main" style={{ flex: 1, minWidth: 0, display: 'grid', gap: 12 }}>
        <div className="solo-print" style={{ display: 'none' }}>
          <div style={{ fontSize: 20, fontWeight: 900 }}>Ahumados M&Y · {titulo}</div>
          <div style={{ fontSize: 12, marginBottom: 8 }}>{subtitulo}</div>
          {lateral && lateral(true)}
        </div>
        <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>{controles}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {exportar && (
              <button onClick={() => descargarXLSX(exportar.archivo, exportar.hojas.map((h) => ({ ...h, titulo: h.titulo || `${titulo} · ${h.nombre}`, subtitulo })))} style={botonAccion}>⬇ Excel (.xlsx)</button>
            )}
            <button onClick={imprimirPagina} style={botonAccion}>🖨 Imprimir / PDF</button>
          </div>
        </div>
        <div className="pbi-kpis" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{kpis}</div>
        {hayFiltro && <div style={{ fontSize: 12, fontWeight: 700 }}>Filtrando por: {activos.join(' · ')} (toca de nuevo para quitar)</div>}
        {nota}
        <div className="pbi-grid" style={grid(420)}>{children}</div>
      </div>
    </div>
  )
}

/* ---------- datos de Finanzas ---------- */
// Carga solo lo que Finanzas necesita y lo guarda 2 minutos para no repetir
// la consulta al cambiar de un reporte a otro.
let CACHE = null
const VIGENCIA = 2 * 60 * 1000
const vigente = () => CACHE && Date.now() - CACHE.t < VIGENCIA

export const soloDia = (f) => String(f || '').slice(0, 10)
export const claveCuenta = (c) => { const x = String(c || '').trim().toLowerCase(); return x || 'sin cuenta' }
export const nombreCuenta = (k) => (k === 'efectivo' ? 'Efectivo' : k === 'sin cuenta' ? 'Sin cuenta asignada' : k === '3' ? 'Nequi' : /^\d+$/.test(k) ? 'Cuenta ' + k : k)
// Tipo de cuenta: Efectivo, Cuenta bancaria (Cuenta 1, Cuenta 2...) o Billetera digital (Nequi = cuenta 3).
export const tipoDeCuenta = (k) => (k === 'efectivo' ? 'Efectivo' : k === '3' ? 'Billetera digital' : k === 'sin cuenta' ? 'Sin cuenta asignada' : 'Cuenta bancaria')
export const COLOR_TIPO = { Efectivo: '#00B050', 'Cuenta bancaria': '#2E75B6', 'Billetera digital': '#ED7D31', 'Sin cuenta asignada': '#A5A5A5' }
export const esEfectivo = (r) => String(r.metodo_pago || '').toLowerCase() === 'efectivo'

// Convierte ingresos, egresos y transferencias en movimientos por cuenta:
//   ent = entra dinero · sal = sale dinero · tent/tsal = transferencia que entra/sale de la cuenta
// Un egreso puede pagarse mezclado (efectivo + hasta 2 transferencias); si no trae desglose, va entero a una cuenta.
function armarMovimientos(ing, egr, transf) {
  const m = []
  ing.forEach((r) => m.push({ f: soloDia(r.fecha), cuenta: esEfectivo(r) ? 'efectivo' : claveCuenta(r.tipo_cuenta), ent: Number(r.monto) || 0, sal: 0, tent: 0, tsal: 0 }))
  egr.forEach((r) => {
    const f = soloDia(r.fecha)
    const ef = Number(r.monto_efectivo) || 0, t1 = Number(r.monto_transferencia_1) || 0, t2 = Number(r.monto_transferencia_2) || 0
    const sale = (cuenta, v) => { if (v > 0) m.push({ f, cuenta, ent: 0, sal: v, tent: 0, tsal: 0 }) }
    if (ef + t1 + t2 > 0) { sale('efectivo', ef); sale(claveCuenta(r.tipo_cuenta_1), t1); sale(claveCuenta(r.tipo_cuenta_2), t2) }
    else sale(esEfectivo(r) ? 'efectivo' : claveCuenta(r.tipo_cuenta), Number(r.monto) || 0)
  })
  transf.forEach((r) => {
    const f = soloDia(r.fecha), v = Number(r.monto) || 0
    m.push({ f, cuenta: claveCuenta(r.cuenta_origen), ent: 0, sal: 0, tent: 0, tsal: v })
    m.push({ f, cuenta: claveCuenta(r.cuenta_destino), ent: 0, sal: 0, tent: v, tsal: 0 })
  })
  return m
}

let EN_CURSO = null
function cargarFinanzas() {
  if (vigente()) return Promise.resolve(CACHE.d)
  if (!EN_CURSO) {
    EN_CURSO = (async () => {
      const q = (t, c) => supabase.from(t).select(c).range(0, 9999)
      const [a, b, s, tr] = await Promise.all([
        q('ingresos', 'fecha,monto,metodo_pago,tipo_cuenta'),
        q('egresos', 'fecha,monto,categoria_nombre,tipo_registro,metodo_pago,tipo_cuenta,monto_efectivo,monto_transferencia_1,tipo_cuenta_1,monto_transferencia_2,tipo_cuenta_2'),
        q('saldos_iniciales', 'cuenta,saldo,fecha'),
        q('transferencias', 'fecha,cuenta_origen,cuenta_destino,monto,nota'),
      ])
      const error = a.error?.message || b.error?.message || null
      const errorSaldos = s.error?.message || tr.error?.message || null
      const ing = a.data || [], egrRaw = b.data || []
      // egresos mezcla compras de materia prima, gastos y abonos a proveedores (tipo_registro).
      // Las compras y los abonos no tienen categoría, así que se nombran por su tipo.
      const nombreCategoria = (x) =>
        x.categoria_nombre || (x.tipo_registro === 'compra' ? 'Compras de materia prima' : x.tipo_registro === 'abono_cxp' ? 'Abonos a proveedores' : 'Sin categoría')
      const datos = {
        ing,
        egr: egrRaw.map((x) => ({ ...x, categoria: nombreCategoria(x), tipo: x.tipo_registro })),
        saldos: errorSaldos ? [] : (s.data || []).map((r) => ({ cuenta: claveCuenta(r.cuenta), saldo: Number(r.saldo) || 0, fecha: soloDia(r.fecha) })),
        movs: armarMovimientos(ing, egrRaw, errorSaldos ? [] : tr.data || []),
        error, errorSaldos,
      }
      if (!error) CACHE = { t: Date.now(), d: datos }
      return datos
    })().finally(() => { EN_CURSO = null })
  }
  return EN_CURSO
}

export function useDatosFinanzas() {
  const [d, setD] = useState(() => (vigente() ? { ...CACHE.d, cargando: false } : { ing: [], egr: [], saldos: [], movs: [], error: null, errorSaldos: null, cargando: true }))
  useEffect(() => {
    if (vigente()) return
    let vivo = true
    cargarFinanzas().then((datos) => { if (vivo) setD({ ...datos, cargando: false }) })
    return () => { vivo = false }
  }, [])
  return d
}

// Casillas de resumen fijas bajo los filtros: saldo de caja (el dinero que hay en todas las cuentas),
// cuentas por cobrar y cuentas por pagar.
// El saldo es al cierre del período elegido (o a hoy si el período aún no termina), calculado con el saldo inicial,
// los ingresos, los egresos y las transferencias. NO es el flujo del período (eso se ve en Flujo de caja).
// extra = casillas adicionales de cada reporte: [['TÍTULO', 'valor', '#color', 'texto pequeño']]
export function ResumenLateral({ anio, mes, fila, extra = [] }) {
  const d = useDatosFinanzas()
  const car = useCartera()
  const listo = !d.cargando && !d.error
  const S = useMemo(() => (listo ? motorSaldos(d) : null), [d, listo])
  const hoy = diaBogota(new Date().toISOString())
  const finPer = mes !== null ? iso(anio, mes + 1, 0) : `${anio}-12-31`
  const corte = finPer < hoy ? finPer : hoy
  const saldo = S && S.hay ? S.total(sigDia(corte)) : null
  const sub = saldo != null
    ? (corte === hoy ? 'Dinero en cajas y cuentas, a hoy' : `Al cierre del ${fechaBonita(corte)}`)
    : S && S.hay ? `Disponible desde ${fechaBonita(S.desde)}` : listo ? 'Sin saldos registrados' : null
  const val = (x) => (x == null ? '…' : $(x))
  const cajas = [
    ...extra,
    ['SALDO DE CAJA', saldo == null && listo ? '—' : val(saldo), C.saldo, sub],
    ['CUENTAS POR COBRAR', val(car.cobrar), C.cobrar],
    ['CUENTAS POR PAGAR', val(car.pagar), C.pagar],
  ]
  return (
    <div style={fila ? { display: 'flex', gap: 10 } : { display: 'grid', gap: 7 }}>
      {cajas.map(([titulo, valor, bg, sub2]) => (
        <div key={titulo} style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ borderTop: '2px solid #222', fontWeight: 900, fontSize: 10, padding: '4px 0 2px', letterSpacing: 0.3 }}>{titulo}</div>
          <div style={{ background: bg, fontSize: fila ? 18 : 15, fontWeight: 900, padding: '5px 4px', boxShadow: sombraSuave, whiteSpace: 'nowrap' }}>{valor}</div>
          {sub2 && <div style={{ fontSize: 10, fontWeight: 700, color: '#6b6652', marginTop: 2 }}>{sub2}</div>}
        </div>
      ))}
    </div>
  )
}

/* ---------- SECCIÓN: Flujo de caja ---------- */
export const GRAN = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['trimestre', 'Trimestre'], ['anio', 'Año']]
export const NOMBRE_GRAN = { dia: 'día', semana: 'semana', mes: 'mes', trimestre: 'trimestre', anio: 'año' }
export const ANT = { dia: 'día anterior', semana: 'semana anterior', mes: 'mes anterior', trimestre: 'trimestre anterior', anio: 'año anterior' }

const AYUDA_NETO = 'Flujo neto = ingresos − egresos del período. Si es positivo hay SUPERÁVIT: entró más dinero del que salió. Si es negativo hay DÉFICIT: salió más dinero del que entró. Cuenta solo dinero real: una venta a crédito que aún no se cobra no es ingreso.'
const AYUDA_PROP = 'Cuánto entra por cada $100 que salen. 100 % = entra lo mismo que sale. Más de 100 % es SUPERÁVIT (120 % significa que por cada $100 que salen, entran $120). Menos de 100 % es DÉFICIT.'
const AYUDA_SALDO = 'Saldo inicial: dinero que había en tus cuentas al empezar el período. Saldo final: dinero al cerrarlo. Se calcula desde la fecha de tu saldo inicial: se suman los ingresos, se restan los egresos y se mueven las transferencias entre cuentas. Si el período empieza antes de esa fecha, el saldo inicial no se puede calcular. El saldo inicial puede ser un ajuste de arranque (incluso negativo) para que los saldos coincidan con lo que realmente hay en tus cuentas.'

// "2026-11-08 ..." -> [2026, 11, 8]
export const partes = (f) => { const s = String(f || '').slice(0, 10); return [Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10))] }
export const semanaDe = (y, m, d) => Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5 / 7)
export const iso = (y, m0, d) => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10) // m0: mes desde 0; d=0 es el último día del mes anterior
export const sigDia = (s) => new Date(Date.parse(s + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10)
export const fechaBonita = (s) => String(s).split('-').reverse().join('/')

// Cuentas que siempre se muestran, aunque no tengan movimientos (Efectivo, Cuenta 1, Cuenta 2, Nequi)
export const CUENTAS_FIJAS = ['efectivo', '1', '2', '3']

// Saldo de cada cuenta = saldo inicial (a la fecha en que se registró) + ingresos − egresos ± transferencias desde esa fecha.
// Lo anterior a la fecha de arranque (la menor fecha de saldo inicial) no cuenta para ninguna cuenta: es el arranque del sistema.
export function motorSaldos(d) {
  const porCuenta = {}
  d.movs.forEach((m) => { (porCuenta[m.cuenta] = porCuenta[m.cuenta] || []).push(m) })
  const base = {}
  ;[...d.saldos].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).forEach((s) => { base[s.cuenta] = s })
  const hay = Object.keys(base).length > 0
  const desdeGlobal = Object.values(base).map((s) => s.fecha).sort()[0] || null
  const arranque = (cuenta) => (base[cuenta] ? base[cuenta].fecha : desdeGlobal || '')
  const conMovs = (c) => (porCuenta[c] || []).some((m) => m.f >= arranque(c))
  const cuentas = [...new Set([...CUENTAS_FIJAS, ...Object.keys(base), ...Object.keys(porCuenta).filter(conMovs)])]
    .sort((a, b) => (a === 'efectivo' ? -1 : b === 'efectivo' ? 1 : a.localeCompare(b)))
  // saldo al comenzar el día X (null si X es anterior a la fecha de arranque de la cuenta)
  const inicioDia = (cuenta, X) => {
    const desde = arranque(cuenta)
    if (hay && X < desde) return null
    let v = base[cuenta] ? base[cuenta].saldo : 0
    ;(porCuenta[cuenta] || []).forEach((m) => { if (m.f >= desde && m.f < X) v += m.ent - m.sal + m.tent - m.tsal })
    return v
  }
  const total = (X) => {
    let t = 0
    for (const c of cuentas) { const v = inicioDia(c, X); if (v == null) return null; t += v }
    return t
  }
  return { cuentas, inicioDia, total, porCuenta, desde: desdeGlobal, hay }
}

// cmp: 'anio' = mismo período del año anterior · 'periodo' = período inmediatamente anterior · 'no'
function calcFlujo(d, anio, mes, cat, gran, cmp) {
  const okCat = (r) => !cat || r.categoria === cat
  const delAnio = (r, y) => partes(r.fecha)[0] === y
  const enMes = (r) => mes === null || partes(r.fecha)[1] - 1 === mes

  // 12 meses del año: sirven para los minigráficos de los KPI y para saber qué mes mostrar en la vista por día
  const mensual = MESES.map((m, i) => {
    const de = (arr) => sum(arr.filter((r) => { const p = partes(r.fecha); return p[0] === anio && p[1] - 1 === i }))
    const I = de(d.ing), E = de(d.egr.filter(okCat))
    return { mes: m, I, E, N: I - E }
  })
  let ultimoMes = -1
  mensual.forEach((m, i) => { if (m.I || m.E) ultimoMes = i })
  const M = mes ?? Math.max(0, ultimoMes) // mes que se despliega por días

  // en qué posición de la serie cae cada movimiento, según la agrupación elegida
  const idxDe = (r, Mx) => {
    const [y, m, dd] = partes(r.fecha)
    if (!m) return -1
    if (gran === 'dia') return m - 1 === Mx ? dd - 1 : -1
    if (gran !== 'mes' && mes !== null && m - 1 !== mes) return -1
    if (gran === 'mes') return m - 1
    if (gran === 'semana') return semanaDe(y, m, dd)
    return Math.floor((m - 1) / 3) // trimestre
  }
  const llenar = (y, n, Mx = M) => {
    const I = Array(n).fill(0), E = Array(n).fill(0)
    d.ing.forEach((r) => { if (delAnio(r, y)) { const k = idxDe(r, Mx); if (k >= 0 && k < n) I[k] += Number(r.monto) || 0 } })
    d.egr.forEach((r) => { if (delAnio(r, y) && okCat(r)) { const k = idxDe(r, Mx); if (k >= 0 && k < n) E[k] += Number(r.monto) || 0 } })
    return { I, E }
  }

  const S = motorSaldos(d)
  const hoy = new Date().toISOString().slice(0, 10)
  const finAnio = (y) => `${y}-12-31`

  let serie
  if (gran === 'anio') {
    serie = [anio - 2, anio - 1, anio].map((y) => {
      const I = sum(d.ing.filter((r) => delAnio(r, y) && enMes(r)))
      const E = sum(d.egr.filter((r) => delAnio(r, y) && enMes(r) && okCat(r)))
      return { etq: String(y), fin: finAnio(y), Ingresos: I, Egresos: E, Neto: I - E }
    })
  } else {
    const n = gran === 'dia' ? new Date(anio, M + 1, 0).getDate() : gran === 'semana' ? 54 : gran === 'trimestre' ? 4 : 12
    const A = llenar(anio, n)
    let P
    if (cmp === 'periodo') {
      // cada barra se compara con la anterior; la primera, con el último período del bloque previo (si se puede calcular)
      let previo = null
      if (gran === 'mes') { const x = llenar(anio - 1, 12); previo = { I: x.I[11], E: x.E[11] } }
      else if (gran === 'trimestre' && mes === null) { const x = llenar(anio - 1, 4); previo = { I: x.I[3], E: x.E[3] } }
      else if (gran === 'semana' && mes === null) { const x = llenar(anio - 1, 54); const u = semanaDe(anio - 1, 12, 31); previo = { I: x.I[u], E: x.E[u] } }
      else if (gran === 'dia') {
        const [yy, mm] = M > 0 ? [anio, M - 1] : [anio - 1, 11]
        const nn = new Date(yy, mm + 1, 0).getDate()
        const x = llenar(yy, nn, mm)
        previo = { I: x.I[nn - 1], E: x.E[nn - 1] }
      }
      P = {
        I: A.I.map((_, k) => (k === 0 ? (previo ? previo.I : null) : A.I[k - 1])),
        E: A.E.map((_, k) => (k === 0 ? (previo ? previo.E : null) : A.E[k - 1])),
      }
    } else P = llenar(anio - 1, n)

    const etq = (k) => (gran === 'dia' ? String(k + 1) : gran === 'semana' ? 'S' + (k + 1) : gran === 'trimestre' ? 'T' + (k + 1) : MESES[k])
    const finDe = (k) => {
      if (gran === 'dia') return iso(anio, M, k + 1)
      if (gran === 'semana') { const f = iso(anio, 0, 7 * (k + 1)); return f > finAnio(anio) ? finAnio(anio) : f }
      if (gran === 'trimestre') return iso(anio, 3 * k + 3, 0)
      return iso(anio, k + 1, 0)
    }
    serie = Array.from({ length: n }, (_, k) => {
      const pI = P.I[k], pE = P.E[k]
      return {
        etq: etq(k), fin: finDe(k), Ingresos: A.I[k], Egresos: A.E[k], Neto: A.I[k] - A.E[k],
        NetoP: pI == null ? null : pI - pE, hayA: !!(A.I[k] || A.E[k]), hayP: !!(pI || pE),
      }
    })
    if (gran === 'semana') {
      let u = -1
      serie.forEach((s, k) => { if (s.hayA || s.hayP) u = k })
      serie = serie.slice(0, u + 1)
    }
    let ultimo = -1
    serie.forEach((s, k) => { if (s.hayA) ultimo = k })
    let ac = 0, acP = 0
    serie.forEach((s, k) => { ac += s.Neto; acP += s.NetoP || 0; s.Acum = k <= ultimo ? ac : null; s.AcumP = acP })
  }

  // saldo total de caja al cierre de cada barra (no se calcula para fechas futuras ni antes del saldo inicial)
  let prevFin = ''
  serie.forEach((s) => {
    s.Saldo = !S.hay ? null : s.fin <= hoy ? S.total(sigDia(s.fin)) : prevFin < hoy ? S.total(sigDia(hoy)) : null
    prevFin = s.fin
  })

  // totales del período (siguen el filtro de mes) y contra qué se comparan
  const tot = (arr, y, conCat) => sum(arr.filter((r) => delAnio(r, y) && enMes(r) && (!conCat || okCat(r))))
  const totI = tot(d.ing, anio), totE = tot(d.egr, anio, true)
  let pI, pE, refEtq
  if (cmp === 'periodo' && mes !== null) {
    const [yy, mm] = mes > 0 ? [anio, mes - 1] : [anio - 1, 11]
    const delPrevio = (r) => { const p = partes(r.fecha); return p[0] === yy && p[1] - 1 === mm }
    pI = sum(d.ing.filter(delPrevio)); pE = sum(d.egr.filter((r) => delPrevio(r) && okCat(r)))
    refEtq = MESES[mm] + (mes === 0 ? ' ' + yy : '')
  } else { pI = tot(d.ing, anio - 1); pE = tot(d.egr, anio - 1, true); refEtq = String(anio - 1) }

  // la dona muestra todas las categorías del período (sin filtrar por categoría) para poder elegir otra
  const g = {}
  d.egr.filter((r) => delAnio(r, anio) && enMes(r)).forEach((r) => { g[r.categoria] = (g[r.categoria] || 0) + (Number(r.monto) || 0) })
  const categorias = Object.entries(g).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

  // saldos por cuenta en el período elegido (el filtro de categoría no los afecta)
  const ini = mes !== null ? iso(anio, mes, 1) : iso(anio, 0, 1)
  const fin = mes !== null ? iso(anio, mes + 1, 0) : finAnio(anio)
  const filasCuentas = S.cuentas.map((c) => {
    const mv = (S.porCuenta[c] || []).filter((m) => m.f >= ini && m.f <= fin)
    return { cuenta: c, nombre: nombreCuenta(c), ini: S.inicioDia(c, ini), ent: sum(mv, 'ent'), sal: sum(mv, 'sal'), tr: sum(mv, 'tent') - sum(mv, 'tsal'), fin: S.inicioDia(c, sigDia(fin)) }
  })
  const saldos = { hay: S.hay, desde: S.desde, filasCuentas, iniTotal: S.hay ? S.total(ini) : null, finTotal: S.hay ? S.total(sigDia(fin)) : null }

  return { serie, mensual, categorias, M, totI, totE, neto: totI - totE, pI, pE, refEtq, prop: totE ? (totI / totE) * 100 : null, saldos }
}

function FlujoCaja({ anio, setAnio, mes, setMes, cat, setCat }) {
  const datos = useDatosFinanzas()
  const [gran, setGran] = useState('mes')
  const [cmp, setCmp] = useState('anio')
  const k = useMemo(() => calcFlujo(datos, anio, mes, cat, gran, cmp), [datos, anio, mes, cat, gran, cmp])
  if (datos.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (datos.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer ingresos o egresos: {datos.error}</div>

  const comparar = cmp !== 'no' && gran !== 'anio'
  const porMes = gran === 'mes'
  const etiquetas = k.serie.length <= 12
  const fmtEt = (v) => (v ? compacto(v) : '')
  const ejeX = <XAxis dataKey="etq" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={k.serie.length > 16 ? 'preserveStartEnd' : 0} />
  const spark = (key) => k.mensual.map((m) => ({ v: m[key] }))
  const alternarCat = (d) => { const n = d.name ?? d.payload?.name; setCat(cat === n ? null : n) }
  const nombreRef = cmp === 'periodo' ? 'período anterior' : String(anio - 1)
  const S = k.saldos

  // "▲ 5,2% vs 2025" y su color (en egresos, subir es malo)
  const delta = (actual, previo, inverso) => {
    if (cmp === 'no') return [null, null]
    const v = variacion(actual, previo)
    if (v == null) return [`Sin datos de ${k.refEtq}`, null]
    const bueno = inverso ? v <= 0 : v >= 0
    return [`${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: 1 })}% vs ${k.refEtq}`, bueno ? '#0a7a3d' : C.rojo]
  }
  const [subI, colI] = delta(k.totI, k.pI, false)
  const [subE, colE] = delta(k.totE, k.pE, true)
  const difSaldo = S.iniTotal != null && S.finTotal != null ? S.finTotal - S.iniTotal : null

  const cols = ['Período', 'Ingresos', 'Egresos', 'Neto', 'Acumulado', 'Saldo al cierre', cmp === 'periodo' ? 'Neto período ant.' : `Neto ${anio - 1}`]
  const filas = [
    ...k.serie.map((s) => [s.etq, $(s.Ingresos), $(s.Egresos), $(s.Neto), s.Acum == null ? '—' : $(s.Acum), s.Saldo == null ? '—' : $(s.Saldo), comparar && s.NetoP != null ? $(s.NetoP) : '—']),
    ['Total', $(sum(k.serie, 'Ingresos')), $(sum(k.serie, 'Egresos')), $(sum(k.serie, 'Neto')), '', '', comparar ? $(sum(k.serie, 'NetoP')) : '—'],
  ]
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const filasSaldos = [
    ...S.filasCuentas.map((f) => [f.nombre, f.ini == null ? '—' : $(f.ini), $(f.ent), $(f.sal), $(f.tr), f.fin == null ? '—' : $(f.fin)]),
    ['Total', S.iniTotal == null ? '—' : $(S.iniTotal), $(sum(S.filasCuentas, 'ent')), $(sum(S.filasCuentas, 'sal')), $(sum(S.filasCuentas, 'tr')), S.finTotal == null ? '—' : $(S.finTotal)],
  ]

  const avisos = []
  if (gran === 'dia' && mes === null) avisos.push(`Mostrando los días de ${MESES[k.M]}. Elige un mes para cambiarlo.`)
  if (gran === 'anio') avisos.push(`Comparando los últimos 3 años${mes !== null ? ` (solo ${MESES[mes]})` : ''}.`)
  if (cat) avisos.push('Con una categoría elegida, el flujo neto resta solo los egresos de esa categoría. Los saldos no cambian.')
  const inicioPeriodo = mes !== null ? iso(anio, mes, 1) : iso(anio, 0, 1)
  if (S.hay && S.desde && inicioPeriodo < S.desde) avisos.push(`Los registros anteriores al ${fechaBonita(S.desde)} son del arranque del sistema y pueden estar incompletos, por eso ese tramo puede verse en déficit. Los saldos se calculan desde esa fecha.`)
  if (datos.errorSaldos) avisos.push(`No se pudieron leer los saldos: ${datos.errorSaldos}`)
  else if (!S.hay) avisos.push('Todavía no hay saldos iniciales registrados, por eso no se muestran los saldos.')

  return (
    <DashboardBase
      anio={anio} setAnio={setAnio} mes={mes} setMes={setMes}
      filtros={[{ titulo: 'Categoría de egreso', opciones: k.categorias.map((c) => c.name), valor: cat, onChange: setCat }]}
      controles={<>
        <Segmentado opciones={GRAN} valor={gran} onChange={setGran} />
        {gran !== 'anio' && <Segmentado opciones={[['anio', `Vs ${anio - 1}`], ['periodo', `Vs ${ANT[gran]}`], ['no', 'Sin comparar']]} valor={cmp} onChange={setCmp} />}
      </>}
      titulo="Flujo de caja"
      lateral={(fila) => <ResumenLateral anio={anio} mes={mes} cat={cat} fila={fila} />}
      exportar={{
        archivo: `flujo-caja-${anio}-por-${NOMBRE_GRAN[gran]}`,
        hojas: [
          { nombre: `Por ${NOMBRE_GRAN[gran]}`, cols, filas: [...k.serie.map((s) => [s.etq, s.Ingresos, s.Egresos, s.Neto, s.Acum, s.Saldo, comparar ? s.NetoP : null]), ['Total', sum(k.serie, 'Ingresos'), sum(k.serie, 'Egresos'), sum(k.serie, 'Neto'), null, null, comparar ? sum(k.serie, 'NetoP') : null]] },
          { nombre: 'Egresos por categoría', cols: ['Categoría', 'Total'], filas: [...k.categorias.map((c) => [c.name, c.value]), ['Total', sum(k.categorias, 'value')]] },
          ...(S.hay ? [{ nombre: 'Saldos por cuenta', cols: ['Cuenta', 'Saldo inicial', 'Entradas', 'Salidas', 'Transferencias (neto)', 'Saldo final'], filas: [...S.filasCuentas.map((f) => [f.nombre, f.ini, f.ent, f.sal, f.tr, f.fin]), ['Total', S.iniTotal, sum(S.filasCuentas, 'ent'), sum(S.filasCuentas, 'sal'), sum(S.filasCuentas, 'tr'), S.finTotal]] }] : []),
        ],
      }}
      kpis={<>
        <Kpi label="Ingresos" value={$(k.totI)} color={C.verde} sub={subI} subColor={colI} serie={spark('I')} />
        <Kpi label="Egresos" value={$(k.totE)} color={C.rojo} sub={subE} subColor={colE} serie={spark('E')} />
        <Kpi label="Flujo neto" value={$(k.neto)} color={C.azul} sub={k.neto >= 0 ? 'Superávit: entra más de lo que sale' : 'Déficit: sale más de lo que entra'} subColor={k.neto >= 0 ? '#0a7a3d' : C.rojo} serie={spark('N')} ayuda={AYUDA_NETO} />
        <Kpi label="Ingresos / egresos" value={k.prop == null ? '—' : k.prop.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + '%'} color="#7F6000" sub={k.prop == null ? null : k.prop >= 100 ? 'Superávit' : 'Déficit'} subColor={k.prop == null ? null : k.prop >= 100 ? '#0a7a3d' : C.rojo} ayuda={AYUDA_PROP} />
        <Kpi label="Saldo inicial" value={S.iniTotal == null ? '—' : $(S.iniTotal)} color={C.naranja} sub={S.iniTotal == null ? (S.hay ? `Disponible desde ${fechaBonita(S.desde)}` : 'Sin saldos registrados') : 'Al empezar el período'} ayuda={AYUDA_SALDO} />
        <Kpi label="Saldo final" value={S.finTotal == null ? '—' : $(S.finTotal)} color={C.azul} sub={difSaldo == null ? (S.hay ? 'Al cerrar el período' : null) : `${difSaldo >= 0 ? '▲' : '▼'} ${$(Math.abs(difSaldo))} en el período`} subColor={difSaldo == null ? null : difSaldo >= 0 ? '#0a7a3d' : C.rojo} ayuda={AYUDA_SALDO} />
      </>}
      nota={<><AvisoTope anio={anio} />{avisos.length > 0 && <div style={{ fontSize: 12 }}>{avisos.join(' ')}</div>}</>}
    >
      <Panel titulo={`Ingresos vs egresos por ${NOMBRE_GRAN[gran]}`} nota={porMes ? 'Toca un mes para filtrar' : null}>
        <BarChart data={k.serie} margin={{ top: 18, right: 6 }} barGap={3} barCategoryGap="22%">
          {degradados}{rejilla}{ejeX}{ejeY}{tip}
          <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
          {[['Ingresos', 'url(#gVerde)'], ['Egresos', 'url(#gRojo)']].map(([key, fill]) => (
            <Bar key={key} dataKey={key} fill={fill} radius={[6, 6, 0, 0]} cursor={porMes ? 'pointer' : 'default'} onClick={(_, i) => porMes && setMes(mes === i ? null : i)}>
              {porMes && k.serie.map((_, i) => <Cell key={i} fillOpacity={atenuar(mes, i)} />)}
              {etiquetas && <LabelList dataKey={key} position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />}
            </Bar>
          ))}
        </BarChart>
      </Panel>

      {gran !== 'anio' && (
        <Panel titulo="Flujo neto acumulado" nota={comparar ? `Línea punteada: ${nombreRef}` : null}>
          <ComposedChart data={k.serie} margin={{ top: 14, right: 10 }}>
            {degradados}{rejilla}{ejeX}{ejeY}{tip}
            <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
            <Area dataKey="Acum" name={String(anio)} type="monotone" stroke={C.azul} strokeWidth={3} fill="url(#gAreaAzul)" connectNulls={false} dot={etiquetas ? { r: 3 } : false} />
            {comparar && <Line dataKey="AcumP" name={nombreRef} type="monotone" stroke={C.naranja} strokeWidth={2.5} strokeDasharray="5 4" dot={false} />}
          </ComposedChart>
        </Panel>
      )}

      <Panel titulo={`Flujo neto por ${NOMBRE_GRAN[gran]}`} nota={comparar ? `Línea punteada: ${nombreRef}. Verde = superávit, rojo = déficit` : 'Verde = superávit (entra más de lo que sale) · Rojo = déficit'}>
        <ComposedChart data={k.serie} margin={{ top: 18, right: 6 }} barCategoryGap="22%">
          {degradados}{rejilla}{ejeX}{ejeY}{tip}
          <ReferenceLine y={0} stroke="#333" />
          <Bar dataKey="Neto" name="Neto" radius={[6, 6, 0, 0]}>
            {k.serie.map((s, i) => <Cell key={i} fill={s.Neto >= 0 ? 'url(#gVerde)' : 'url(#gRojo)'} fillOpacity={porMes ? atenuar(mes, i) : 1} />)}
            {etiquetas && <LabelList dataKey="Neto" position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />}
          </Bar>
          {comparar && <Line dataKey="NetoP" name={`Neto ${nombreRef}`} type="monotone" stroke={C.naranja} strokeWidth={2.5} strokeDasharray="5 4" dot={false} />}
        </ComposedChart>
      </Panel>

      <Panel titulo="Egresos por categoría" nota={`Total ${$(sum(k.categorias, 'value'))} · toca una porción para filtrar`}>
        <PieChart>
          <Pie data={k.categorias} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="68%" paddingAngle={2} cursor="pointer" onClick={alternarCat}
            label={({ percent }) => (percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : '')} labelLine={false}>
            {k.categorias.map((c, i) => <Cell key={i} fill={PIE[i % PIE.length]} fillOpacity={atenuar(cat, c.name)} />)}
          </Pie>
          {tip}
          <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </Panel>

      {S.hay && (
        <Panel titulo="Saldo por cuenta" nota={`Al empezar y al cerrar ${periodoTxt}`}>
          <BarChart data={S.filasCuentas.map((f) => ({ name: f.nombre, Inicial: f.ini, Final: f.fin }))} margin={{ top: 18, right: 6 }} barGap={3} barCategoryGap="28%">
            {degradados}{rejilla}<XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />{ejeY}{tip}
            <ReferenceLine y={0} stroke="#333" />
            <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
            <Bar dataKey="Inicial" fill="url(#gNaranja)" radius={[6, 6, 0, 0]}><LabelList dataKey="Inicial" position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} /></Bar>
            <Bar dataKey="Final" fill="url(#gAzul)" radius={[6, 6, 0, 0]}><LabelList dataKey="Final" position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} /></Bar>
          </BarChart>
        </Panel>
      )}

      {S.hay && (k.serie.some((s) => s.Saldo != null)
        ? (
          <Panel titulo={`Saldo de caja por ${NOMBRE_GRAN[gran]}`} nota="Dinero total en todas tus cuentas al cierre de cada barra">
            <ComposedChart data={k.serie} margin={{ top: 14, right: 10 }}>
              {degradados}{rejilla}{ejeX}{ejeY}{tip}
              <ReferenceLine y={0} stroke="#333" strokeDasharray="4 4" />
              <Area dataKey="Saldo" name="Saldo" type="monotone" stroke={C.azul} strokeWidth={3} fill="url(#gAreaAzul)" connectNulls={false} dot={etiquetas ? { r: 3 } : false} />
            </ComposedChart>
          </Panel>
        )
        : (
          <Detalle titulo={`Saldo de caja por ${NOMBRE_GRAN[gran]}`}>
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>Todavía no hay saldo para este período: tu saldo inicial se registró el {fechaBonita(S.desde)}, así que el saldo se calcula desde esa fecha. Elige un período a partir de ahí.</div>
          </Detalle>
        ))}

      <Detalle titulo={`Detalle por ${NOMBRE_GRAN[gran]} · ${anio}`} alto={380} ancho>
        <Tabla cols={cols} filas={filas} />
      </Detalle>

      {S.hay && (
        <Detalle titulo={`Saldos por cuenta · ${periodoTxt}`} ancho>
          <Tabla cols={['Cuenta', 'Saldo inicial', 'Entradas', 'Salidas', 'Transferencias (neto)', 'Saldo final']} filas={filasSaldos} />
          <div style={{ fontSize: 11.5, marginTop: 8, color: '#6b6652' }}>Saldo final = saldo inicial + entradas − salidas ± transferencias, contando desde la fecha del saldo inicial de cada cuenta.</div>
        </Detalle>
      )}
    </DashboardBase>
  )
}

/* ---------- SECCIÓN: Tope de consignaciones bancarias (3.500 UVT, por titular) ---------- */
// Tope para personas naturales (Estatuto Tributario, art. 437, par. 3): para seguir como NO responsable de IVA, las consignaciones
// bancarias, depósitos o inversiones financieras del año anterior o del año en curso no deben superar 3.500 UVT.
// El tope es POR PERSONA, por eso las cuentas se agrupan por titular. Es una guía de control, no asesoría tributaria.
const UVT_OFICIAL = { 2023: 42412, 2024: 47065, 2025: 49799, 2026: 52374 }
// Valor de la UVT por año: la DIAN lo fija por resolución a mediados de diciembre para el año siguiente (2026: Res. 000238 de 2025).
// Cada diciembre hay que agregar aquí el del año que viene. Mientras no esté, el reporte usa el último conocido y lo avisa,
// y se puede escribir el valor oficial desde la tarjeta del tope.
const TOPE_VECES = 3500
// Titulares de las cuentas ('1' = Cuenta 1, '2' = Cuenta 2, '3' = Nequi). Para cambiar un nombre o pasar una cuenta a otra persona, se edita aquí.
const TITULARES = [
  { id: 'yohe', nombre: 'Yohe', cuentas: ['1', '3'] },
  { id: 'manu', nombre: 'Manu', cuentas: ['2'] },
]
const TEXTO_REGLA = 'La norma cuenta las consignaciones, depósitos o inversiones financieras del año anterior o del año en curso que provienen de actividades gravadas con IVA. Aquí se suman todas las entradas a las cuentas de cada persona (sin efectivo, e incluidas las transferencias recibidas de otras cuentas), así que la cifra es conservadora.'

function uvtDelAnio(anio) {
  try { const v = Number(localStorage.getItem('venco_uvt_' + anio)); if (v > 0) return { valor: v, origen: 'manual', base: anio } } catch (e) { /* sin almacenamiento */ }
  if (UVT_OFICIAL[anio]) return { valor: UVT_OFICIAL[anio], origen: 'oficial', base: anio }
  const anios = Object.keys(UVT_OFICIAL).map(Number).sort((a, b) => a - b)
  const base = anios.filter((y) => y < anio).pop() ?? anios[0]
  return { valor: UVT_OFICIAL[base], origen: 'estimado', base }
}

function nivelTope(pct) {
  if (pct >= 100) return { color: '#E5252A', texto: 'Tope superado' }
  if (pct >= 80) return { color: '#ED7D31', texto: 'Cerca del tope' }
  if (pct >= 60) return { color: '#E6A800', texto: 'Atención' }
  return { color: '#2E9E5B', texto: 'Dentro del tope' }
}

function calcTope(d, anio, uvt, uvtAnt) {
  const hoy = diaBogota(new Date().toISOString())
  const esActual = anio === Number(hoy.slice(0, 4))
  // entradas del año a las cuentas que cumplan el filtro (sin efectivo): ingresos + transferencias recibidas
  const deAnio = (y, filtro) => {
    const ini = `${y}-01-01`, fin = `${y}-12-31`
    const cuentas = {}
    let primera = null
    d.movs.forEach((m) => {
      if (m.f < ini || m.f > fin || m.cuenta === 'efectivo' || !filtro(m.cuenta) || (!m.ent && !m.tent)) return
      const o = cuentas[m.cuenta] || (cuentas[m.cuenta] = { cuenta: m.cuenta, nombre: nombreCuenta(m.cuenta), tipo: tipoDeCuenta(m.cuenta), ingresos: 0, transf: 0 })
      o.ingresos += m.ent; o.transf += m.tent
      if (primera === null || m.f < primera) primera = m.f
    })
    const filas = Object.values(cuentas).map((o) => ({ ...o, total: o.ingresos + o.transf })).sort((a, b) => b.total - a.total)
    return { filas, total: sum(filas, 'total'), ingresos: sum(filas, 'ingresos'), transf: sum(filas, 'transf'), primera }
  }
  const tope = TOPE_VECES * uvt, topeAnt = TOPE_VECES * uvtAnt
  const titulares = TITULARES.map((tt) => {
    const filtro = (c) => tt.cuentas.includes(c)
    const act = deAnio(anio, filtro), ant = deAnio(anio - 1, filtro)
    const base = act.total, baseAnt = ant.total
    const pct = tope > 0 ? (base / tope) * 100 : 0, pctAnt = topeAnt > 0 ? (baseAnt / topeAnt) * 100 : 0
    // a este ritmo (promedio diario desde la primera entrada del año): cuánto llegaría a diciembre y cuándo se alcanzaría el tope
    let proy = null, fechaTope = null
    if (esActual && act.primera && base > 0) {
      const ritmo = base / Math.max(1, diasEntre(hoy, act.primera) + 1)
      proy = base + ritmo * Math.max(0, diasEntre(`${anio}-12-31`, hoy))
      if (base < tope && ritmo > 0) {
        const f = sumarDias(hoy, Math.ceil((tope - base) / ritmo))
        fechaTope = f <= `${anio}-12-31` ? f : null
      }
    }
    return { ...tt, act, ant, base, baseAnt, tope, topeAnt, pct, pctAnt, proy, proyPct: proy == null || tope <= 0 ? null : (proy / tope) * 100, fechaTope }
  })
  const asignadas = TITULARES.flatMap((x) => x.cuentas)
  const sinTitular = deAnio(anio, (c) => !asignadas.includes(c))
  return { anio, esActual, tope, topeAnt, titulares, sinTitular }
}

export function useTope(anio) {
  const d = useDatosFinanzas()
  const [, setTick] = useState(0)
  useEffect(() => {
    const f = () => setTick((x) => x + 1)
    window.addEventListener('venco-uvt', f)
    return () => window.removeEventListener('venco-uvt', f)
  }, [])
  const uvt = uvtDelAnio(anio), uvtAnt = uvtDelAnio(anio - 1)
  const r = useMemo(() => (d.cargando || d.error ? null : calcTope(d, anio, uvt.valor, uvtAnt.valor)), [d, anio, uvt.valor, uvtAnt.valor])
  const guardarUvt = (valor) => {
    try { if (valor > 0) localStorage.setItem('venco_uvt_' + anio, String(valor)); else localStorage.removeItem('venco_uvt_' + anio) } catch (e) { /* sin almacenamiento */ }
    window.dispatchEvent(new Event('venco-uvt'))
  }
  return { r, uvt, uvtAnt, guardarUvt }
}

// Hoja de Excel con el detalle del tope por titular
const hojaTope = (t) => ({
  nombre: 'Tope 3.500 UVT', titulo: `Consignaciones bancarias por titular vs tope de ${TOPE_VECES.toLocaleString('es-CO')} UVT · ${t.r.anio}`,
  cols: ['Titular', 'Cuenta', 'Tipo', 'Ingresos', 'Transferencias recibidas', 'Total', '% del tope'], tipos: ['texto', 'texto', 'texto', 'moneda', 'moneda', 'moneda', 'texto'],
  filas: [
    ...t.r.titulares.flatMap((x) => [
      ...x.act.filas.map((f) => [x.nombre, f.nombre, f.tipo, f.ingresos, f.transf, f.total, (x.tope > 0 ? (f.total / x.tope) * 100 : 0).toFixed(1) + '%']),
      [`Total · ${x.nombre}`, '', '', x.act.ingresos, x.act.transf, x.act.total, x.pct.toFixed(1) + '%'],
      [`Tope de ${x.nombre} (${TOPE_VECES.toLocaleString('es-CO')} UVT × $${t.uvt.valor.toLocaleString('es-CO')})`, '', '', null, null, x.tope, ''],
    ]),
    ...t.r.sinTitular.filas.map((f) => ['Sin titular asignado', f.nombre, f.tipo, f.ingresos, f.transf, f.total, '']),
  ],
})

// Franja de aviso (sale en Flujo e Ingresos) cuando una persona llega al 80 % del tope (año elegido o anterior)
function AvisoTope({ anio }) {
  const t = useTope(anio)
  if (!t.r) return null
  const casos = t.r.titulares.flatMap((x) => [[anio, x, x.base, x.pct, x.tope], [anio - 1, x, x.baseAnt, x.pctAnt, x.topeAnt]]).filter(([, , , p]) => p >= 80)
  if (!casos.length) return null
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {casos.map(([y, x, base, pct, tope]) => {
        const superado = pct >= 100
        const color = superado ? '#E5252A' : '#ED7D31'
        return (
          <div key={x.id + y} style={{ border: `2px solid ${color}`, background: superado ? '#FDE7E7' : '#FFF0E0', borderRadius: 12, padding: '10px 14px', fontSize: 13, lineHeight: 1.45 }}>
            <b>{superado ? '🚨' : '⚠'} Tope de {TOPE_VECES.toLocaleString('es-CO')} UVT en {y} · {x.nombre}:</b> consignaciones en sus cuentas ({x.cuentas.map(nombreCuenta).join(' y ')}) {$(base)}, el {pct.toLocaleString('es-CO', { maximumFractionDigits: 0 })} % del tope ({$(tope)}).{' '}
            {superado ? 'Ya superó el tope. Esto puede afectar su condición de no responsable de IVA.' : `Le quedan ${$(tope - base)}.`} Confírmalo con tu contador.
          </div>
        )
      })}
    </div>
  )
}

function TopeCuentas({ anio }) {
  const t = useTope(anio)
  const [editando, setEditando] = useState(false)
  const [valorTxt, setValorTxt] = useState('')
  if (!t.r) return null
  const r = t.r
  const origenTxt = t.uvt.origen === 'oficial' ? 'valor oficial de la DIAN' : t.uvt.origen === 'manual' ? 'valor que escribiste tú' : `la UVT de ${anio} aún no está registrada: se usa la de ${t.uvt.base}`
  const guardar = () => { t.guardarUvt(Number(String(valorTxt).replace(/\D/g, ''))); setEditando(false) }
  const pc = (v) => v.toLocaleString('es-CO', { maximumFractionDigits: 1 })
  const dato = (titulo, valor, sub, color) => (
    <div style={{ flex: '1 1 130px', minWidth: 0 }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b6652' }}>{titulo}</div>
      <div style={{ fontSize: 18, fontWeight: 900, color: color || 'inherit' }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: '#6b6652' }}>{sub}</div>}
    </div>
  )
  return (
    <div style={{ ...caja, gridColumn: '1 / -1' }}>
      <div style={{ fontWeight: 900, fontSize: 15 }}>Tope de consignaciones bancarias · {TOPE_VECES.toLocaleString('es-CO')} UVT por persona · {anio}</div>
      <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>
        UVT {anio}: {$(t.uvt.valor)} ({origenTxt}) · Tope de cada persona = {TOPE_VECES.toLocaleString('es-CO')} × {$(t.uvt.valor)} = <b>{$(r.tope)}</b>{' '}
        {editando ? (
          <span>
            <input value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} placeholder={String(t.uvt.valor)} style={{ width: 90, padding: '2px 6px', borderRadius: 6, border: '1px solid #cdbf7a' }} />{' '}
            <button onClick={guardar} style={botonAccion}>Guardar</button>{' '}
            <button onClick={() => { t.guardarUvt(0); setEditando(false) }} style={botonAccion}>Usar el oficial</button>
          </span>
        ) : <button onClick={() => { setValorTxt(String(t.uvt.valor)); setEditando(true) }} style={{ ...botonAccion, padding: '2px 8px', fontSize: 11 }}>Cambiar UVT</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        {r.titulares.map((x) => {
          const nv = nivelTope(x.pct), nvProy = x.proyPct == null ? null : nivelTope(x.proyPct), restante = x.tope - x.base
          return (
            <div key={x.id} style={{ border: '1px solid #E3D79A', borderLeft: `8px solid ${nv.color}`, borderRadius: 12, padding: '10px 12px', background: '#FFFDF3', minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <div style={{ fontWeight: 900, fontSize: 15 }}>{x.nombre} <span style={{ fontWeight: 700, fontSize: 12, color: '#6b6652' }}>· {x.cuentas.map(nombreCuenta).join(' y ')}</span></div>
                <div style={{ fontWeight: 900, color: nv.color }}>{nv.texto}</div>
              </div>
              <div style={{ position: 'relative', height: 16, borderRadius: 8, background: '#eadfa9', overflow: 'hidden', margin: '8px 0 2px' }}>
                <div style={{ width: Math.min(100, x.pct) + '%', height: '100%', background: nv.color }} />
                <div style={{ position: 'absolute', left: '80%', top: 0, bottom: 0, width: 2, background: '#222', opacity: 0.55 }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#6b6652' }}><span>0</span><span>80 % (aviso)</span><span>100 % = {$(x.tope)}</span></div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '8px 0' }}>
                {dato('Consignado en el año', $(x.base), `${pc(x.pct)} % del tope`, nv.color)}
                {dato(restante >= 0 ? 'Le queda' : 'Se pasó por', $(Math.abs(restante)), restante >= 0 ? 'antes de llegar al tope' : 'por encima del tope', restante >= 0 ? undefined : '#E5252A')}
                {dato(`Año anterior (${anio - 1})`, $(x.baseAnt), `${pc(x.pctAnt)} % de ${$(x.topeAnt)}`, nivelTope(x.pctAnt).color)}
                {r.esActual && x.proy != null && nvProy && dato('A este ritmo, en diciembre', $(x.proy), `${pc(x.proyPct)} % del tope`, nvProy.color)}
                {r.esActual && x.fechaTope && dato('Llegaría al tope hacia el', x.fechaTope.split('-').reverse().join('/'), 'si sigue este ritmo', '#ED7D31')}
              </div>
              {x.act.filas.length === 0
                ? <div style={{ fontSize: 12, color: '#6b6652' }}>Sin entradas a sus cuentas en {anio}.</div>
                : <Tabla cols={['Cuenta', 'Ingresos', 'Transf. recibidas', 'Total']}
                    filas={[...x.act.filas.map((f) => [f.nombre, $(f.ingresos), $(f.transf), $(f.total)]), ['Total', $(x.act.ingresos), $(x.act.transf), $(x.act.total)]]} />}
            </div>
          )
        })}
      </div>

      {r.sinTitular.total > 0 && (
        <div style={{ fontSize: 12, fontWeight: 700, color: '#b36b00', marginTop: 10 }}>
          Hay {$(r.sinTitular.total)} que entraron a cuentas sin titular asignado ({r.sinTitular.filas.map((f) => f.nombre).join(', ')}). No suman al tope de nadie: asígnales su cuenta en los ingresos.
        </div>
      )}
      <div style={{ fontSize: 11, color: '#6b6652', marginTop: 8, lineHeight: 1.45 }}>
        {TEXTO_REGLA} Este tope aplica a personas naturales. Esto es una guía, no asesoría tributaria: confírmalo con tu contador.
      </div>
    </div>
  )
}

// Movimiento de cada cuenta mes a mes (como el análisis de flujo por banco del Excel): una cuenta, o todas comparadas
function MovimientoPorCuenta({ anio, mes, setMes }) {
  const d = useDatosFinanzas()
  const [vista, setVista] = useState('comparar')
  const [medida, setMedida] = useState('ing')
  const datos = useMemo(() => {
    const por = {}
    d.movs.forEach((m) => {
      if (Number(m.f.slice(0, 4)) !== anio) return
      const i = Number(m.f.slice(5, 7)) - 1
      const c = por[m.cuenta] || (por[m.cuenta] = { ing: Array(12).fill(0), egr: Array(12).fill(0) })
      c.ing[i] += m.ent; c.egr[i] += m.sal
    })
    const tot = (a) => a.reduce((s, v) => s + v, 0)
    const cuentas = Object.keys(por).filter((c) => tot(por[c].ing) + tot(por[c].egr) > 0).sort((a, b) => (a === 'efectivo' ? -1 : b === 'efectivo' ? 1 : a.localeCompare(b)))
    return { por, cuentas }
  }, [d, anio])
  if (d.cargando || d.error) return null
  const { por, cuentas } = datos
  const elegida = vista !== 'comparar' && por[vista] ? vista : 'comparar'
  const etiqueta = (v) => (v ? compacto(v) : '')
  const ejeXm = <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />
  const filasMes = MESES.map((m, i) => i)
  let grafico, tabla
  if (elegida === 'comparar') {
    const filas = MESES.map((m, i) => ({ mes: m, ...Object.fromEntries(cuentas.map((c) => [nombreCuenta(c), por[c][medida][i]])) }))
    grafico = (
      <BarChart data={filas} margin={{ top: 14, right: 6 }} barCategoryGap="18%">
        {rejilla}{ejeXm}{ejeY}{tip}
        <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
        {cuentas.map((c, i) => (
          <Bar key={c} dataKey={nombreCuenta(c)} fill={PIE[i % PIE.length]} radius={[4, 4, 0, 0]} cursor="pointer" onClick={(_, k) => setMes(mes === k ? null : k)} />
        ))}
      </BarChart>
    )
    const meses = filasMes.filter((i) => cuentas.some((c) => por[c][medida][i] > 0))
    tabla = <Tabla cols={['Mes', ...cuentas.map(nombreCuenta), 'Total']}
      filas={[...meses.map((i) => [MESES[i], ...cuentas.map((c) => $(por[c][medida][i])), $(sum(cuentas.map((c) => ({ v: por[c][medida][i] })), 'v'))]),
        ['Total', ...cuentas.map((c) => $(por[c][medida].reduce((s, v) => s + v, 0))), $(cuentas.reduce((s, c) => s + por[c][medida].reduce((a, v) => a + v, 0), 0))]]} />
  } else {
    const c = por[elegida]
    const filas = MESES.map((m, i) => ({ mes: m, Ingresos: c.ing[i], Egresos: c.egr[i] }))
    grafico = (
      <BarChart data={filas} margin={{ top: 18, right: 6 }} barGap={3} barCategoryGap="22%">
        {degradados}{rejilla}{ejeXm}{ejeY}{tip}
        <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
        {[['Ingresos', 'url(#gVerde)'], ['Egresos', 'url(#gRojo)']].map(([key, fill]) => (
          <Bar key={key} dataKey={key} fill={fill} radius={[5, 5, 0, 0]} cursor="pointer" onClick={(_, k) => setMes(mes === k ? null : k)}>
            {filas.map((_, k) => <Cell key={k} fillOpacity={atenuar(mes, k)} />)}
            <LabelList dataKey={key} position="top" formatter={etiqueta} style={{ fontSize: 9.5, fontWeight: 700 }} />
          </Bar>
        ))}
      </BarChart>
    )
    const meses = filasMes.filter((i) => c.ing[i] || c.egr[i])
    tabla = <Tabla cols={['Mes', 'Egreso', 'Ingreso', 'Neto']}
      filas={[...meses.map((i) => [MESES[i], $(c.egr[i]), $(c.ing[i]), $(c.ing[i] - c.egr[i])]),
        ['Total', $(c.egr.reduce((s, v) => s + v, 0)), $(c.ing.reduce((s, v) => s + v, 0)), $(c.ing.reduce((s, v) => s + v, 0) - c.egr.reduce((s, v) => s + v, 0))]]} />
  }
  return (
    <div className="pbi-panel" style={{ ...caja, minWidth: 0 }}>
      <div style={{ fontWeight: 900, fontSize: 14.5 }}>Movimiento por cuenta · {anio}</div>
      <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>Mes a mes: cada cuenta por separado o todas comparadas · toca un mes para filtrar</div>
      {cuentas.length === 0 ? <div style={{ fontSize: 13 }}>No hay movimientos por cuenta en {anio}.</div> : (
        <>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <Segmentado opciones={[['comparar', 'Comparar'], ...cuentas.map((c) => [c, nombreCuenta(c)])]} valor={elegida} onChange={setVista} />
            {elegida === 'comparar' && <Segmentado opciones={[['ing', 'Ingresos'], ['egr', 'Egresos']]} valor={medida} onChange={setMedida} />}
          </div>
          <div className="pbi-chart" style={{ height: 250 }}><ResponsiveContainer>{grafico}</ResponsiveContainer></div>
          <div className="detalle-scroll" style={{ maxHeight: 230, overflow: 'auto', marginTop: 8 }}>{tabla}</div>
        </>
      )}
    </div>
  )
}

/* ---------- SECCIÓN: Ingresos (facturado vs recibido) ---------- */
// Las fechas con hora de ventas se guardan en UTC: se pasan al día de Bogotá (UTC-5), igual que en el reporte de Ventas.
export const diaBogota = (v) => {
  const s = String(v || '').trim().replace(' ', 'T')
  if (s.length <= 10) return s
  const d = new Date(/(Z|[+-]\d{2}(:?\d{2})?)$/.test(s) ? s : s + 'Z')
  if (isNaN(d)) return s.slice(0, 10)
  return new Date(d.getTime() - 5 * 3600000).toISOString().slice(0, 10)
}
const OTROS = 'Otros ingresos'

const AYUDA_FACTURADO = 'Facturado: valor de las ventas hechas en el período, se hayan cobrado o no. Una venta a crédito cuenta aquí el día en que se hace.'
const AYUDA_RECIBIDO = 'Recibido: dinero que realmente entró en el período: ventas de contado y abonos de ventas a crédito (también los abonos de ventas de meses anteriores). Una venta a crédito sin cobrar todavía no es dinero recibido.'
const AYUDA_PENDIENTE = 'De lo que facturaste en el período, lo que los clientes todavía no han pagado. Se calcula con los cobros registrados hasta hoy, aunque hayan llegado después del período.'

function armarIngresos(ingRaw, venRaw, itemsRaw) {
  const vById = {}
  venRaw.forEach((v) => {
    vById[v.id] = { id: v.id, folio: v.folio || '', cliente: v.cliente_nombre || 'Sin cliente', total: Number(v.total) || 0, fecha: diaBogota(v.creado_en), anulada: String(v.estado || '').toLowerCase() === 'anulado' }
  })
  const ven = Object.values(vById).filter((v) => !v.anulada)
  const cobrado = {} // venta -> total cobrado a hoy
  const ing = ingRaw.map((r) => {
    const cuenta = esEfectivo(r) ? 'efectivo' : claveCuenta(r.tipo_cuenta)
    const monto = Number(r.monto) || 0
    if (r.venta_id) cobrado[r.venta_id] = (cobrado[r.venta_id] || 0) + monto
    return { id: r.id, ventaId: r.venta_id, concepto: r.concepto || '', fecha: soloDia(r.fecha), monto, cuenta, cuentaNombre: nombreCuenta(cuenta) }
  })
  const items = itemsRaw
    .filter((x) => vById[x.venta_id] && !vById[x.venta_id].anulada)
    .map((x) => ({ producto: x.nombre_producto || 'Sin nombre', valor: Number(x.subtotal) || 0, fecha: vById[x.venta_id].fecha, cliente: vById[x.venta_id].cliente }))
  return { ing, ven, items, vById, cobrado }
}

function calcIngresos(d, anio, mes, gran, cmp, fCli, fCta) {
  const anioDe = (f) => Number(f.slice(0, 4))
  const mesDeF = (f) => Number(f.slice(5, 7)) - 1
  const enMes = (f) => mes === null || mesDeF(f) === mes
  const enPer = (f) => anioDe(f) === anio && enMes(f)
  const clienteDeIng = (r) => { const v = r.ventaId ? d.vById[r.ventaId] : null; return v ? v.cliente : OTROS }

  // filtros: el de cliente afecta todo; el de cuenta solo lo recibido (las ventas no tienen cuenta)
  const ventas = d.ven.filter((v) => !fCli || v.cliente === fCli)
  const ingr = d.ing.filter((r) => (!fCli || clienteDeIng(r) === fCli) && (!fCta || r.cuentaNombre === fCta))
  const facRows = ventas.map((v) => ({ fecha: v.fecha, valor: v.total }))
  const recRows = ingr.map((r) => ({ fecha: r.fecha, valor: r.monto }))

  const mens = (rows) => MESES.map((_, i) => sum(rows.filter((r) => anioDe(r.fecha) === anio && mesDeF(r.fecha) === i), 'valor'))
  const F12 = mens(facRows), R12 = mens(recRows)
  let ultimoMes = -1
  F12.forEach((v, i) => { if (v || R12[i]) ultimoMes = i })
  const M = mes ?? Math.max(0, ultimoMes) // mes que se despliega por días

  const idxDe = (f, Mx) => {
    const y = anioDe(f), m = Number(f.slice(5, 7)), dd = Number(f.slice(8, 10))
    if (!m) return -1
    if (gran === 'dia') return m - 1 === Mx ? dd - 1 : -1
    if (gran !== 'mes' && mes !== null && m - 1 !== mes) return -1
    if (gran === 'mes') return m - 1
    if (gran === 'semana') return semanaDe(y, m, dd)
    return Math.floor((m - 1) / 3)
  }
  const llenar = (rows, y, n, Mx = M) => {
    const a = Array(n).fill(0)
    rows.forEach((r) => { if (anioDe(r.fecha) === y) { const k = idxDe(r.fecha, Mx); if (k >= 0 && k < n) a[k] += r.valor } })
    return a
  }
  // último período del bloque previo (para comparar la primera barra con "el período anterior")
  const previoPrimero = (rows) => {
    if (gran === 'mes') return llenar(rows, anio - 1, 12)[11]
    if (gran === 'trimestre' && mes === null) return llenar(rows, anio - 1, 4)[3]
    if (gran === 'semana' && mes === null) return llenar(rows, anio - 1, 54)[semanaDe(anio - 1, 12, 31)]
    if (gran === 'dia') {
      const [yy, mm] = M > 0 ? [anio, M - 1] : [anio - 1, 11]
      const nn = new Date(yy, mm + 1, 0).getDate()
      return llenar(rows, yy, nn, mm)[nn - 1]
    }
    return null
  }

  let serie
  if (gran === 'anio') {
    const deAnio = (rows, y) => sum(rows.filter((r) => anioDe(r.fecha) === y && enMes(r.fecha)), 'valor')
    serie = [anio - 2, anio - 1, anio].map((y) => ({ etq: String(y), Facturado: deAnio(facRows, y), Recibido: deAnio(recRows, y) }))
  } else {
    const n = gran === 'dia' ? new Date(anio, M + 1, 0).getDate() : gran === 'semana' ? 54 : gran === 'trimestre' ? 4 : 12
    const F = llenar(facRows, anio, n), R = llenar(recRows, anio, n)
    let RP
    if (cmp === 'periodo') { const p = previoPrimero(recRows); RP = R.map((_, k) => (k === 0 ? p : R[k - 1])) }
    else RP = llenar(recRows, anio - 1, n)
    const etq = (k) => (gran === 'dia' ? String(k + 1) : gran === 'semana' ? 'S' + (k + 1) : gran === 'trimestre' ? 'T' + (k + 1) : MESES[k])
    serie = Array.from({ length: n }, (_, k) => ({ etq: etq(k), Facturado: F[k], Recibido: R[k], RecibidoP: RP[k] ?? null, hay: !!(F[k] || R[k] || RP[k]) }))
    if (gran === 'semana') {
      let u = -1
      serie.forEach((s, k) => { if (s.hay) u = k })
      serie = serie.slice(0, u + 1)
    }
  }

  // totales del período y contra qué se comparan
  const facPer = ventas.filter((v) => enPer(v.fecha))
  const recPer = ingr.filter((r) => enPer(r.fecha))
  const facturado = sum(facPer, 'total'), recibido = sum(recPer, 'monto')
  let refFac, refRec, refEtq
  if (cmp === 'periodo' && mes !== null) {
    const [yy, mm] = mes > 0 ? [anio, mes - 1] : [anio - 1, 11]
    const enRef = (f) => anioDe(f) === yy && mesDeF(f) === mm
    refFac = sum(ventas.filter((v) => enRef(v.fecha)), 'total'); refRec = sum(ingr.filter((r) => enRef(r.fecha)), 'monto')
    refEtq = MESES[mm] + (mes === 0 ? ' ' + yy : '')
  } else {
    const enRef = (f) => anioDe(f) === anio - 1 && enMes(f)
    refFac = sum(ventas.filter((v) => enRef(v.fecha)), 'total'); refRec = sum(ingr.filter((r) => enRef(r.fecha)), 'monto')
    refEtq = String(anio - 1)
  }

  // cuadre de lo facturado: facturado = cobrado a hoy + pendiente
  let cobradoEsas = 0, pendientePer = 0
  facPer.forEach((v) => { const c = Math.min(v.total, d.cobrado[v.id] || 0); cobradoEsas += c; pendientePer += v.total - c })
  const carteraTotal = ventas.reduce((s, v) => s + Math.max(0, v.total - (d.cobrado[v.id] || 0)), 0)
  const sobrecobro = ventas.reduce((s, v) => s + Math.max(0, (d.cobrado[v.id] || 0) - v.total), 0)

  // de dónde sale lo recibido
  let dePer = 0, deAnt = 0, otros = 0, huerf = 0
  recPer.forEach((r) => {
    if (!r.ventaId) otros += r.monto
    else { const v = d.vById[r.ventaId]; if (!v || v.anulada) huerf += r.monto; else if (enPer(v.fecha)) dePer += r.monto; else deAnt += r.monto }
  })

  // rankings (cada uno ignora su propio filtro para poder elegir otra opción)
  const gc = {}
  const cli = (n) => gc[n] || (gc[n] = { name: n, Facturado: 0, Recibido: 0 })
  d.ven.filter((v) => enPer(v.fecha)).forEach((v) => { cli(v.cliente).Facturado += v.total })
  d.ing.filter((r) => enPer(r.fecha) && (!fCta || r.cuentaNombre === fCta)).forEach((r) => { cli(clienteDeIng(r)).Recibido += r.monto })
  const clientes = Object.values(gc).sort((a, b) => b.Facturado - a.Facturado || b.Recibido - a.Recibido)

  const gcta = {}
  d.ing.filter((r) => enPer(r.fecha) && (!fCli || clienteDeIng(r) === fCli)).forEach((r) => { gcta[r.cuentaNombre] = (gcta[r.cuentaNombre] || 0) + r.monto })
  const cuentas = Object.entries(gcta).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

  const gt = {}
  d.ing.filter((r) => enPer(r.fecha) && (!fCli || clienteDeIng(r) === fCli)).forEach((r) => {
    const tipo = tipoDeCuenta(r.cuenta)
    const o = gt[tipo] || (gt[tipo] = { name: tipo, value: 0, cuentas: {} })
    o.value += r.monto
    o.cuentas[r.cuentaNombre] = (o.cuentas[r.cuentaNombre] || 0) + r.monto
  })
  const tipos = Object.values(gt).map((o) => ({ ...o, cuentas: Object.entries(o.cuentas).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value) })).sort((a, b) => b.value - a.value)

  const gp = {}
  d.items.filter((x) => enPer(x.fecha) && (!fCli || x.cliente === fCli)).forEach((x) => { gp[x.producto] = (gp[x.producto] || 0) + x.valor })
  const productos = Object.entries(gp).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

  const movsTodos = [...recPer].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)).map((r) => {
    const v = r.ventaId ? d.vById[r.ventaId] : null
    return [r.fecha, v ? v.folio : '—', clienteDeIng(r), r.concepto || '—', r.cuentaNombre, r.monto]
  })
  const movs = movsTodos.slice(0, 300)

  const incluir = (lista, sel) => (sel && !lista.includes(sel) ? [sel, ...lista] : lista)
  return {
    serie, F12, R12, facturado, recibido, refFac, refRec, refEtq, cobradoEsas, pendientePer, carteraTotal, sobrecobro,
    dePer, deAnt, otros, huerf, nVentas: facPer.length, clientes, cuentas, productos, movs, movsTodos, tipos,
    clientesOp: incluir(clientes.filter((c) => c.name !== OTROS && c.Facturado > 0).slice(0, 15).map((c) => c.name), fCli),
    cuentasOp: incluir([...new Set(d.ing.map((r) => r.cuentaNombre))], fCta),
    M,
  }
}

let CACHE_ING = null
const vigenteIng = () => CACHE_ING && Date.now() - CACHE_ING.t < VIGENCIA

function useDatosIngresos() {
  const [d, setD] = useState(() => (vigenteIng() ? { ...CACHE_ING.d, cargando: false } : { ing: [], ven: [], items: [], vById: {}, cobrado: {}, error: null, cargando: true }))
  useEffect(() => {
    if (vigenteIng()) return
    let vivo = true
    ;(async () => {
      const q = (t, c) => supabase.from(t).select(c).range(0, 9999)
      const [a, b, c] = await Promise.all([
        q('ingresos', 'id,venta_id,concepto,metodo_pago,monto,fecha,tipo_cuenta'),
        q('ventas', 'id,folio,cliente_nombre,total,estado,creado_en'),
        q('venta_items', 'venta_id,nombre_producto,subtotal'),
      ])
      const error = a.error?.message || b.error?.message || c.error?.message || null
      const datos = { ...armarIngresos(a.data || [], b.data || [], c.data || []), error }
      if (!error) CACHE_ING = { t: Date.now(), d: datos }
      if (vivo) setD({ ...datos, cargando: false })
    })()
    return () => { vivo = false }
  }, [])
  return d
}

function Ingresos({ anio, setAnio, mes, setMes }) {
  const datos = useDatosIngresos()
  const tope = useTope(anio)
  const [gran, setGran] = useState('mes')
  const [cmp, setCmp] = useState('anio')
  const [fCli, setFCli] = useState(null)
  const [fCta, setFCta] = useState(null)
  const k = useMemo(() => calcIngresos(datos, anio, mes, gran, cmp, fCli, fCta), [datos, anio, mes, gran, cmp, fCli, fCta])
  if (datos.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (datos.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer ventas o ingresos: {datos.error}</div>

  const comparar = cmp !== 'no' && gran !== 'anio'
  const porMes = gran === 'mes'
  const etiquetas = k.serie.length <= 12
  const fmtEt = (v) => (v ? compacto(v) : '')
  const ejeX = <XAxis dataKey="etq" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={k.serie.length > 16 ? 'preserveStartEnd' : 0} />
  const nombreRef = cmp === 'periodo' ? 'período anterior' : String(anio - 1)
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const spark = (arr) => arr.map((v) => ({ v }))
  const alternar = (setter, actual) => (d) => { const n = d.name ?? d.payload?.name; setter(actual === n ? null : n) }
  const pctCobrado = k.facturado > 0 ? Math.round((k.cobradoEsas / k.facturado) * 100) : null

  const delta = (actual, previo) => {
    if (cmp === 'no') return [null, null]
    const v = variacion(actual, previo)
    if (v == null) return [`Sin datos de ${k.refEtq}`, null]
    return [`${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toLocaleString('es-CO', { maximumFractionDigits: 1 })}% vs ${k.refEtq}`, v >= 0 ? '#0a7a3d' : C.rojo]
  }
  const [subF, colF] = delta(k.facturado, k.refFac)
  const [subR, colR] = delta(k.recibido, k.refRec)

  const origen = [
    { name: 'De ventas del mismo período', value: k.dePer, fill: C.verde },
    { name: 'Cobros de ventas anteriores', value: k.deAnt, fill: C.azul },
    { name: 'Otros ingresos', value: k.otros, fill: C.naranja },
    { name: 'Cobros de ventas anuladas', value: k.huerf, fill: C.rojo },
  ].filter((o) => o.value > 0)

  const cols = ['Período', 'Facturado', 'Recibido', 'Facturado − recibido', cmp === 'periodo' ? 'Recibido período ant.' : `Recibido ${anio - 1}`]
  const sF = sum(k.serie, 'Facturado'), sR = sum(k.serie, 'Recibido')
  const filas = [
    ...k.serie.map((s) => [s.etq, $(s.Facturado), $(s.Recibido), $(s.Facturado - s.Recibido), comparar && s.RecibidoP != null ? $(s.RecibidoP) : '—']),
    ['Total', $(sF), $(sR), $(sF - sR), comparar ? $(sum(k.serie, 'RecibidoP')) : '—'],
  ]

  const avisos = []
  if (gran === 'dia' && mes === null) avisos.push(`Mostrando los días de ${MESES[k.M]}. Elige un mes para cambiarlo.`)
  if (gran === 'anio') avisos.push(`Comparando los últimos 3 años${mes !== null ? ` (solo ${MESES[mes]})` : ''}.`)
  if (fCta) avisos.push('El filtro de cuenta solo afecta lo recibido; lo facturado no depende de la cuenta.')

  return (
    <DashboardBase
      anio={anio} setAnio={setAnio} mes={mes} setMes={setMes}
      filtros={[
        { titulo: 'Cliente', opciones: k.clientesOp, valor: fCli, onChange: setFCli },
        { titulo: 'Cuenta de cobro', opciones: k.cuentasOp, valor: fCta, onChange: setFCta },
      ]}
      controles={<>
        <Segmentado opciones={GRAN} valor={gran} onChange={setGran} />
        {gran !== 'anio' && <Segmentado opciones={[['anio', `Vs ${anio - 1}`], ['periodo', `Vs ${ANT[gran]}`], ['no', 'Sin comparar']]} valor={cmp} onChange={setCmp} />}
      </>}
      titulo="Ingresos"
      lateral={(fila) => <ResumenLateral anio={anio} mes={mes} fila={fila} extra={[['VENTAS DEL PERIODO', String(k.nVentas), '#E6D9A2', k.nVentas ? `Ticket promedio ${$(k.facturado / k.nVentas)}` : null]]} />}
      exportar={{
        archivo: `ingresos-${anio}-por-${NOMBRE_GRAN[gran]}`,
        hojas: [
          { nombre: `Por ${NOMBRE_GRAN[gran]}`, cols, filas: [...k.serie.map((s) => [s.etq, s.Facturado, s.Recibido, s.Facturado - s.Recibido, comparar ? s.RecibidoP : null]), ['Total', sF, sR, sF - sR, comparar ? sum(k.serie, 'RecibidoP') : null]] },
          { nombre: 'Por tipo de cuenta', cols: ['Tipo de cuenta', 'Cuenta', 'Recibido'], filas: [...k.tipos.flatMap((tp) => tp.cuentas.map((c) => [tp.name, c.name, c.value])), ['Total', '', sum(k.tipos, 'value')]] },
          { nombre: 'Clientes', cols: ['Cliente', 'Facturado', 'Recibido'], filas: k.clientes.map((c) => [c.name, c.Facturado, c.Recibido]) },
          { nombre: 'Productos', cols: ['Producto', 'Facturado'], filas: k.productos.map((p) => [p.name, p.value]) },
          { nombre: 'Movimientos', cols: ['Fecha', 'Factura', 'Cliente', 'Concepto', 'Cuenta', 'Monto'], filas: k.movsTodos },
          ...(tope.r ? [hojaTope(tope)] : []),
        ],
      }}
      kpis={<>
        <Kpi label="Facturado" value={$(k.facturado)} color={C.azul} sub={subF} subColor={colF} serie={spark(k.F12)} ayuda={AYUDA_FACTURADO} />
        <Kpi label="Recibido" value={$(k.recibido)} color={C.verde} sub={subR} subColor={colR} serie={spark(k.R12)} ayuda={AYUDA_RECIBIDO} />
        <Kpi label="Pendiente de lo facturado" value={$(k.pendientePer)} color={C.naranja} sub={pctCobrado == null ? null : `${pctCobrado}% ya cobrado`} subColor={pctCobrado == null ? null : pctCobrado >= 70 ? '#0a7a3d' : '#b36b00'} ayuda={AYUDA_PENDIENTE} />
        <Kpi label="Cartera total por cobrar" value={$(k.carteraTotal)} color="#7F6000" sub="Todas las ventas, a hoy" />
      </>}
      nota={<><AvisoTope anio={anio} />{avisos.length > 0 && <div style={{ fontSize: 12 }}>{avisos.join(' ')}</div>}</>}
    >
      <Panel titulo={`Facturado vs recibido por ${NOMBRE_GRAN[gran]}`} nota={comparar ? `Línea punteada: recibido ${nombreRef}` : porMes ? 'Toca un mes para filtrar' : null}>
        <ComposedChart data={k.serie} margin={{ top: 18, right: 6 }} barGap={3} barCategoryGap="22%">
          {degradados}{rejilla}{ejeX}{ejeY}{tip}
          <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
          {[['Facturado', 'url(#gAzul)'], ['Recibido', 'url(#gVerde)']].map(([key, fill]) => (
            <Bar key={key} dataKey={key} fill={fill} radius={[6, 6, 0, 0]} cursor={porMes ? 'pointer' : 'default'} onClick={(_, i) => porMes && setMes(mes === i ? null : i)}>
              {porMes && k.serie.map((_, i) => <Cell key={i} fillOpacity={atenuar(mes, i)} />)}
              {etiquetas && <LabelList dataKey={key} position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />}
            </Bar>
          ))}
          {comparar && <Line dataKey="RecibidoP" name={`Recibido ${nombreRef}`} type="monotone" stroke={C.naranja} strokeWidth={2.5} strokeDasharray="5 4" dot={false} />}
        </ComposedChart>
      </Panel>

      <Panel titulo="De dónde sale lo recibido" nota={`Total ${$(k.recibido)} en ${periodoTxt}`}>
        <PieChart>
          <Pie data={origen} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="68%" paddingAngle={2}
            label={({ percent }) => (percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : '')} labelLine={false}>
            {origen.map((o, i) => <Cell key={i} fill={o.fill} />)}
          </Pie>
          {tip}
          <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </Panel>

      <Panel titulo="Recibido por cuenta" nota="Efectivo o la cuenta donde entró el dinero · toca una porción para filtrar">
        <PieChart>
          <Pie data={k.cuentas} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="68%" paddingAngle={2} cursor="pointer" onClick={alternar(setFCta, fCta)}
            label={({ percent }) => (percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : '')} labelLine={false}>
            {k.cuentas.map((c, i) => <Cell key={i} fill={PIE[i % PIE.length]} fillOpacity={atenuar(fCta, c.name)} />)}
          </Pie>
          {tip}
          <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </Panel>

      <div className="pbi-panel" style={{ ...caja, minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: 14.5 }}>Ingresos por tipo de cuenta</div>
        <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>{periodoTxt} · efectivo, cuentas bancarias y billeteras</div>
        {k.tipos.length === 0
          ? <div style={{ fontSize: 13 }}>No hay ingresos en este período.</div>
          : k.tipos.map((tp) => {
              const totalT = sum(k.tipos, 'value'), p = totalT > 0 ? (tp.value / totalT) * 100 : 0, color = COLOR_TIPO[tp.name] || '#A5A5A5'
              return (
                <div key={tp.name} style={{ padding: '8px 0', borderBottom: '1px dashed #E3D79A' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: color, display: 'inline-block' }} />
                    <span style={{ fontWeight: 800, flex: 1 }}>{tp.name}</span>
                    <span style={{ fontWeight: 900, fontSize: 16 }}>{$(tp.value)}</span>
                    <span style={{ fontWeight: 700, color: '#6b6652', minWidth: 42, textAlign: 'right' }}>{p.toFixed(0)}%</span>
                  </div>
                  <div style={{ height: 7, borderRadius: 4, background: '#eadfa9', margin: '5px 0' }}><div style={{ width: p + '%', height: '100%', borderRadius: 4, background: color }} /></div>
                  {tp.cuentas.map((c) => <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#6b6652', paddingLeft: 18 }}><span>{c.name}</span><span>{$(c.value)}</span></div>)}
                </div>
              )
            })}
      </div>

      <TopeCuentas anio={anio} />

      <Panel titulo="Clientes: facturado vs recibido" nota="Toca un cliente para filtrar">
        <BarChart data={k.clientes.slice(0, 8)} layout="vertical" margin={{ right: 50 }} barGap={2}>
          {degradados}
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
          {tip}
          <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
          {[['Facturado', 'url(#gAzul)'], ['Recibido', 'url(#gVerde)']].map(([key, fill]) => (
            <Bar key={key} dataKey={key} fill={fill} radius={[0, 6, 6, 0]} cursor="pointer" onClick={alternar(setFCli, fCli)}>
              {k.clientes.slice(0, 8).map((c, i) => <Cell key={i} fillOpacity={atenuar(fCli, c.name)} />)}
              <LabelList dataKey={key} position="right" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />
            </Bar>
          ))}
        </BarChart>
      </Panel>

      <Panel titulo="Facturado por producto" nota="Valor vendido por producto (no incluye cuánto se ha cobrado de cada uno)">
        <BarChart data={k.productos.slice(0, 8)} layout="vertical" margin={{ right: 56 }}>
          {degradados}
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
          {tip}
          <Bar dataKey="value" name="Facturado" fill="url(#gAzul)" radius={[0, 6, 6, 0]}>
            <LabelList dataKey="value" position="right" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />
          </Bar>
        </BarChart>
      </Panel>

      <Detalle titulo={`Cuadre de lo facturado y lo recibido · ${periodoTxt}`}>
        <div style={{ fontSize: 12.5, fontWeight: 800, margin: '2px 0 4px' }}>Lo facturado en el período</div>
        <Tabla cols={['Concepto', 'Valor']} filas={[['Facturado', $(k.facturado)], ['(−) Cobrado a hoy de esas ventas', $(k.cobradoEsas)], ['(=) Pendiente por cobrar', $(k.pendientePer)]]} />
        <div style={{ fontSize: 12.5, fontWeight: 800, margin: '12px 0 4px' }}>Lo recibido en el período</div>
        <Tabla cols={['Concepto', 'Valor']} filas={[
          ['De ventas del mismo período', $(k.dePer)], ['Cobros de ventas anteriores', $(k.deAnt)], ['Otros ingresos', $(k.otros)],
          ...(k.huerf > 0 ? [['Cobros de ventas anuladas o eliminadas', $(k.huerf)]] : []),
          ['Total', $(k.recibido)],
        ]} />
        {k.sobrecobro > 0 && <div style={{ fontSize: 12, marginTop: 8, color: C.rojo, fontWeight: 700 }}>Revisa: hay {$(k.sobrecobro)} cobrados de más frente al valor de sus facturas.</div>}
        <div style={{ fontSize: 11.5, marginTop: 8, color: '#6b6652' }}>Una venta a crédito cuenta como facturada el día de la venta, pero solo es ingreso cuando se cobra. Por eso, en un mes se puede recibir más o menos de lo que se facturó.</div>
      </Detalle>

      <MovimientoPorCuenta anio={anio} mes={mes} setMes={setMes} />

      <Detalle titulo={`Detalle por ${NOMBRE_GRAN[gran]} · ${anio}`} alto={380} ancho>
        <Tabla cols={cols} filas={filas} />
      </Detalle>

      <Detalle titulo={`Movimientos de ingreso · ${periodoTxt}${k.movs.length >= 300 ? ' (los 300 más recientes)' : ''}`} alto={380} ancho>
        {k.movs.length === 0
          ? <div style={{ fontSize: 13 }}>No hay ingresos registrados en este período.</div>
          : <Tabla cols={['Fecha', 'Factura', 'Cliente', 'Concepto', 'Cuenta', 'Monto']} filas={k.movs.map((m) => [m[0], m[1], m[2], m[3], m[4], $(m[5])])} izq={[1, 2, 3, 4]} />}
      </Detalle>
    </DashboardBase>
  )
}

/* ---------- SECCIÓN: Cartera (cuentas por cobrar) ---------- */
// Cartera NO usa la barra lateral de los otros reportes: es una foto de hoy, con su propio orden:
// resumen grande arriba, tarjetas por antigüedad que filtran, clientes, calendario de cobro y detalle.
export const BUCKETS = [
  { k: 'por', nombre: 'Por vencer', corto: 'Al día', color: '#2E9E5B' },
  { k: 'b1', nombre: '1 a 30 días vencida', corto: '1–30 d', color: '#E6A800' },
  { k: 'b2', nombre: '31 a 60 días vencida', corto: '31–60 d', color: '#ED7D31' },
  { k: 'b3', nombre: '61 a 90 días vencida', corto: '61–90 d', color: '#E5252A' },
  { k: 'b4', nombre: 'Más de 90 días', corto: '+90 d', color: '#8B1A1A' },
]
export const bucketDe = (diasVenc) => (diasVenc <= 0 ? 'por' : diasVenc <= 30 ? 'b1' : diasVenc <= 60 ? 'b2' : diasVenc <= 90 ? 'b3' : 'b4')
export const diasEntre = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5)
export const sumarDias = (f, n) => new Date(Date.parse(f + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export const ddmm = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

// Las facturas no traen fecha de vencimiento: si falta, se estima con el plazo de crédito elegido (fecha de la factura + plazo).
function calcCartera(filas, cobros, plazo, ventana, fBucket, fCli, busca) {
  const hoy = diaBogota(new Date().toISOString())
  const abiertas = filas.filter((f) => f.saldo >= 1).map((f) => {
    const vence = f.venceReal || sumarDias(f.fecha, plazo)
    const diasVenc = diasEntre(hoy, vence)
    return { ...f, vence, estimado: !f.venceReal, diasVenc, diasFactura: diasEntre(hoy, f.fecha), bucket: bucketDe(diasVenc) }
  })
  const q = String(busca || '').trim().toLowerCase()
  const okBusca = (f) => !q || (f.cliente + ' ' + f.folio).toLowerCase().includes(q)
  const totalSaldo = sum(abiertas, 'saldo')
  const porBucket = BUCKETS.map((b) => { const r = abiertas.filter((f) => f.bucket === b.k); return { ...b, n: r.length, saldo: sum(r, 'saldo') } })
  const vencida = sum(abiertas.filter((f) => f.diasVenc > 0), 'saldo')
  const totFact = sum(filas, 'total'), totCobr = sum(filas, 'cobrado')

  // clientes por antigüedad (no se filtra por cliente, para poder elegir otro)
  const gc = {}
  abiertas.filter((f) => (!fBucket || f.bucket === fBucket) && okBusca(f)).forEach((f) => {
    const o = gc[f.cliente] || (gc[f.cliente] = { name: f.cliente, total: 0, n: 0, vencida: 0 })
    o.total += f.saldo; o.n += 1; if (f.diasVenc > 0) o.vencida += f.saldo
    o[f.bucket] = (o[f.bucket] || 0) + f.saldo
  })
  const clientes = Object.values(gc).sort((a, b) => b.total - a.total)

  const vis = abiertas.filter((f) => (!fBucket || f.bucket === fBucket) && (!fCli || f.cliente === fCli) && okBusca(f)).sort((a, b) => b.saldo - a.saldo)
  const vencidasTop = abiertas.filter((f) => f.diasVenc > 0).sort((a, b) => b.diasVenc - a.diasVenc).slice(0, 6)
  const proximos = abiertas.filter((f) => f.diasVenc <= 0 && f.diasVenc >= -15).sort((a, b) => (a.vence < b.vence ? -1 : 1)).slice(0, 8)
  // ---- indicadores de cobro ----
  const [yy, mm, dd] = hoy.split('-').map(Number)
  const ids = new Set(filas.map((f) => f.id)) // la vista solo trae ventas a crédito
  const cobCred = cobros.filter((c) => ids.has(c.ventaId))
  const mesActual = `${yy}-${String(mm).padStart(2, '0')}`
  const mesAnt = mm === 1 ? `${yy - 1}-12` : `${yy}-${String(mm - 1).padStart(2, '0')}`
  const recaudoMes = sum(cobCred.filter((c) => c.fecha.slice(0, 7) === mesActual), 'monto')
  const recaudoMesAnt = sum(cobCred.filter((c) => c.fecha.slice(0, 7) === mesAnt && Number(c.fecha.slice(8, 10)) <= dd), 'monto') // mismo tramo de días
  const ventasVentana = sum(filas.filter((f) => { const n = diasEntre(hoy, f.fecha); return n >= 0 && n <= ventana }), 'total')
  const dow = new Date(hoy + 'T00:00:00Z').getUTCDay()
  const finSemana = sumarDias(hoy, (7 - dow) % 7) // hasta el domingo
  const finMes = iso(yy, mm, 0)
  const resumen = (hasta) => { const r = abiertas.filter((f) => f.vence >= hoy && f.vence <= hasta); return { saldo: sum(r, 'saldo'), n: r.length, hasta } }
  const ind = {
    recaudoMes, recaudoMesAnt, ventasVentana,
    dso: ventasVentana > 0 ? (totalSaldo / ventasVentana) * ventana : null,
    rotacion: totalSaldo > 0 ? ventasVentana / totalSaldo : null,
    morosidad: totalSaldo > 0 ? (vencida / totalSaldo) * 100 : null,
    semana: resumen(finSemana), mes: resumen(finMes),
  }
  // proyección: cuánto vence en cada semana (8 semanas), lo ya vencido y lo que vence después
  const proy = []
  let desde = hoy, hasta = finSemana
  for (let i = 0; i < 8; i++) {
    const r = abiertas.filter((f) => f.vence >= desde && f.vence <= hasta)
    proy.push({ name: i === 0 ? 'Esta semana' : ddmm(desde), rango: `${ddmm(desde)} al ${ddmm(hasta)}`, value: sum(r, 'saldo'), n: r.length, color: '#2E75B6' })
    desde = sumarDias(hasta, 1); hasta = sumarDias(desde, 6)
  }
  const vencidoYa = abiertas.filter((f) => f.vence < hoy), despues = abiertas.filter((f) => f.vence >= desde)
  proy.unshift({ name: 'Vencido', rango: 'Ya venció: por gestionar', value: sum(vencidoYa, 'saldo'), n: vencidoYa.length, color: '#E5252A' })
  proy.push({ name: 'Después', rango: `Desde el ${ddmm(desde)}`, value: sum(despues, 'saldo'), n: despues.length, color: '#A5A5A5' })
  const p60 = abiertas.filter((f) => f.vence >= hoy && f.vence <= sumarDias(hoy, 60))
  ind.proximos60 = { saldo: sum(p60, 'saldo'), n: p60.length }
  return {
    hoy, abiertas, vis, totalSaldo, porBucket, vencida, alDia: totalSaldo - vencida, proy,
    nAbiertas: abiertas.length, nClientes: new Set(abiertas.map((f) => f.cliente)).size,
    recuperacion: totFact > 0 ? (totCobr / totFact) * 100 : null, totFact, totCobr, abonosAbiertas: sum(abiertas, 'cobrado'),
    hayEstimadas: abiertas.some((f) => f.estimado), clientes, vencidasTop, proximos, ind,
  }
}

let CACHE_CXC = null
let EN_CURSO_CXC = null
function cargarCxc() {
  if (CACHE_CXC && Date.now() - CACHE_CXC.t < VIGENCIA) return Promise.resolve(CACHE_CXC.d)
  if (!EN_CURSO_CXC) {
    EN_CURSO_CXC = (async () => {
      const [r, ri] = await Promise.all([
        supabase.from('vista_cuentas_por_cobrar').select('venta_id,folio,cliente_nombre,vendedor,fecha_vencimiento,creado_en,total,total_cobrado,saldo,estado_pago').range(0, 9999),
        supabase.from('ingresos').select('venta_id,monto,fecha').not('venta_id', 'is', null).range(0, 9999),
      ])
      const d = {
        error: r.error ? r.error.message : null,
        errorCobros: ri.error ? ri.error.message : null,
        cobros: ri.error ? [] : (ri.data || []).map((x) => ({ ventaId: x.venta_id, monto: Number(x.monto) || 0, fecha: soloDia(x.fecha) })),
        filas: (r.data || []).map((x) => ({
          id: x.venta_id, folio: x.folio || '', cliente: String(x.cliente_nombre || 'Sin cliente').trim(), vendedor: x.vendedor || '',
          fecha: diaBogota(x.creado_en), venceReal: x.fecha_vencimiento ? String(x.fecha_vencimiento).slice(0, 10) : null,
          total: Number(x.total) || 0, cobrado: Number(x.total_cobrado) || 0, saldo: Number(x.saldo) || 0, estado: x.estado_pago || '',
        })),
      }
      if (!d.error) CACHE_CXC = { t: Date.now(), d }
      return d
    })().finally(() => { EN_CURSO_CXC = null })
  }
  return EN_CURSO_CXC
}
function useDatosCartera() {
  const [d, setD] = useState(() => (CACHE_CXC ? { ...CACHE_CXC.d, cargando: false } : { filas: [], cobros: [], error: null, errorCobros: null, cargando: true }))
  useEffect(() => {
    let vivo = true
    cargarCxc().then((x) => { if (vivo) setD({ ...x, cargando: false }) })
    return () => { vivo = false }
  }, [])
  return d
}

function Cartera() {
  const d = useDatosCartera()
  const [plazo, setPlazo] = useState(30)
  const [ventana, setVentana] = useState(30)
  const [fBucket, setFBucket] = useState(null)
  const [fCli, setFCli] = useState(null)
  const [busca, setBusca] = useState('')
  const k = useMemo(() => calcCartera(d.filas, d.cobros, plazo, ventana, fBucket, fCli, busca), [d, plazo, ventana, fBucket, fCli, busca])
  if (d.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando cartera…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer la cartera: {d.error}</div>

  const pctVenc = k.totalSaldo > 0 ? (k.vencida / k.totalSaldo) * 100 : 0
  const pctRec = k.recuperacion == null ? 0 : Math.min(100, k.recuperacion)
  const colorRec = pctRec >= 70 ? C.verde : pctRec >= 40 ? '#E6A800' : C.rojo
  const nombreBucket = (key) => BUCKETS.find((b) => b.k === key)
  const hayFiltro = fBucket || fCli || busca
  const alternar = (setter, actual) => (e) => { const n = e.name ?? e.payload?.name; setter(actual === n ? null : n) }
  const textoDias = (f) => (f.diasVenc > 0 ? `vencida ${f.diasVenc} d` : f.diasVenc === 0 ? 'vence hoy' : `en ${-f.diasVenc} d`)
  const subtitulo = `Ahumados M&Y · Cartera a ${k.hoy.split('-').reverse().join('/')} · Plazo de crédito estimado: ${plazo} días${hayFiltro ? ' · con filtros' : ''}`

  const ind = k.ind
  const num1 = (x) => x.toLocaleString('es-CO', { maximumFractionDigits: 1 })
  const varMes = variacion(ind.recaudoMes, ind.recaudoMesAnt)
  const colorMor = ind.morosidad == null ? '#7F6000' : ind.morosidad <= 10 ? '#2E9E5B' : ind.morosidad <= 25 ? '#E6A800' : C.rojo
  const nota = k.hayEstimadas ? ` Los vencimientos se estiman con el plazo de ${plazo} días porque las facturas no tienen fecha de vencimiento.` : ''
  const indicadores = [
    { titulo: 'Recaudo del mes', valor: d.errorCobros ? '—' : $(ind.recaudoMes), color: C.verde,
      sub: d.errorCobros ? 'No se pudo leer' : varMes == null ? 'Sin datos del mes anterior' : `${varMes >= 0 ? '▲' : '▼'} ${num1(Math.abs(varMes))}% vs mes anterior`,
      subColor: d.errorCobros || varMes == null ? null : varMes >= 0 ? '#0a7a3d' : C.rojo,
      ayuda: 'Dinero cobrado este mes de ventas a crédito (abonos y pagos). Se compara con el mismo tramo de días del mes anterior.' },
    { titulo: 'Proyección de recaudo · esta semana', valor: $(ind.semana.saldo), color: C.azul, sub: `${ind.semana.n} factura${ind.semana.n === 1 ? '' : 's'} · hasta el ${ddmm(ind.semana.hasta)}`,
      ayuda: 'Facturas que vencen desde hoy hasta el domingo: lo que debería entrar esta semana si los clientes pagan a tiempo. No incluye lo que ya está vencido.' + nota },
    { titulo: 'Proyección de recaudo · este mes', valor: $(ind.mes.saldo), color: C.azul, sub: `${ind.mes.n} factura${ind.mes.n === 1 ? '' : 's'} · hasta el ${ddmm(ind.mes.hasta)}`,
      ayuda: 'Facturas que vencen desde hoy hasta fin de mes. No incluye lo que ya está vencido, que conviene gestionar aparte.' + nota },
    { titulo: 'Días promedio de cartera', valor: ind.dso == null ? '—' : `${Math.round(ind.dso)} días`, color: C.naranja, sub: `Ventas a crédito de ${ventana} días: ${compacto(ind.ventasVentana)}`,
      ayuda: `Cuántos días tarda en cobrarse la cartera, en promedio: cartera por cobrar ÷ ventas a crédito de los últimos ${ventana} días × ${ventana}. Menos días es mejor. Si hay cartera de antes del sistema, el número sube.` },
    { titulo: 'Rotación de cartera', valor: ind.rotacion == null ? '—' : `${num1(ind.rotacion)} veces`, color: '#7F6000', sub: `En ${ventana} días: ventas ÷ cartera`,
      ayuda: `Cuántas veces se renueva la cartera en ${ventana} días: ventas a crédito ÷ cartera por cobrar. Más alta significa que la cartera se convierte en efectivo más rápido.` },
    { titulo: 'Índice de morosidad', valor: ind.morosidad == null ? '—' : `${num1(ind.morosidad)} %`, color: colorMor, sub: `${compacto(k.vencida)} vencidos`, subColor: colorMor,
      ayuda: `Qué parte de la cartera ya está vencida: cartera vencida ÷ cartera total. Como referencia, menos de 10 % es sano y más de 25 % es una alerta.${nota}` },
  ]
  const exportar = () => descargarXLSX(`cartera-por-cobrar-${k.hoy}`, [
    { nombre: 'Facturas por cobrar', titulo: 'Cartera por cobrar · Facturas', subtitulo,
      cols: ['Folio', 'Cliente', 'Fecha factura', 'Vence', 'Días vencida', 'Total', 'Cobrado', 'Saldo', 'Antigüedad'],
      tipos: ['texto', 'texto', 'texto', 'texto', 'numero', 'moneda', 'moneda', 'moneda', 'texto'],
      filas: [...k.vis.map((f) => [f.folio, f.cliente, f.fecha, f.vence + (f.estimado ? ' (est.)' : ''), Math.max(0, f.diasVenc), f.total, f.cobrado, f.saldo, nombreBucket(f.bucket).corto]), ['Total', '', '', '', null, sum(k.vis, 'total'), sum(k.vis, 'cobrado'), sum(k.vis, 'saldo'), '']] },
    { nombre: 'Por antigüedad', titulo: 'Cartera por cobrar · Antigüedad', subtitulo, cols: ['Antigüedad', 'Facturas', 'Saldo', '% de la cartera'], tipos: ['texto', 'numero', 'moneda', 'texto'],
      filas: [...k.porBucket.map((b) => [b.nombre, b.n, b.saldo, k.totalSaldo > 0 ? (b.saldo / k.totalSaldo * 100).toFixed(1) + '%' : '0%']), ['Total', k.nAbiertas, k.totalSaldo, '100%']] },
    { nombre: 'Por cliente', titulo: 'Cartera por cobrar · Clientes', subtitulo, cols: ['Cliente', 'Facturas', 'Saldo', 'Vencido'], tipos: ['texto', 'numero', 'moneda', 'moneda'],
      filas: [...k.clientes.map((c) => [c.name, c.n, c.total, c.vencida]), ['Total', sum(k.clientes, 'n'), sum(k.clientes, 'total'), sum(k.clientes, 'vencida')]] },
    { nombre: 'Proyección', titulo: 'Cartera por cobrar · Proyección de recaudo', subtitulo, cols: ['Período', 'Fechas', 'Facturas', 'Por recaudar'], tipos: ['texto', 'texto', 'numero', 'moneda'],
      filas: [...k.proy.map((p) => [p.name, p.rango, p.n, p.value]), ['Total', '', sum(k.proy, 'n'), sum(k.proy, 'value')]] },
    { nombre: 'Indicadores', titulo: 'Cartera por cobrar · Indicadores de cobro', subtitulo, cols: ['Indicador', 'Valor', 'Qué significa'], tipos: ['texto', 'texto', 'texto'],
      filas: indicadores.map((x) => [x.titulo, x.valor, x.ayuda]) },
  ])

  const tarjeta = { ...caja, minWidth: 0 }
  const fila = { display: 'grid', gap: 14, alignItems: 'stretch' }
  const filaCal = (f, tono) => (
    <div key={f.id} onClick={() => setFCli(fCli === f.cliente ? null : f.cliente)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderBottom: '1px dashed #E3D79A', cursor: 'pointer' }}>
      <div style={{ minWidth: 58, textAlign: 'center', borderRadius: 10, padding: '4px 6px', background: tono, color: '#fff', fontWeight: 900, fontSize: 12, lineHeight: 1.2 }}>
        {ddmm(f.vence)}<div style={{ fontWeight: 700, fontSize: 9.5 }}>{textoDias(f)}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.cliente}</div>
        <div style={{ fontSize: 11.5, color: '#6b6652' }}>{f.folio}</div>
      </div>
      <div style={{ fontWeight: 900, fontSize: 13 }}>{compacto(f.saldo)}</div>
    </div>
  )

  return (
    <div className="pbi-main" style={{ display: 'grid', gap: 14 }}>
      <style>{CSS_IMPRESION}</style>
      <div className="solo-print" style={{ display: 'none' }}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Ahumados M&Y · Cartera por cobrar</div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>{subtitulo}</div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700 }}>
          Cartera a hoy ({k.hoy.split('-').reverse().join('/')})
          {hayFiltro && <button onClick={() => { setFBucket(null); setFCli(null); setBusca('') }} style={{ ...botonAccion, marginLeft: 10, background: C.marca, color: '#fff', border: 'none' }}>Quitar filtros ✕</button>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={exportar} style={botonAccion}>⬇ Excel (.xlsx)</button>
          <button onClick={imprimirPagina} style={botonAccion}>🖨 Imprimir / PDF</button>
        </div>
      </div>

      {/* 1. Resumen grande */}
      <div className="cartera-fila" style={{ ...fila, gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
        <div style={{ borderRadius: 18, padding: '18px 20px', color: '#fff', background: 'linear-gradient(135deg, #B22222 0%, #7A1414 100%)', boxShadow: sombraSuave }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, opacity: 0.85 }}>CARTERA POR COBRAR</div>
          <div style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.1 }}>{$(k.totalSaldo)}</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>{k.nAbiertas} facturas abiertas · {k.nClientes} clientes</div>
          <div style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', marginTop: 14, background: 'rgba(255,255,255,.25)' }}>
            <div style={{ width: (100 - pctVenc) + '%', background: '#6BD08F' }} />
            <div style={{ width: pctVenc + '%', background: '#FFB4A8' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 6, fontWeight: 700 }}>
            <span>Al día {$(k.alDia)}</span><span>Vencida {$(k.vencida)} ({pctVenc.toFixed(0)}%)</span>
          </div>
        </div>

        <div style={{ ...tarjeta, textAlign: 'center' }}>
          <div style={{ fontWeight: 900, fontSize: 14.5, textAlign: 'left' }}>Recuperación de cartera</div>
          <div className="pbi-chart" style={{ position: 'relative', height: 130 }}>
            <ResponsiveContainer>
              <RadialBarChart cx="50%" cy="88%" innerRadius="115%" outerRadius="165%" data={[{ name: 'Recuperado', value: pctRec, fill: colorRec }]} startAngle={180} endAngle={0}>
                <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                <RadialBar dataKey="value" background={{ fill: '#eadfa9' }} cornerRadius={10} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, fontSize: 30, fontWeight: 900, color: colorRec, lineHeight: 1 }}>{k.recuperacion == null ? '—' : k.recuperacion.toLocaleString('es-CO', { maximumFractionDigits: 0 }) + '%'}</div>
          </div>
          <div style={{ fontSize: 12, color: '#6b6652', marginTop: 4 }}>Cobrado {$(k.totCobr)} de {$(k.totFact)} vendido a crédito</div>
        </div>

        <div style={tarjeta}>
          <div style={{ fontWeight: 900, fontSize: 14.5 }}>Abonos y plazo</div>
          <div style={{ fontSize: 12, color: '#6b6652', marginTop: 4 }}>Abonos ya recibidos en facturas que siguen abiertas</div>
          <div style={{ fontSize: 24, fontWeight: 900 }}>{$(k.abonosAbiertas)}</div>
          <div style={{ fontSize: 12, fontWeight: 800, margin: '10px 0 4px' }}>Plazo de crédito</div>
          <Segmentado opciones={[[15, '15 d'], [30, '30 d'], [45, '45 d'], [60, '60 d']]} valor={plazo} onChange={setPlazo} />
          {k.hayEstimadas && <div style={{ fontSize: 11, color: '#6b6652', marginTop: 6, lineHeight: 1.35 }}>Las facturas no tienen fecha de vencimiento registrada, así que se estima como fecha de la factura + {plazo} días.</div>}
        </div>
      </div>

      {/* 2. Antigüedad: tarjetas que filtran */}
      <div className="cartera-fila" style={{ ...fila, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {k.porBucket.map((b) => {
          const on = fBucket === b.k
          const p = k.totalSaldo > 0 ? (b.saldo / k.totalSaldo) * 100 : 0
          return (
            <div key={b.k} onClick={() => setFBucket(on ? null : b.k)} style={{ ...tarjeta, cursor: 'pointer', borderTop: `6px solid ${b.color}`, opacity: fBucket && !on ? 0.45 : 1, outline: on ? `2px solid ${b.color}` : 'none' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#6b6652' }}>{b.nombre}</div>
              <div style={{ fontSize: 24, fontWeight: 900 }}>{compacto(b.saldo)}</div>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{b.n} factura{b.n === 1 ? '' : 's'} · {p.toFixed(0)}%</div>
              <div style={{ height: 6, borderRadius: 3, background: '#eadfa9', marginTop: 6 }}><div style={{ width: p + '%', height: '100%', borderRadius: 3, background: b.color }} /></div>
            </div>
          )
        })}
      </div>

      {/* 3. Clientes con sus indicadores debajo, y calendario de cobro */}
      <div className="cartera-fila" style={{ ...fila, alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
        <div style={{ display: 'grid', gap: 14, alignContent: 'start', minWidth: 0 }}>
        <Panel titulo="Quién debe más, por antigüedad" nota="Toca un cliente para filtrar el detalle" alto={Math.max(260, Math.min(10, k.clientes.length) * 34 + 60)}>
          <BarChart data={k.clientes.slice(0, 10)} layout="vertical" margin={{ right: 16 }}>
            {rejilla}
            <XAxis type="number" tickFormatter={compacto} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
            {tip}
            {BUCKETS.map((b, i) => (
              <Bar key={b.k} dataKey={b.k} name={b.corto} stackId="a" fill={b.color} radius={i === BUCKETS.length - 1 ? [0, 6, 6, 0] : 0} cursor="pointer" onClick={alternar(setFCli, fCli)} />
            ))}
            <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
          </BarChart>
        </Panel>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <div style={{ fontWeight: 900, fontSize: 14.5 }}>Indicadores de cobro</div>
              <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                Ventas de los últimos <Segmentado opciones={[[30, '30 d'], [60, '60 d'], [90, '90 d']]} valor={ventana} onChange={setVentana} />
              </div>
            </div>
            <div className="cartera-indicadores" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              {indicadores.map((x) => <Kpi key={x.titulo} label={x.titulo} value={x.valor} color={x.color} sub={x.sub} subColor={x.subColor} ayuda={x.ayuda} />)}
            </div>
          </div>
        </div>

        <div style={tarjeta}>
          <div style={{ fontWeight: 900, fontSize: 14.5 }}>Calendario de cobro</div>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 6 }}>Lo más urgente primero · toca una fila para filtrar por cliente</div>
          <div style={{ fontSize: 12, fontWeight: 800, color: C.rojo, margin: '6px 0 2px' }}>Ya vencidas (las más antiguas)</div>
          {k.vencidasTop.length === 0 ? <div style={{ fontSize: 12.5 }}>No hay facturas vencidas con este plazo.</div> : k.vencidasTop.map((f) => filaCal(f, nombreBucket(f.bucket).color))}
          <div style={{ fontSize: 12, fontWeight: 800, color: '#2E9E5B', margin: '12px 0 2px' }}>Vencen en los próximos 15 días</div>
          {k.proximos.length === 0 ? <div style={{ fontSize: 12.5 }}>No hay vencimientos en los próximos 15 días.</div> : k.proximos.map((f) => filaCal(f, '#2E9E5B'))}
        </div>
      </div>

      {/* 4. Proyección de recaudo */}
      <div className="cartera-fila" style={{ ...fila, alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
        <Panel titulo="Proyección de recaudo: cuándo se espera cobrar" nota="Lo que vence en cada semana, según la fecha de vencimiento de cada factura" alto={280}>
          <BarChart data={k.proy} margin={{ top: 18, right: 6 }} barCategoryGap="20%">
            {rejilla}<XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}{tip}
            <Bar dataKey="value" name="Por recaudar" radius={[6, 6, 0, 0]}>
              {k.proy.map((p, i) => <Cell key={i} fill={p.color} />)}
              <LabelList dataKey="value" position="top" formatter={(v) => (v ? compacto(v) : '')} style={{ fontSize: 10, fontWeight: 700 }} />
            </Bar>
          </BarChart>
        </Panel>
        <div style={tarjeta}>
          <div style={{ fontWeight: 900, fontSize: 14.5, marginBottom: 6 }}>Cuánto entra y cuándo</div>
          {[
            ['Vencido por gestionar', k.vencida, k.proy[0].n, C.rojo],
            ['Esta semana', k.ind.semana.saldo, k.ind.semana.n, '#2E75B6'],
            ['Este mes', k.ind.mes.saldo, k.ind.mes.n, '#2E75B6'],
            ['Próximos 60 días', k.ind.proximos60.saldo, k.ind.proximos60.n, '#2E75B6'],
          ].map(([nombre, valor, n, color]) => (
            <div key={nombre} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px dashed #E3D79A' }}>
              <div style={{ width: 8, alignSelf: 'stretch', borderRadius: 4, background: color }} />
              <div style={{ flex: 1 }}><div style={{ fontWeight: 800, fontSize: 13 }}>{nombre}</div><div style={{ fontSize: 11.5, color: '#6b6652' }}>{n} factura{n === 1 ? '' : 's'}</div></div>
              <div style={{ fontWeight: 900, fontSize: 17 }}>{$(valor)}</div>
            </div>
          ))}
          <div style={{ fontSize: 11, color: '#6b6652', marginTop: 8, lineHeight: 1.4 }}>Es una proyección según las fechas de vencimiento: los clientes pueden pagar antes o después.{k.hayEstimadas ? ` Los vencimientos se estiman con el plazo de ${plazo} días porque las facturas no traen fecha de vencimiento.` : ''}</div>
        </div>
      </div>

      {/* 5. Detalle */}
      <Detalle titulo={`Facturas por cobrar${hayFiltro ? ' (filtradas)' : ''} · ${k.vis.length} · ${$(sum(k.vis, 'saldo'))}`} alto={420} ancho>
        <div className="no-print" style={{ marginBottom: 8 }}>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente o folio…" style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cdbf7a', width: 260, maxWidth: '100%' }} />
        </div>
        {k.vis.length === 0
          ? <div style={{ fontSize: 13 }}>No hay facturas con estos filtros.</div>
          : <Tabla cols={['Folio', 'Cliente', 'Factura', 'Vence', 'Estado', 'Total', 'Cobrado', 'Saldo']}
              filas={[...k.vis.map((f) => [f.folio, f.cliente, ddmm(f.fecha), ddmm(f.vence) + (f.estimado ? '*' : ''), `${nombreBucket(f.bucket).corto} · ${textoDias(f)}`, $(f.total), $(f.cobrado), $(f.saldo)]),
                ['Total', '', '', '', '', $(sum(k.vis, 'total')), $(sum(k.vis, 'cobrado')), $(sum(k.vis, 'saldo'))]]}
              izq={[1, 2, 3, 4]} />}
        {k.hayEstimadas && <div style={{ fontSize: 11, marginTop: 6, color: '#6b6652' }}>* Fecha de vencimiento estimada con el plazo de {plazo} días.</div>}
      </Detalle>
    </div>
  )
}

/* ---------- SECCIÓN: Cuentas por pagar ---------- */
// Orden propio (distinto a Cartera): cinta de indicadores arriba, a la izquierda la lista de proveedores que filtra,
// a la derecha los compromisos de pago, lo comprado vs pagado y el detalle.
// Las compras no traen fecha de vencimiento: se estima como fecha de la compra + el plazo que elijas.
function calcCxp(filas, pagos, plazo, ventana, fBucket, fProv, busca) {
  const hoy = diaBogota(new Date().toISOString())
  const abiertas = filas.filter((f) => f.saldo >= 1).map((f) => {
    const vence = sumarDias(f.fecha, plazo)
    const diasVenc = diasEntre(hoy, vence)
    return { ...f, vence, diasVenc, bucket: bucketDe(diasVenc) }
  })
  const q = String(busca || '').trim().toLowerCase()
  const okBusca = (f) => !q || (f.proveedor + ' ' + f.folio + ' ' + f.factura).toLowerCase().includes(q)
  const totalSaldo = sum(abiertas, 'saldo')
  const vencida = sum(abiertas.filter((f) => f.diasVenc > 0), 'saldo')
  const porBucket = BUCKETS.map((b) => { const r = abiertas.filter((f) => f.bucket === b.k); return { ...b, n: r.length, saldo: sum(r, 'saldo') } })
  const totCompra = sum(filas, 'total'), totPagado = sum(filas, 'pagado')

  const [yy, mm, dd] = hoy.split('-').map(Number)
  const clave = (y, m1) => `${y}-${String(m1).padStart(2, '0')}`
  const mesAnt = mm === 1 ? clave(yy - 1, 12) : clave(yy, mm - 1)
  const pagosMes = sum(pagos.filter((p) => p.fecha.slice(0, 7) === clave(yy, mm)), 'monto')
  const pagosMesAnt = sum(pagos.filter((p) => p.fecha.slice(0, 7) === mesAnt && Number(p.fecha.slice(8, 10)) <= dd), 'monto') // mismo tramo de días
  const comprasVentana = sum(filas.filter((f) => { const n = diasEntre(hoy, f.fecha); return n >= 0 && n <= ventana }), 'total')

  // proveedores (la lista no se filtra por proveedor, para poder elegir otro)
  const gp = {}
  abiertas.filter((f) => (!fBucket || f.bucket === fBucket) && okBusca(f)).forEach((f) => {
    const o = gp[f.proveedor] || (gp[f.proveedor] = { name: f.proveedor, total: 0, n: 0, vencida: 0 })
    o.total += f.saldo; o.n += 1; if (f.diasVenc > 0) o.vencida += f.saldo
    o[f.bucket] = (o[f.bucket] || 0) + f.saldo
  })
  const proveedores = Object.values(gp).sort((a, b) => b.total - a.total)
  const porProv = {}
  abiertas.forEach((f) => { porProv[f.proveedor] = (porProv[f.proveedor] || 0) + f.saldo })
  const top3 = Object.values(porProv).sort((a, b) => b - a).slice(0, 3).reduce((s, v) => s + v, 0)

  // compromisos de pago por semana (según el vencimiento estimado)
  const dow = new Date(hoy + 'T00:00:00Z').getUTCDay()
  const finSemana = sumarDias(hoy, (7 - dow) % 7)
  const finMes = iso(yy, mm, 0)
  const proy = []
  let desde = hoy, hasta = finSemana
  for (let i = 0; i < 8; i++) {
    const r = abiertas.filter((f) => f.vence >= desde && f.vence <= hasta)
    proy.push({ name: i === 0 ? 'Esta semana' : ddmm(desde), rango: `${ddmm(desde)} al ${ddmm(hasta)}`, value: sum(r, 'saldo'), n: r.length, color: '#2E75B6' })
    desde = sumarDias(hasta, 1); hasta = sumarDias(desde, 6)
  }
  const vencidoYa = abiertas.filter((f) => f.vence < hoy), despues = abiertas.filter((f) => f.vence >= desde)
  proy.unshift({ name: 'Vencido', rango: 'Ya venció: por pagar ya', value: sum(vencidoYa, 'saldo'), n: vencidoYa.length, color: '#E5252A' })
  proy.push({ name: 'Después', rango: `Desde el ${ddmm(desde)}`, value: sum(despues, 'saldo'), n: despues.length, color: '#A5A5A5' })
  const resumen = (fin) => { const r = abiertas.filter((f) => f.vence >= hoy && f.vence <= fin); return { saldo: sum(r, 'saldo'), n: r.length, hasta: fin } }
  const p60 = abiertas.filter((f) => f.vence >= hoy && f.vence <= sumarDias(hoy, 60))

  // últimos 6 meses: comprado a crédito vs pagado
  const meses = []
  for (let i = 5; i >= 0; i--) {
    const idx = mm - 1 - i
    const y = yy + Math.floor(idx / 12), m0 = ((idx % 12) + 12) % 12
    const c = clave(y, m0 + 1)
    meses.push({ etq: MESES[m0], Comprado: sum(filas.filter((f) => f.fecha.slice(0, 7) === c), 'total'), Pagado: sum(pagos.filter((p) => p.fecha.slice(0, 7) === c), 'monto') })
  }

  const porId = {}
  filas.forEach((f) => { porId[f.id] = f })
  const pagosLista = [...pagos].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)).map((p) => ({ ...p, proveedor: porId[p.compraId]?.proveedor || '—', folio: porId[p.compraId]?.folio || '—' }))
  const vis = abiertas.filter((f) => (!fBucket || f.bucket === fBucket) && (!fProv || f.proveedor === fProv) && okBusca(f)).sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : b.saldo - a.saldo))

  return {
    hoy, abiertas, vis, totalSaldo, vencida, alDia: totalSaldo - vencida, porBucket, proveedores, nAbiertas: abiertas.length, nProv: Object.keys(porProv).length,
    pctPagado: totCompra > 0 ? (totPagado / totCompra) * 100 : null, totCompra, totPagado, pagosMes, pagosMesAnt, comprasVentana,
    dpo: comprasVentana > 0 ? (totalSaldo / comprasVentana) * ventana : null, rotacion: totalSaldo > 0 ? comprasVentana / totalSaldo : null,
    concentracion: totalSaldo > 0 ? (top3 / totalSaldo) * 100 : null, proy, semana: resumen(finSemana), mes: resumen(finMes), prox60: { saldo: sum(p60, 'saldo'), n: p60.length },
    meses, pagosLista, ultimosPagos: pagosLista.slice(0, 8),
  }
}

let CACHE_CXP = null
let EN_CURSO_CXP = null
function cargarCxp() {
  if (CACHE_CXP && Date.now() - CACHE_CXP.t < VIGENCIA) return Promise.resolve(CACHE_CXP.d)
  if (!EN_CURSO_CXP) {
    EN_CURSO_CXP = (async () => {
      const [r, rp] = await Promise.all([
        supabase.from('vista_cuentas_por_pagar').select('compra_id,folio,proveedor_nombre,factura_proveedor,fecha_compra,total,total_pagado,saldo,estado_pago').range(0, 9999),
        supabase.from('egresos').select('fecha,monto,compra_id').eq('tipo_registro', 'abono_cxp').range(0, 9999),
      ])
      const d = {
        error: r.error ? r.error.message : null,
        errorPagos: rp.error ? rp.error.message : null,
        filas: (r.data || []).map((x) => ({
          id: x.compra_id, folio: x.folio || '', proveedor: String(x.proveedor_nombre || 'Sin proveedor').trim(), factura: x.factura_proveedor || '',
          fecha: String(x.fecha_compra || '').slice(0, 10), total: Number(x.total) || 0, pagado: Number(x.total_pagado) || 0, saldo: Number(x.saldo) || 0, estado: x.estado_pago || '',
        })),
        pagos: rp.error ? [] : (rp.data || []).map((x) => ({ compraId: x.compra_id, monto: Number(x.monto) || 0, fecha: soloDia(x.fecha) })),
      }
      if (!d.error) CACHE_CXP = { t: Date.now(), d }
      return d
    })().finally(() => { EN_CURSO_CXP = null })
  }
  return EN_CURSO_CXP
}
function useDatosCxp() {
  const [d, setD] = useState(() => (CACHE_CXP ? { ...CACHE_CXP.d, cargando: false } : { filas: [], pagos: [], error: null, errorPagos: null, cargando: true }))
  useEffect(() => {
    let vivo = true
    cargarCxp().then((x) => { if (vivo) setD({ ...x, cargando: false }) })
    return () => { vivo = false }
  }, [])
  return d
}

function CuentasPorPagar() {
  const d = useDatosCxp()
  const car = useCartera()
  const [plazo, setPlazo] = useState(15)
  const [ventana, setVentana] = useState(30)
  const [fBucket, setFBucket] = useState(null)
  const [fProv, setFProv] = useState(null)
  const [busca, setBusca] = useState('')
  const k = useMemo(() => calcCxp(d.filas, d.pagos, plazo, ventana, fBucket, fProv, busca), [d, plazo, ventana, fBucket, fProv, busca])
  if (d.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando cuentas por pagar…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer las cuentas por pagar: {d.error}</div>

  const nb = (key) => BUCKETS.find((b) => b.k === key)
  const hayFiltro = fBucket || fProv || busca
  const pct1 = (v) => v.toLocaleString('es-CO', { maximumFractionDigits: 1 })
  const fechaHoy = k.hoy.split('-').reverse().join('/')
  const textoDias = (f) => (f.diasVenc > 0 ? `vencida ${f.diasVenc} d` : f.diasVenc === 0 ? 'vence hoy' : `en ${-f.diasVenc} d`)
  const varPagos = variacion(k.pagosMes, k.pagosMesAnt)
  const pctVenc = k.totalSaldo > 0 ? (k.vencida / k.totalSaldo) * 100 : 0
  const netoCobrarPagar = car.cobrar == null ? null : car.cobrar - k.totalSaldo
  const subtitulo = `Ahumados M&Y · Cuentas por pagar a ${fechaHoy} · Plazo estimado de proveedores: ${plazo} días${hayFiltro ? ' · con filtros' : ''}`
  const maxP = Math.max(1, ...k.proveedores.map((p) => p.total))

  const indicadores = [
    { titulo: 'Por pagar', valor: $(k.totalSaldo), color: C.azul, sub: `${k.nAbiertas} facturas · ${k.nProv} proveedores`,
      ayuda: 'Lo que debes hoy a proveedores por compras a crédito: total comprado menos lo ya pagado.' },
    { titulo: `Vencido (plazo ${plazo} d)`, valor: $(k.vencida), color: k.vencida > 0 ? C.rojo : '#2E9E5B', sub: `${pct1(pctVenc)} % de lo que debes`, subColor: k.vencida > 0 ? C.rojo : '#0a7a3d',
      ayuda: `Facturas con más de ${plazo} días desde la compra. Es una estimación: las compras no traen fecha de vencimiento, así que se calcula con el plazo que elijas arriba.` },
    { titulo: 'Pagado de lo comprado', valor: k.pctPagado == null ? '—' : `${pct1(k.pctPagado)} %`, color: C.verde, sub: `${compacto(k.totPagado)} de ${compacto(k.totCompra)}`,
      ayuda: 'De todo lo comprado a crédito, qué parte ya pagaste.' },
    { titulo: 'Pagos del mes', valor: $(k.pagosMes), color: '#7F6000',
      sub: varPagos == null ? 'Sin datos del mes anterior' : `${varPagos >= 0 ? '▲' : '▼'} ${pct1(Math.abs(varPagos))} % vs mes anterior`, subColor: null,
      ayuda: 'Dinero que pagaste este mes a proveedores (abonos y pagos), comparado con el mismo tramo de días del mes anterior.' },
    { titulo: 'Días promedio de pago', valor: k.dpo == null ? '—' : `${Math.round(k.dpo)} días`, color: C.naranja, sub: k.rotacion == null ? null : `Rotación ${pct1(k.rotacion)} veces`,
      ayuda: `Cuántos días tardas en pagar, en promedio: lo que debes ÷ lo comprado a crédito en los últimos ${ventana} días × ${ventana}. La rotación dice cuántas veces se renueva lo que debes en ese tiempo. Más días significa que financias tu operación con tus proveedores.` },
    { titulo: 'Por cobrar − por pagar', valor: netoCobrarPagar == null ? '…' : $(netoCobrarPagar), color: netoCobrarPagar != null && netoCobrarPagar < 0 ? C.rojo : '#2E9E5B', sub: car.cobrar == null ? null : `Por cobrar ${compacto(car.cobrar)} · por pagar ${compacto(k.totalSaldo)}`,
      ayuda: 'Lo que te deben los clientes menos lo que debes a proveedores. Si es positivo, lo que vas a cobrar alcanza para cubrir lo que debes.' },
  ]

  const exportar = () => descargarXLSX(`cuentas-por-pagar-${k.hoy}`, [
    { nombre: 'Facturas por pagar', titulo: 'Cuentas por pagar · Facturas', subtitulo, cols: ['Folio', 'Proveedor', 'Factura proveedor', 'Fecha compra', 'Vence (est.)', 'Estado', 'Total', 'Pagado', 'Saldo'],
      tipos: ['texto', 'texto', 'texto', 'texto', 'texto', 'texto', 'moneda', 'moneda', 'moneda'],
      filas: [...k.vis.map((f) => [f.folio, f.proveedor, f.factura, f.fecha, f.vence, nb(f.bucket).corto, f.total, f.pagado, f.saldo]), ['Total', '', '', '', '', '', sum(k.vis, 'total'), sum(k.vis, 'pagado'), sum(k.vis, 'saldo')]] },
    { nombre: 'Por proveedor', titulo: 'Cuentas por pagar · Proveedores', subtitulo, cols: ['Proveedor', 'Facturas', 'Saldo', 'Vencido'], tipos: ['texto', 'numero', 'moneda', 'moneda'],
      filas: [...k.proveedores.map((p) => [p.name, p.n, p.total, p.vencida]), ['Total', sum(k.proveedores, 'n'), sum(k.proveedores, 'total'), sum(k.proveedores, 'vencida')]] },
    { nombre: 'Compromisos de pago', titulo: 'Cuentas por pagar · Compromisos por semana', subtitulo, cols: ['Período', 'Fechas', 'Facturas', 'Por pagar'], tipos: ['texto', 'texto', 'numero', 'moneda'],
      filas: [...k.proy.map((p) => [p.name, p.rango, p.n, p.value]), ['Total', '', sum(k.proy, 'n'), sum(k.proy, 'value')]] },
    { nombre: 'Pagos realizados', titulo: 'Cuentas por pagar · Pagos a proveedores', subtitulo, cols: ['Fecha', 'Proveedor', 'Folio compra', 'Monto'], tipos: ['texto', 'texto', 'texto', 'moneda'],
      filas: [...k.pagosLista.map((p) => [p.fecha, p.proveedor, p.folio, p.monto]), ['Total', '', '', sum(k.pagosLista, 'monto')]] },
    { nombre: 'Indicadores', titulo: 'Cuentas por pagar · Indicadores', subtitulo, cols: ['Indicador', 'Valor', 'Qué significa'], tipos: ['texto', 'texto', 'texto'], filas: indicadores.map((x) => [x.titulo, x.valor, x.ayuda]) },
  ])

  const tarjeta = { ...caja, minWidth: 0 }
  return (
    <div className="pbi-main" style={{ display: 'grid', gap: 14 }}>
      <style>{CSS_IMPRESION}</style>
      <div className="solo-print" style={{ display: 'none' }}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Ahumados M&Y · Cuentas por pagar</div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>{subtitulo}</div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, fontWeight: 700 }}>
          Plazo de proveedores <Segmentado opciones={[[8, '8 d'], [15, '15 d'], [30, '30 d'], [45, '45 d']]} valor={plazo} onChange={setPlazo} />
          Compras de los últimos <Segmentado opciones={[[30, '30 d'], [60, '60 d'], [90, '90 d']]} valor={ventana} onChange={setVentana} />
          {hayFiltro && <button onClick={() => { setFBucket(null); setFProv(null); setBusca('') }} style={{ ...botonAccion, background: C.marca, color: '#fff', border: 'none' }}>Quitar filtros ✕</button>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={exportar} style={botonAccion}>⬇ Excel (.xlsx)</button>
          <button onClick={imprimirPagina} style={botonAccion}>🖨 Imprimir / PDF</button>
        </div>
      </div>

      {/* 1. Cinta de indicadores */}
      <div className="pbi-kpis" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {indicadores.map((x) => <Kpi key={x.titulo} label={x.titulo} value={x.valor} color={x.color} sub={x.sub} subColor={x.subColor} ayuda={x.ayuda} />)}
      </div>

      <div className="cartera-fila" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {/* 2. Proveedores (a la izquierda) */}
        <div style={{ ...tarjeta, flex: '0 1 300px', minWidth: 260 }}>
          <div style={{ fontWeight: 900, fontSize: 14.5 }}>Proveedores</div>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>
            {k.concentracion == null ? 'Sin deudas abiertas' : `Los 3 mayores concentran el ${pct1(k.concentracion)} % de lo que debes`} · toca uno para filtrar
          </div>
          <div className="detalle-scroll" style={{ display: 'grid', gap: 8, maxHeight: 560, overflow: 'auto' }}>
            {k.proveedores.length === 0 && <div style={{ fontSize: 13 }}>No hay proveedores con saldo pendiente.</div>}
            {k.proveedores.map((p) => {
              const on = fProv === p.name
              return (
                <div key={p.name} onClick={() => setFProv(on ? null : p.name)} style={{ padding: '8px 10px', borderRadius: 12, cursor: 'pointer', background: on ? '#FBEFC8' : '#FFFDF3', border: on ? `2px solid ${C.marca}` : '1px solid #E3D79A', opacity: fProv && !on ? 0.5 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <b style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</b><b style={{ fontSize: 13 }}>{compacto(p.total)}</b>
                  </div>
                  <div style={{ display: 'flex', height: 7, borderRadius: 4, overflow: 'hidden', background: '#eadfa9', margin: '5px 0 3px', width: Math.max(8, (p.total / maxP) * 100) + '%' }}>
                    {BUCKETS.map((b) => (p[b.k] ? <div key={b.k} style={{ width: (p[b.k] / p.total) * 100 + '%', background: b.color }} /> : null))}
                  </div>
                  <div style={{ fontSize: 11, color: '#6b6652' }}>{p.n} factura{p.n === 1 ? '' : 's'}{p.vencida > 0 ? ` · vencido ${compacto(p.vencida)}` : ''}</div>
                </div>
              )
            })}
          </div>
        </div>

        {/* 3. Compromisos, antigüedad y comprado vs pagado (a la derecha) */}
        <div style={{ flex: '1 1 520px', minWidth: 0, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {k.porBucket.map((b) => {
              const on = fBucket === b.k
              return (
                <div key={b.k} onClick={() => setFBucket(on ? null : b.k)} style={{ flex: '1 1 120px', cursor: 'pointer', borderRadius: 999, padding: '6px 12px', background: on ? '#FBEFC8' : '#FFFDF3', border: `2px solid ${on ? b.color : '#E3D79A'}`, opacity: fBucket && !on ? 0.5 : 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#6b6652' }}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: b.color, marginRight: 5 }} />{b.corto}</div>
                  <div style={{ fontWeight: 900, fontSize: 15 }}>{compacto(b.saldo)} <span style={{ fontSize: 11, fontWeight: 700, color: '#6b6652' }}>· {b.n}</span></div>
                </div>
              )
            })}
          </div>
          <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'start' }}>
            <Panel titulo="Compromisos de pago por semana" nota="Lo que vence en cada semana, según el plazo estimado" alto={270}>
              <BarChart data={k.proy} margin={{ top: 18, right: 6 }} barCategoryGap="20%">
                {rejilla}<XAxis dataKey="name" tick={{ fontSize: 10.5, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}{tip}
                <Bar dataKey="value" name="Por pagar" radius={[6, 6, 0, 0]}>
                  {k.proy.map((p, i) => <Cell key={i} fill={p.color} />)}
                  <LabelList dataKey="value" position="top" formatter={(v) => (v ? compacto(v) : '')} style={{ fontSize: 10, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </Panel>
            <Panel titulo="Comprado a crédito vs pagado" nota="Últimos 6 meses" alto={270}>
              <BarChart data={k.meses} margin={{ top: 18, right: 6 }} barGap={3} barCategoryGap="22%">
                {degradados}{rejilla}<XAxis dataKey="etq" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />{ejeY}{tip}
                <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
                <Bar dataKey="Comprado" name="Comprado" fill="url(#gNaranja)" radius={[5, 5, 0, 0]}><LabelList dataKey="Comprado" position="top" formatter={(v) => (v ? compacto(v) : '')} style={{ fontSize: 9.5, fontWeight: 700 }} /></Bar>
                <Bar dataKey="Pagado" name="Pagado" fill="url(#gVerde)" radius={[5, 5, 0, 0]}><LabelList dataKey="Pagado" position="top" formatter={(v) => (v ? compacto(v) : '')} style={{ fontSize: 9.5, fontWeight: 700 }} /></Bar>
              </BarChart>
            </Panel>
          </div>
          <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'start' }}>
            <div style={tarjeta}>
              <div style={{ fontWeight: 900, fontSize: 14.5, marginBottom: 6 }}>Cuánto hay que pagar y cuándo</div>
              {[['Vencido: pagar ya', k.vencida, k.proy[0].n, C.rojo], ['Esta semana', k.semana.saldo, k.semana.n, '#2E75B6'], ['Este mes', k.mes.saldo, k.mes.n, '#2E75B6'], ['Próximos 60 días', k.prox60.saldo, k.prox60.n, '#2E75B6']].map(([nombre, valor, n, color]) => (
                <div key={nombre} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px dashed #E3D79A' }}>
                  <div style={{ width: 8, alignSelf: 'stretch', borderRadius: 4, background: color }} />
                  <div style={{ flex: 1 }}><div style={{ fontWeight: 800, fontSize: 13 }}>{nombre}</div><div style={{ fontSize: 11.5, color: '#6b6652' }}>{n} factura{n === 1 ? '' : 's'}</div></div>
                  <div style={{ fontWeight: 900, fontSize: 16 }}>{$(valor)}</div>
                </div>
              ))}
              <div style={{ fontSize: 11, color: '#6b6652', marginTop: 8, lineHeight: 1.4 }}>Los vencimientos se estiman con el plazo de {plazo} días porque las compras no traen fecha de vencimiento.</div>
            </div>
            <div style={tarjeta}>
              <div style={{ fontWeight: 900, fontSize: 14.5, marginBottom: 6 }}>Últimos pagos a proveedores</div>
              {k.ultimosPagos.length === 0 ? <div style={{ fontSize: 13 }}>Todavía no hay pagos registrados.</div> : k.ultimosPagos.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px dashed #E3D79A' }}>
                  <div style={{ minWidth: 48, textAlign: 'center', borderRadius: 8, padding: '3px 4px', background: C.verde, color: '#fff', fontWeight: 900, fontSize: 12 }}>{ddmm(p.fecha)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.proveedor}</div><div style={{ fontSize: 11.5, color: '#6b6652' }}>{p.folio}</div></div>
                  <div style={{ fontWeight: 900, fontSize: 13 }}>{compacto(p.monto)}</div>
                </div>
              ))}
              {d.errorPagos && <div style={{ fontSize: 11, color: C.rojo, marginTop: 6 }}>No se pudieron leer los pagos: {d.errorPagos}</div>}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Detalle */}
      <Detalle titulo={`Facturas por pagar${hayFiltro ? ' (filtradas)' : ''} · ${k.vis.length} · ${$(sum(k.vis, 'saldo'))}`} alto={420} ancho>
        <div className="no-print" style={{ marginBottom: 8 }}>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar proveedor, folio o factura…" style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cdbf7a', width: 280, maxWidth: '100%' }} />
        </div>
        {k.vis.length === 0
          ? <div style={{ fontSize: 13 }}>No hay facturas con estos filtros.</div>
          : <Tabla cols={['Folio', 'Proveedor', 'Factura', 'Compra', 'Vence (est.)', 'Estado', 'Total', 'Pagado', 'Saldo']}
              filas={[...k.vis.map((f) => [f.folio, f.proveedor, f.factura || '—', ddmm(f.fecha), ddmm(f.vence), `${nb(f.bucket).corto} · ${textoDias(f)}`, $(f.total), $(f.pagado), $(f.saldo)]),
                ['Total', '', '', '', '', '', $(sum(k.vis, 'total')), $(sum(k.vis, 'pagado')), $(sum(k.vis, 'saldo'))]]}
              izq={[1, 2, 3, 4, 5]} />}
      </Detalle>
    </div>
  )
}

/* ---------- router: ReportesHome le pasa la vista elegida ---------- */
export const VISTAS_FINANZAS = ['flujo', 'ingresos', 'cartera', 'pagar']

export default function ReporteFinanzas({ vista, ...props }) {
  if (vista === 'flujo') return <FlujoCaja {...props} />
  if (vista === 'ingresos') return <Ingresos {...props} />
  if (vista === 'cartera') return <Cartera />
  if (vista === 'pagar') return <CuentasPorPagar />
  return null
}