import { useEffect, useMemo, useState } from 'react'
import {
  BarChart, Bar, ComposedChart, Line, Treemap, Cell, ScatterChart, Scatter, ZAxis, PieChart, Pie,
  XAxis, YAxis, Tooltip, Legend, LabelList, ReferenceLine,
} from 'recharts'
import { supabase } from '../supabase'
import {
  C, PIE, MESES, $, compacto, sum, variacion, caja, rejilla, ejeY, tip, degradados,
  Kpi, Panel, Detalle, Tabla, Segmentado, DashboardBase, ResumenLateral, VentanaDetalle,
  useDatosFinanzas, nombreCuenta, claveCuenta, partes, semanaDe, iso, fechaBonita, diaBogota,
  GRAN, NOMBRE_GRAN, ANT,
} from './ReporteFinanzas'

/* =====================================================================
   PARTE 2 DE FINANZAS
   Aquí van: Egresos y gastos ('gastos'), Estado de resultados ('resultados')
   y Costos y rentabilidad por producto ('costos').
   Para agregar una vista: escribe su componente, súmala al router del final
   y a VISTAS_FINANZAS2, y agrégala a `secciones` de Finanzas en ReportesHome.
   ===================================================================== */

export const pct1 = (v) => v.toLocaleString('es-CO', { maximumFractionDigits: 1 })
const VIG = 2 * 60 * 1000
const nombreDe = (d) => d.name ?? d.payload?.name

/* ---------- datos de egresos (con quién recibe, concepto y desglose de pago) ---------- */
// egresos mezcla tres cosas en tipo_registro: 'gasto', 'compra' (materia prima) y 'abono_cxp' (pago a proveedor).
// Gasto = solo 'gasto'. Las compras y los abonos se muestran aparte para no contar el costo dos veces.
function normEgreso(x, i) {
  const monto = Number(x.monto) || 0
  const ef = Number(x.monto_efectivo) || 0, t1 = Number(x.monto_transferencia_1) || 0, t2 = Number(x.monto_transferencia_2) || 0
  const cuenta = (c) => nombreCuenta(claveCuenta(c))
  let pagos
  if (ef + t1 + t2 > 0) pagos = [['Efectivo', ef], [cuenta(x.tipo_cuenta_1), t1], [cuenta(x.tipo_cuenta_2), t2]].filter((p) => p[1] > 0)
  else pagos = [[String(x.metodo_pago || '').toLowerCase() === 'efectivo' ? 'Efectivo' : cuenta(x.tipo_cuenta), monto]]
  const mapa = {}
  pagos.forEach(([n, v]) => { mapa[n] = (mapa[n] || 0) + v })
  pagos = Object.entries(mapa)
  return {
    id: x.id ?? i, fecha: String(x.fecha || '').slice(0, 10), monto,
    tipo: x.tipo_registro || 'gasto',
    categoria: x.categoria_nombre || 'Sin categoría',
    quien: String(x.recibe || '').trim() || 'Sin dato',
    pagos, forma: pagos.length > 1 ? 'Mixto' : pagos[0][0],
    concepto: String(x.concepto || x.descripcion || x.detalle || x.nota || x.observaciones || '').trim(),
  }
}

let CACHE_GAS = null
let EN_CURSO_GAS = null
function cargarGastos() {
  if (CACHE_GAS && Date.now() - CACHE_GAS.t < VIG) return Promise.resolve(CACHE_GAS.d)
  if (!EN_CURSO_GAS) {
    EN_CURSO_GAS = (async () => {
      const r = await supabase.from('egresos').select('*').range(0, 9999)
      const d = { error: r.error ? r.error.message : null, filas: (r.data || []).map(normEgreso) }
      if (!d.error) CACHE_GAS = { t: Date.now(), d }
      return d
    })().finally(() => { EN_CURSO_GAS = null })
  }
  return EN_CURSO_GAS
}
function useDatosGastos() {
  const [d, setD] = useState(() => (CACHE_GAS ? { ...CACHE_GAS.d, cargando: false } : { filas: [], error: null, cargando: true }))
  useEffect(() => {
    let vivo = true
    cargarGastos().then((x) => { if (vivo) setD({ ...x, cargando: false }) })
    return () => { vivo = false }
  }, [])
  return d
}

/* ---------- cálculos (funciones puras) ---------- */
export const enPer = (f, y, m) => { const p = partes(f); return p[0] === y && (m === null || p[1] - 1 === m) }
const sumPago = (r, n) => r.pagos.reduce((s, p) => (p[0] === n ? s + p[1] : s), 0)
export const porFechaDesc = (a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)
export const agrupa = (rows, key) => {
  const g = {}
  rows.forEach((r) => { const o = g[r[key]] || (g[r[key]] = { name: r[key], value: 0, n: 0 }); o.value += r.monto; o.n += 1 })
  return Object.values(g).sort((a, b) => b.value - a.value)
}

// en qué posición de la serie cae un movimiento según la agrupación (igual que en Flujo de caja)
function idxDe(f, gran, mes, M) {
  const [y, m, d] = partes(f)
  if (!m) return -1
  if (gran === 'dia') return m - 1 === M ? d - 1 : -1
  if (gran !== 'mes' && mes !== null && m - 1 !== mes) return -1
  if (gran === 'mes') return m - 1
  if (gran === 'semana') return semanaDe(y, m, d)
  return Math.floor((m - 1) / 3)
}

function calcGastos(d, ing, anio, mes, gran, cmp, fCat, fProv, fPago) {
  const gastos = d.filas.filter((r) => r.tipo === 'gasto')
  // con una forma de pago elegida solo se cuenta la parte pagada de esa forma
  const base = fPago
    ? gastos.filter((r) => r.pagos.some((p) => p[0] === fPago)).map((r) => ({ ...r, monto: sumPago(r, fPago) }))
    : gastos
  // cada lista ignora su propio filtro, así se puede elegir otra opción
  const pasa = (r, ign) => (ign === 'cat' || !fCat || r.categoria === fCat) && (ign === 'prov' || !fProv || r.quien === fProv)
  const filtradas = base.filter((r) => pasa(r))
  const hoy = diaBogota(new Date().toISOString())
  const [hy, hm, hd] = partes(hoy)

  // período de referencia: el mes anterior, o el año anterior si se ve el año completo
  const [ry, rm] = mes === null ? [anio - 1, null] : mes > 0 ? [anio, mes - 1] : [anio - 1, 11]
  const refEtq = mes === null ? String(anio - 1) : MESES[rm] + (mes === 0 ? ' ' + ry : '')
  const delPer = filtradas.filter((r) => enPer(r.fecha, anio, mes))
  const delRef = filtradas.filter((r) => enPer(r.fecha, ry, rm))
  const total = sum(delPer, 'monto'), totRef = sum(delRef, 'monto')

  // los 12 meses del año (minigráfico y calendario)
  const delAnio = filtradas.filter((r) => partes(r.fecha)[0] === anio)
  const mensual = MESES.map((m, i) => ({ mes: m, v: sum(delAnio.filter((r) => partes(r.fecha)[1] - 1 === i), 'monto') }))
  let ultimo = -1
  mensual.forEach((m, i) => { if (m.v > 0) ultimo = i })
  const M = mes ?? Math.max(0, ultimo)

  // serie principal según Día / Semana / Mes / Trimestre / Año
  let serie, rowsSerie
  if (gran === 'anio') {
    const ys = [anio - 2, anio - 1, anio]
    const delY = (y) => filtradas.filter((r) => partes(r.fecha)[0] === y && (mes === null || partes(r.fecha)[1] - 1 === mes))
    serie = ys.map((y) => ({ etq: String(y), titulo: mes !== null ? `${MESES[mes]} ${y}` : String(y), v: sum(delY(y), 'monto'), p: null }))
    rowsSerie = (k) => delY(ys[k])
  } else {
    const n = gran === 'dia' ? new Date(anio, M + 1, 0).getDate() : gran === 'semana' ? 54 : gran === 'trimestre' ? 4 : 12
    const llenar = (y) => {
      const a = Array(n).fill(0)
      filtradas.forEach((r) => { if (partes(r.fecha)[0] !== y) return; const k = idxDe(r.fecha, gran, mes, M); if (k >= 0 && k < n) a[k] += r.monto })
      return a
    }
    const A = llenar(anio)
    const P = cmp === 'periodo' ? A.map((_, k) => (k === 0 ? null : A[k - 1])) : cmp === 'anio' ? llenar(anio - 1) : null
    const etq = (k) => (gran === 'dia' ? String(k + 1) : gran === 'semana' ? 'S' + (k + 1) : gran === 'trimestre' ? 'T' + (k + 1) : MESES[k])
    const titulo = (k) => (gran === 'dia' ? `${k + 1} de ${MESES[M]} ${anio}` : gran === 'semana' ? `Semana ${k + 1} de ${anio}` : gran === 'trimestre' ? `Trimestre ${k + 1} de ${anio}` : `${MESES[k]} ${anio}`)
    serie = Array.from({ length: n }, (_, k) => ({ etq: etq(k), titulo: titulo(k), v: A[k], p: P ? P[k] : null }))
    if (gran === 'semana') {
      let u = -1
      serie.forEach((s, k) => { if (s.v || s.p) u = k })
      serie = serie.slice(0, u + 1)
    }
    rowsSerie = (k) => filtradas.filter((r) => partes(r.fecha)[0] === anio && idxDe(r.fecha, gran, mes, M) === k)
  }

  // categorías, quién recibe, forma de pago
  const catBase = base.filter((r) => pasa(r, 'cat') && enPer(r.fecha, anio, mes))
  const porCat = agrupa(catBase, 'categoria')
  const refPorCat = {}
  base.filter((r) => pasa(r, 'cat') && enPer(r.fecha, ry, rm)).forEach((r) => { refPorCat[r.categoria] = (refPorCat[r.categoria] || 0) + r.monto })
  const quienBase = base.filter((r) => pasa(r, 'prov') && enPer(r.fecha, anio, mes))
  const porQuien = agrupa(quienBase, 'quien')
  const pagoBase = gastos.filter((r) => pasa(r) && enPer(r.fecha, anio, mes))
  const gp = {}
  pagoBase.forEach((r) => r.pagos.forEach(([n, v]) => { const o = gp[n] || (gp[n] = { name: n, value: 0, n: 0 }); o.value += v; o.n += 1 }))
  const porPago = Object.values(gp).sort((a, b) => b.value - a.value)
  const totPago = sum(porPago, 'value')

  // lo que más cambió frente al período anterior
  const nombres = [...new Set([...porCat.map((c) => c.name), ...Object.keys(refPorCat)])]
  const todosCambios = nombres.map((n) => {
    const a = porCat.find((c) => c.name === n)?.value || 0, p = refPorCat[n] || 0
    return { name: n, delta: a - p, a, p }
  }).filter((c) => c.delta !== 0).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))
  const masCambio = todosCambios[0] || null
  const cambios = todosCambios.slice(0, 8).sort((x, y) => y.delta - x.delta)

  // comparativo mensual: 5 categorías principales + otras
  const anioRows = base.filter((r) => pasa(r, 'cat') && partes(r.fecha)[0] === anio)
  const topCats = agrupa(anioRows, 'categoria').slice(0, 5).map((c) => c.name)
  const apilado = MESES.map((m, i) => {
    const del = anioRows.filter((r) => partes(r.fecha)[1] - 1 === i)
    const o = { mes: m }
    topCats.forEach((c) => { o[c] = sum(del.filter((r) => r.categoria === c), 'monto') })
    o.Otras = sum(del.filter((r) => !topCats.includes(r.categoria)), 'monto')
    return o
  })

  // calendario del mes
  const porDia = {}
  delAnio.filter((r) => partes(r.fecha)[1] - 1 === M).forEach((r) => { porDia[r.fecha] = (porDia[r.fecha] || 0) + r.monto })
  const diaMax = agrupa(delPer.map((r) => ({ ...r, dia: r.fecha })), 'dia')[0] || null

  // fuera de gastos
  const comprasR = d.filas.filter((r) => r.tipo === 'compra' && enPer(r.fecha, anio, mes))
  const abonosR = d.filas.filter((r) => r.tipo === 'abono_cxp' && enPer(r.fecha, anio, mes))

  // días transcurridos del período (para el promedio diario)
  const diasPer = mes !== null
    ? (anio === hy && mes === hm - 1 ? hd : anio < hy || (anio === hy && mes < hm - 1) ? new Date(anio, mes + 1, 0).getDate() : 0)
    : (anio === hy ? Math.floor((Date.UTC(hy, hm - 1, hd) - Date.UTC(hy, 0, 1)) / 864e5) + 1 : anio < hy ? 365 : 0)

  return {
    serie, rowsSerie, mensual, total, totRef, refEtq, delPer, ingPer: sum(ing.filter((r) => enPer(r.fecha, anio, mes)), 'monto'),
    porCat, refPorCat, catBase, porQuien, quienBase, porPago, totPago, pagoBase, cambios, masCambio, apilado, topCats, anioRows,
    porDia, diaMax, M, comprasR, abonosR, compras: sum(comprasR, 'monto'), abonos: sum(abonosR, 'monto'),
    delAnio, diaProm: diasPer > 0 ? total / diasPer : null,
    movsTodos: [...delPer].sort(porFechaDesc),
  }
}

/* ---------- piezas propias de esta sección ---------- */
// Celda del mapa de bloques (treemap): cada bloque es una categoría
function CeldaMapa({ x, y, width, height, index, name, value, depth, total, sel, onPick }) {
  if (depth === 0 || width < 4 || height < 4) return null
  const color = PIE[index % PIE.length]
  const p = total > 0 ? (value / total) * 100 : 0
  const corto = name && name.length > width / 7 ? name.slice(0, Math.max(3, Math.floor(width / 7))) + '…' : name
  return (
    <g onClick={() => onPick(name)} style={{ cursor: 'pointer' }}>
      <rect x={x} y={y} width={width} height={height} rx={8} fill={color} fillOpacity={sel == null || sel === name ? 0.92 : 0.35} stroke={C.crema} strokeWidth={3} />
      {width > 70 && height > 40 && (
        <>
          <text x={x + 9} y={y + 21} fill="#fff" fontSize={12.5} fontWeight={800}>{corto}</text>
          <text x={x + 9} y={y + 37} fill="#fff" fontSize={11}>{compacto(value)} · {pct1(p)} %</text>
        </>
      )}
    </g>
  )
}

// Calendario de calor: cada día es una casilla, más roja = más gasto
function Calendario({ anio, M, porDia, onPick }) {
  const dias = new Date(anio, M + 1, 0).getDate()
  const primero = (new Date(Date.UTC(anio, M, 1)).getUTCDay() + 6) % 7 // lunes = 0
  const max = Math.max(1, ...Object.values(porDia))
  const celdas = [...Array(primero).fill(null), ...Array.from({ length: dias }, (_, i) => i + 1)]
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, fontSize: 10.5, fontWeight: 800, color: '#6b6652', textAlign: 'center', marginBottom: 4 }}>
        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((x) => <div key={x}>{x}</div>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {celdas.map((dd, i) => {
          if (!dd) return <div key={i} />
          const f = iso(anio, M, dd), v = porDia[f] || 0, a = v > 0 ? 0.15 + 0.85 * (v / max) : 0
          return (
            <div key={i} onClick={() => v > 0 && onPick(f)} title={v > 0 ? `${fechaBonita(f)}: ${$(v)}` : ''}
              style={{ minHeight: 46, borderRadius: 8, padding: '3px 5px', border: '1px solid #E3D79A', cursor: v > 0 ? 'pointer' : 'default', background: v > 0 ? `rgba(178,34,34,${a})` : '#F4EFD6', color: a > 0.55 ? '#fff' : C.texto, fontSize: 10.5, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <b>{dd}</b><span style={{ fontWeight: 700 }}>{v > 0 ? compacto(v) : ''}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- SECCIÓN: Egresos y gastos ---------- */
const AYUDA_GASTO = 'Solo cuenta lo registrado como gasto (arriendo, servicios, nómina, mantenimiento…). Las compras de materia prima y los pagos a proveedores NO son gasto: se muestran aparte para no contar el costo dos veces.'
const AYUDA_PROP = 'Cuánto de cada $100 que entraron en el período se fue en gastos. Más bajo es mejor: te deja más para costos, deudas y utilidad.'

function Gastos({ anio, setAnio, mes, setMes }) {
  const datos = useDatosGastos()
  const fin = useDatosFinanzas()
  const [gran, setGran] = useState('mes')
  const [cmp, setCmp] = useState('periodo')
  const [fCat, setFCat] = useState(null)
  const [fProv, setFProv] = useState(null)
  const [fPago, setFPago] = useState(null)
  const [busca, setBusca] = useState('')
  const [dr, setDr] = useState(null)
  const k = useMemo(() => calcGastos(datos, fin.ing, anio, mes, gran, cmp, fCat, fProv, fPago), [datos, fin.ing, anio, mes, gran, cmp, fCat, fProv, fPago])
  if (datos.cargando || fin.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (datos.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los egresos: {datos.error}</div>

  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const comparar = cmp !== 'no' && gran !== 'anio'
  const etiquetas = k.serie.length <= 12
  const fmtEt = (v) => (v ? compacto(v) : '')
  const ejeX = <XAxis dataKey="etq" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={k.serie.length > 16 ? 'preserveStartEnd' : 0} />

  // abre la ventana de detalle de lo que se tocó
  const ver = (titulo, subtitulo, filas, o = {}) => {
    const tot = sum(filas, 'monto')
    const dim = o.dim || 'categoria'
    const nombreDim = { categoria: 'Por categoría', quien: 'Por quién recibe', forma: 'Por forma de pago' }[dim]
    const lista = [...filas].sort(porFechaDesc)
    const cols = ['Fecha', 'Categoría', 'Quién recibe', 'Pago', 'Concepto', 'Monto']
    setDr({
      titulo, subtitulo,
      kpis: [['Total', $(tot)], ['Movimientos', String(filas.length)], ['Promedio', filas.length ? $(tot / filas.length) : '—'], ...(o.aparte ? [] : [['De los gastos del período', k.total > 0 ? `${pct1((tot / k.total) * 100)} %` : '—']])],
      desglose: { titulo: nombreDim, items: agrupa(filas, dim).slice(0, 6) },
      cols, izq: [1, 2, 3, 4],
      filas: [...lista.slice(0, 300).map((r) => [fechaBonita(r.fecha), r.categoria, r.quien, r.forma, r.concepto || '—', $(r.monto)]), ['Total', '', '', '', '', $(tot)]],
      filtrar: o.filtrar,
      exportar: {
        archivo: `gastos-detalle-${anio}`,
        hojas: [{ nombre: 'Movimientos', titulo, subtitulo, cols, tipos: ['texto', 'texto', 'texto', 'texto', 'texto', 'moneda'], filas: [...lista.map((r) => [fechaBonita(r.fecha), r.categoria, r.quien, r.forma, r.concepto, r.monto]), ['Total', '', '', '', '', tot]] }],
      },
    })
  }
  const verCat = (n) => ver(`Categoría: ${n}`, periodoTxt, k.catBase.filter((r) => r.categoria === n), { dim: 'quien', filtrar: { texto: `Filtrar el reporte por ${n}`, fn: () => setFCat(n) } })
  const verQuien = (n) => ver(`Pagos a ${n}`, periodoTxt, k.quienBase.filter((r) => r.quien === n), { filtrar: { texto: `Filtrar el reporte por ${n}`, fn: () => setFProv(n) } })
  const verPago = (n) => ver(`Pagado con: ${n}`, `${periodoTxt} · solo la parte pagada con ${n}`, k.pagoBase.filter((r) => r.pagos.some((p) => p[0] === n)).map((r) => ({ ...r, monto: sumPago(r, n) })), { filtrar: { texto: `Filtrar el reporte por ${n}`, fn: () => setFPago(n) } })
  const verSerie = (i) => { const s = k.serie[i]; if (s) ver(`Gastos · ${s.titulo}`, 'Todo lo registrado como gasto en ese período', k.rowsSerie(i)) }
  const verDia = (f) => ver(`Gastos del ${fechaBonita(f)}`, 'Día elegido en el calendario', k.delAnio.filter((r) => r.fecha === f))
  const verApilado = (i, c) => ver(`${c} · ${MESES[i]} ${anio}`, 'Mes y categoría elegidos', k.anioRows.filter((r) => partes(r.fecha)[1] - 1 === i && (c === 'Otras' ? !k.topCats.includes(r.categoria) : r.categoria === c)), { dim: 'quien' })

  // delta de los KPI (en gastos, subir es malo)
  const v = variacion(k.total, k.totRef)
  const subTot = cmp === 'no' ? null : v == null ? `Sin datos de ${k.refEtq}` : `${v >= 0 ? '▲' : '▼'} ${pct1(Math.abs(v))}% vs ${k.refEtq}`
  const colTot = cmp === 'no' || v == null ? null : v <= 0 ? '#0a7a3d' : C.rojo
  const lider = k.porCat[0]
  const propIng = k.ingPer > 0 ? (k.total / k.ingPer) * 100 : null

  // frases de "lo que dicen tus gastos"
  const chips = []
  if (lider) chips.push(['🥇', `${lider.name} es lo que más pesa`, `${$(lider.value)} · ${pct1((lider.value / k.total) * 100)} % de los gastos`])
  if (v != null && k.masCambio) chips.push([v >= 0 ? '📈' : '📉', `Gastaste ${pct1(Math.abs(v))} % ${v >= 0 ? 'más' : 'menos'} que en ${k.refEtq}`, `${k.masCambio.name} ${k.masCambio.delta > 0 ? 'subió' : 'bajó'} ${$(Math.abs(k.masCambio.delta))}`])
  if (k.diaMax) chips.push(['📅', `El día más fuerte fue el ${fechaBonita(k.diaMax.name)}`, `${$(k.diaMax.value)} en ${k.diaMax.n} movimiento${k.diaMax.n === 1 ? '' : 's'}`])
  if (propIng != null) chips.push(['💸', `De cada $100 que entran, $${Math.round(propIng)} se van en gastos`, `Ingresos del período: ${$(k.ingPer)}`])

  const q = busca.trim().toLowerCase()
  const movs = k.movsTodos.filter((r) => !q || `${r.categoria} ${r.quien} ${r.concepto} ${r.forma}`.toLowerCase().includes(q))
  const avisos = []
  if (gran === 'dia' && mes === null) avisos.push(`Mostrando los días de ${MESES[k.M]}. Elige un mes para cambiarlo.`)
  if (gran === 'anio') avisos.push(`Comparando los últimos 3 años${mes !== null ? ` (solo ${MESES[mes]})` : ''}.`)
  if (fPago) avisos.push(`Con "${fPago}" elegido solo se cuenta la parte de cada gasto pagada de esa forma.`)
  avisos.push('Toca cualquier gráfica para ver el detalle de lo que muestra.')

  const incluir = (lista, sel) => (sel && !lista.includes(sel) ? [sel, ...lista] : lista)
  const cols = ['Fecha', 'Categoría', 'Quién recibe', 'Pago', 'Concepto', 'Monto']

  return (
    <>
      <DashboardBase
        titulo="Egresos y gastos"
        anio={anio} setAnio={setAnio} mes={mes} setMes={setMes}
        filtros={[
          { titulo: 'Categoría', opciones: incluir(k.porCat.slice(0, 14).map((c) => c.name), fCat), valor: fCat, onChange: setFCat },
          { titulo: 'Quién recibe', opciones: incluir(k.porQuien.slice(0, 12).map((c) => c.name), fProv), valor: fProv, onChange: setFProv },
          { titulo: 'Forma de pago', opciones: incluir(k.porPago.map((c) => c.name), fPago), valor: fPago, onChange: setFPago },
        ]}
        controles={<>
          <Segmentado opciones={GRAN} valor={gran} onChange={setGran} />
          {gran !== 'anio' && <Segmentado opciones={[['periodo', `Vs ${ANT[gran]}`], ['anio', `Vs ${anio - 1}`], ['no', 'Sin comparar']]} valor={cmp} onChange={setCmp} />}
        </>}
        lateral={(fila) => <ResumenLateral anio={anio} mes={mes} fila={fila} extra={[['GASTOS DEL PERIODO', $(k.total), '#F4B1B1', `${k.delPer.length} movimiento${k.delPer.length === 1 ? '' : 's'}`]]} />}
        exportar={{
          archivo: `gastos-${anio}-por-${NOMBRE_GRAN[gran]}`,
          hojas: [
            { nombre: `Por ${NOMBRE_GRAN[gran]}`, cols: ['Período', 'Gasto', cmp === 'periodo' ? 'Período anterior' : `Año ${anio - 1}`], filas: [...k.serie.map((s) => [s.etq, s.v, s.p]), ['Total', sum(k.serie, 'v'), comparar ? sum(k.serie, 'p') : null]] },
            { nombre: 'Por categoría', cols: ['Categoría', 'Movimientos', 'Total', '% del total'], tipos: ['texto', 'numero', 'moneda', 'texto'], filas: [...k.porCat.map((c) => [c.name, c.n, c.value, k.total > 0 ? pct1((c.value / k.total) * 100) + ' %' : '']), ['Total', sum(k.porCat, 'n'), sum(k.porCat, 'value'), '100 %']] },
            { nombre: 'Quién recibe', cols: ['Quién recibe', 'Pagos', 'Total'], tipos: ['texto', 'numero', 'moneda'], filas: [...k.porQuien.map((c) => [c.name, c.n, c.value]), ['Total', sum(k.porQuien, 'n'), sum(k.porQuien, 'value')]] },
            { nombre: 'Forma de pago', cols: ['Forma de pago', 'Total'], filas: [...k.porPago.map((c) => [c.name, c.value]), ['Total', k.totPago]] },
            { nombre: 'Movimientos', cols, tipos: ['texto', 'texto', 'texto', 'texto', 'texto', 'moneda'], filas: [...k.movsTodos.map((r) => [fechaBonita(r.fecha), r.categoria, r.quien, r.forma, r.concepto, r.monto]), ['Total', '', '', '', '', k.total]] },
            { nombre: 'Fuera de gastos', cols: ['Concepto', 'Total'], filas: [['Compras de materia prima', k.compras], ['Pagos a proveedores', k.abonos]] },
          ],
        }}
        kpis={<>
          <Kpi label="Gastos del período" value={$(k.total)} color={C.rojo} sub={subTot} subColor={colTot} serie={k.mensual} ayuda={AYUDA_GASTO} />
          <Kpi label="Gasto promedio por día" value={k.diaProm == null ? '—' : $(k.diaProm)} color={C.naranja} sub={k.delPer.length ? `${k.delPer.length} movimientos` : 'Sin movimientos'} />
          <Kpi label="De lo que entró, se fue en gastos" value={propIng == null ? '—' : `${pct1(propIng)} %`} color="#7F6000" sub={propIng == null ? 'Sin ingresos en el período' : `Entró ${compacto(k.ingPer)}`} ayuda={AYUDA_PROP} />
          <Kpi label="Categoría que más pesa" value={lider ? lider.name : '—'} color={C.azul} sub={lider ? `${$(lider.value)} · ${pct1((lider.value / k.total) * 100)} %` : null} />
        </>}
        nota={<div style={{ fontSize: 12 }}>{avisos.join(' ')}</div>}
      >
        {/* 1. frases que resumen */}
        <Detalle titulo={`Lo que dicen tus gastos · ${periodoTxt}`} ancho>
          {chips.length === 0
            ? <div style={{ fontSize: 13 }}>No hay gastos registrados en este período con estos filtros.</div>
            : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                {chips.map(([ico, t, s]) => (
                  <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#FFFDF3', border: '1px solid #E3D79A', borderRadius: 12, padding: '10px 12px' }}>
                    <div style={{ fontSize: 24, lineHeight: 1 }}>{ico}</div>
                    <div><div style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.3 }}>{t}</div><div style={{ fontSize: 12, color: '#6b6652', marginTop: 2 }}>{s}</div></div>
                  </div>
                ))}
              </div>}
        </Detalle>

        {/* 2. cuándo se gasta */}
        <Panel titulo={`Gasto por ${NOMBRE_GRAN[gran]}`} nota={comparar ? `Línea punteada: ${cmp === 'periodo' ? ANT[gran] : anio - 1} · toca una barra para ver sus movimientos` : 'Toca una barra para ver sus movimientos'}>
          <ComposedChart data={k.serie} margin={{ top: 18, right: 6 }} barCategoryGap="22%">
            {degradados}{rejilla}{ejeX}{ejeY}{tip}
            <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
            <Bar dataKey="v" name="Gasto" fill="url(#gRojo)" radius={[6, 6, 0, 0]} cursor="pointer" onClick={(_, i) => verSerie(i)}>
              {etiquetas && <LabelList dataKey="v" position="top" formatter={fmtEt} style={{ fontSize: 10, fontWeight: 700 }} />}
            </Bar>
            {comparar && <Line dataKey="p" name={cmp === 'periodo' ? 'Período anterior' : String(anio - 1)} type="monotone" stroke={C.naranja} strokeWidth={2.5} strokeDasharray="5 4" dot={false} connectNulls />}
          </ComposedChart>
        </Panel>

        {/* 3. mapa de bloques */}
        {k.porCat.length === 0
          ? <Detalle titulo="Mapa de gastos"><div style={{ fontSize: 13 }}>No hay gastos en este período.</div></Detalle>
          : <Panel titulo="Mapa de gastos" nota="Cada bloque es una categoría, más grande = más gasto · toca uno" alto={300}>
              <Treemap data={k.porCat.map((c) => ({ name: c.name, value: c.value }))} dataKey="value" nameKey="name" isAnimationActive={false}
                content={<CeldaMapa total={k.total} sel={fCat} onPick={verCat} />}>
                {tip}
              </Treemap>
            </Panel>}

        {/* 4. calendario de calor */}
        <Detalle titulo={`Calendario de gasto · ${MESES[k.M]} ${anio}`}>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>Más rojo = más gasto ese día · toca un día para ver qué se pagó</div>
          <Calendario anio={anio} M={k.M} porDia={k.porDia} onPick={verDia} />
        </Detalle>

        {/* 5. lo que más cambió */}
        <Panel titulo={`Lo que más cambió vs ${k.refEtq}`} nota="Rojo = gastaste más · Verde = gastaste menos · toca una barra" alto={Math.max(240, k.cambios.length * 34 + 70)}>
          <BarChart data={k.cambios} layout="vertical" margin={{ right: 60, left: 6 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
            {tip}
            <ReferenceLine x={0} stroke="#333" />
            <Bar dataKey="delta" name="Cambio" radius={[4, 4, 4, 4]} cursor="pointer" onClick={(e) => verCat(nombreDe(e))}>
              {k.cambios.map((c, i) => <Cell key={i} fill={c.delta > 0 ? C.rojo : C.verde} />)}
              <LabelList dataKey="delta" position="right" formatter={(x) => (x > 0 ? '+' : '') + compacto(x)} style={{ fontSize: 10.5, fontWeight: 700 }} />
            </Bar>
          </BarChart>
        </Panel>

        {/* 6. a quién se le paga */}
        <Detalle titulo="¿A quién le pagas más?">
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 6 }}>Quien recibe el pago · toca uno para ver todo lo que se le pagó</div>
          {k.porQuien.length === 0 ? <div style={{ fontSize: 13 }}>No hay pagos en este período.</div> : k.porQuien.slice(0, 8).map((p, i) => (
            <div key={p.name} onClick={() => verQuien(p.name)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 6px', borderRadius: 10, cursor: 'pointer', borderBottom: '1px dashed #E3D79A', background: fProv === p.name ? '#FBEFC8' : 'transparent' }}>
              <div style={{ width: 24, height: 24, borderRadius: 12, background: PIE[i % PIE.length], color: '#fff', fontWeight: 900, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{i + 1}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                <div style={{ height: 6, borderRadius: 3, background: '#eadfa9', marginTop: 4 }}><div style={{ width: (p.value / k.porQuien[0].value) * 100 + '%', height: '100%', borderRadius: 3, background: PIE[i % PIE.length] }} /></div>
              </div>
              <div style={{ textAlign: 'right' }}><b style={{ fontSize: 13 }}>{compacto(p.value)}</b><div style={{ fontSize: 11, color: '#6b6652' }}>{p.n} pago{p.n === 1 ? '' : 's'}</div></div>
            </div>
          ))}
        </Detalle>

        {/* 7. forma de pago */}
        <Detalle titulo="¿Con qué se pagó?">
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>Efectivo o la cuenta de donde salió el dinero · toca un tramo</div>
          {k.porPago.length === 0 ? <div style={{ fontSize: 13 }}>No hay pagos en este período.</div> : (
            <>
              <div style={{ display: 'flex', height: 38, borderRadius: 10, overflow: 'hidden', background: '#eadfa9' }}>
                {k.porPago.map((p, i) => {
                  const w = k.totPago > 0 ? (p.value / k.totPago) * 100 : 0
                  return (
                    <div key={p.name} onClick={() => verPago(p.name)} title={`${p.name}: ${$(p.value)}`} style={{ width: w + '%', background: PIE[i % PIE.length], opacity: fPago && fPago !== p.name ? 0.35 : 1, cursor: 'pointer', color: '#fff', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {w > 12 ? `${pct1(w)} %` : ''}
                    </div>
                  )
                })}
              </div>
              <div style={{ marginTop: 10 }}>
                {k.porPago.map((p, i) => (
                  <div key={p.name} onClick={() => verPago(p.name)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', cursor: 'pointer', borderBottom: '1px dashed #E3D79A' }}>
                    <span style={{ width: 11, height: 11, borderRadius: 3, background: PIE[i % PIE.length], display: 'inline-block' }} />
                    <span style={{ flex: 1, fontWeight: 700, fontSize: 13 }}>{p.name}</span>
                    <b style={{ fontSize: 13 }}>{$(p.value)}</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </Detalle>

        {/* 8. comparativo mensual por categoría */}
        <Panel titulo={`Mes a mes: en qué se fue el dinero · ${anio}`} nota="Cinco categorías principales y el resto · toca un tramo para ver ese mes y categoría">
          <BarChart data={k.apilado} margin={{ top: 10, right: 6 }} barCategoryGap="20%">
            {rejilla}<XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}{tip}
            <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
            {[...k.topCats, 'Otras'].map((c, i) => (
              <Bar key={c} dataKey={c} stackId="a" fill={c === 'Otras' ? '#BDB8A5' : PIE[i % PIE.length]} cursor="pointer" onClick={(_, idx) => verApilado(idx, c)}>
                {k.apilado.map((_, j) => <Cell key={j} fillOpacity={mes === null || mes === j ? 1 : 0.35} />)}
              </Bar>
            ))}
          </BarChart>
        </Panel>

        {/* 9. fuera de gastos */}
        <Detalle titulo={`Fuera de gastos · ${periodoTxt}`}>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>Salió dinero, pero no es gasto: es costo de producción o pago de deudas. No se suma arriba para no contarlo dos veces.</div>
          {[['Compras de materia prima', k.compras, k.comprasR, 'Compras del período'], ['Pagos a proveedores (abonos)', k.abonos, k.abonosR, 'Pagos a proveedores']].map(([n, val, filas, t]) => (
            <div key={n} onClick={() => filas.length && ver(t, periodoTxt, filas, { dim: 'quien', aparte: true })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', borderBottom: '1px dashed #E3D79A', cursor: filas.length ? 'pointer' : 'default' }}>
              <div style={{ flex: 1 }}><div style={{ fontWeight: 800, fontSize: 13.5 }}>{n}</div><div style={{ fontSize: 11.5, color: '#6b6652' }}>{filas.length} registro{filas.length === 1 ? '' : 's'}</div></div>
              <div style={{ fontWeight: 900, fontSize: 18 }}>{$(val)}</div>
            </div>
          ))}
        </Detalle>

        {/* 10. resumen por categoría */}
        <Detalle titulo={`Resumen por categoría · ${periodoTxt}`} alto={380}>
          <Tabla cols={['Categoría', 'Mov.', 'Total', '% del total', `Vs ${k.refEtq}`]}
            filas={[...k.porCat.map((c) => {
              const p = k.refPorCat[c.name] || 0, vv = variacion(c.value, p)
              return [c.name, String(c.n), $(c.value), k.total > 0 ? `${pct1((c.value / k.total) * 100)} %` : '—', p > 0 ? `${vv >= 0 ? '+' : '-'}${pct1(Math.abs(vv))} %` : 'Nuevo']
            }), ['Total', String(sum(k.porCat, 'n')), $(k.total), '100 %', v == null ? '—' : `${v >= 0 ? '+' : '-'}${pct1(Math.abs(v))} %`]]} />
        </Detalle>

        {/* 11. detalle de cada movimiento */}
        <Detalle titulo={`Movimientos de gasto · ${periodoTxt}${movs.length > 300 ? ' (los 300 más recientes)' : ''}`} alto={380} ancho>
          <div className="no-print" style={{ marginBottom: 8 }}>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar categoría, quién recibe o concepto…" style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cdbf7a', width: 300, maxWidth: '100%' }} />
          </div>
          {movs.length === 0
            ? <div style={{ fontSize: 13 }}>No hay gastos con estos filtros.</div>
            : <Tabla cols={cols} izq={[1, 2, 3, 4]}
                filas={[...movs.slice(0, 300).map((r) => [fechaBonita(r.fecha), r.categoria, r.quien, r.forma, r.concepto || '—', $(r.monto)]), ['Total', '', '', '', '', $(sum(movs, 'monto'))]]} />}
        </Detalle>
      </DashboardBase>
      {dr && <VentanaDetalle {...dr} onClose={() => setDr(null)} />}
    </>
  )
}

/* =====================================================================
   ESTADO DE RESULTADOS y COSTOS Y RENTABILIDAD POR PRODUCTO
   Los dos comparten los mismos datos (ventas, producciones, compras y egresos).
   ===================================================================== */

// Cómo se clasifica cada categoría de gasto dentro del estado de resultados.
// Para mover una categoría de grupo (o clasificar una nueva) se cambia aquí; las que no estén en la lista
// van a "Gastos de administración y operación".
export const GRUPOS_RES = {
  costo: 'Otros costos de producción',
  venta: 'Gastos de ventas y distribución',
  admin: 'Gastos de administración y operación',
  nomina: 'Nómina',
  noop: 'Préstamos y otros no operacionales',
}
const CLASIFICACION = {
  'NÓMINA': 'nomina',
  'MANTENIMIENTO': 'admin',
  'PRESTAMO': 'noop',
  'COLOR CARAMELO PARDO': 'costo', 'BOLSAS D Y C': 'costo', 'DELANTALES PROD': 'costo', 'INSUMOS': 'costo',
  'INCENTIVO VENTA': 'venta', 'GASOLINA': 'venta', 'DOMICILIO': 'venta',
}
const claseDe = (cat) => CLASIFICACION[String(cat || '').trim().toUpperCase()] || null
export const MARGEN_BUENO = 30, MARGEN_JUSTO = 15 // % de margen para pintar verde / amarillo / rojo
export const colorMargen = (m) => (m == null ? '#A5A5A5' : m >= MARGEN_BUENO ? C.verde : m >= MARGEN_JUSTO ? '#E6A800' : C.rojo)

/* ---------- datos ---------- */
let CACHE_RES = null
let EN_CURSO_RES = null
function cargarResultados() {
  if (CACHE_RES && Date.now() - CACHE_RES.t < VIG) return Promise.resolve(CACHE_RES.d)
  if (!EN_CURSO_RES) {
    EN_CURSO_RES = (async () => {
      const q = (t, c) => supabase.from(t).select(c).range(0, 9999)
      const [ve, vi, pr, pi, lo, ci, pd, ig, eg] = await Promise.all([
        q('ventas', 'id,folio,creado_en,total,descuento,estado,cliente_nombre'),
        q('venta_items', 'venta_id,producto_id,nombre_producto,cantidad,subtotal'),
        q('producciones', 'id,folio,fecha_produccion'),
        q('produccion_items', 'id,produccion_id,producto_id,nombre_producto,cantidad_producida,costo_mezcla_asignado'),
        q('produccion_lotes_mp', 'produccion_item_id,insumo_id,nombre_insumo,codigo_lote,cantidad_usada'),
        q('compra_items', 'codigo_lote,costo_unitario'),
        q('productos', 'id,nombre,costo_promedio,ultimo_costo'),
        q('ingresos', 'id,fecha,monto,venta_id,concepto'),
        cargarGastos(),
      ])
      const error = [ve, vi, pr, pi, lo, ci, pd, ig].map((x) => x.error?.message).find(Boolean) || eg.error || null

      // costo de cada lote de materia prima = promedio de lo que costó en las compras; si no aparece, el costo del insumo
      const costoLote = {}
      ;(ci.data || []).forEach((x) => { if (!x.codigo_lote) return; const o = costoLote[x.codigo_lote] || (costoLote[x.codigo_lote] = { s: 0, n: 0 }); o.s += Number(x.costo_unitario) || 0; o.n += 1 })
      const cLote = (c) => (costoLote[c] ? costoLote[c].s / costoLote[c].n : 0)
      const prodById = {}
      ;(pd.data || []).forEach((p) => { prodById[p.id] = p })
      const cInsumo = (id) => { const p = prodById[id]; return p ? (Number(p.costo_promedio) > 0 ? Number(p.costo_promedio) : Number(p.ultimo_costo) || 0) : 0 }
      const fechaProd = {}
      ;(pr.data || []).forEach((p) => { fechaProd[p.id] = String(p.fecha_produccion || '').slice(0, 10) })

      // materia prima gastada en cada producto fabricado
      const mpItem = {}
      ;(lo.data || []).forEach((l) => {
        const cant = Number(l.cantidad_usada) || 0, c = cant * (cLote(l.codigo_lote) || cInsumo(l.insumo_id))
        const o = mpItem[l.produccion_item_id] || (mpItem[l.produccion_item_id] = { costo: 0, ins: {} })
        o.costo += c
        const n = l.nombre_insumo || 'Insumo'
        const a = o.ins[n] || (o.ins[n] = { cant: 0, costo: 0 })
        a.cant += cant; a.costo += c
      })
      // costo por unidad de cada producto terminado = (materia prima + mezcla) / unidades producidas, con todo lo producido
      const prodStats = {}
      const itemsProd = (pi.data || []).map((x) => {
        const mp = mpItem[x.id]?.costo || 0, mz = Number(x.costo_mezcla_asignado) || 0, cant = Number(x.cantidad_producida) || 0
        const o = prodStats[x.producto_id] || (prodStats[x.producto_id] = { id: x.producto_id, nombre: x.nombre_producto || 'Sin nombre', producido: 0, mp: 0, mezcla: 0, ins: {} })
        o.producido += cant; o.mp += mp; o.mezcla += mz
        Object.entries(mpItem[x.id]?.ins || {}).forEach(([n, v]) => { const a = o.ins[n] || (o.ins[n] = { cant: 0, costo: 0 }); a.cant += v.cant; a.costo += v.costo })
        return { id: x.id, fecha: fechaProd[x.produccion_id] || '', producto: o.nombre, cant, mp, mezcla: mz, ins: mpItem[x.id]?.ins || {} }
      })
      Object.values(prodStats).forEach((o) => { o.unitMP = o.producido > 0 ? o.mp / o.producido : 0; o.unitMezcla = o.producido > 0 ? o.mezcla / o.producido : 0; o.unit = o.unitMP + o.unitMezcla })

      // ventas con su costo (las ANT- son cartera de antes del sistema: no tienen productos y no cuentan como venta del período)
      const itemsPorVenta = {}
      ;(vi.data || []).forEach((x) => { (itemsPorVenta[x.venta_id] = itemsPorVenta[x.venta_id] || []).push(x) })
      const validas = (ve.data || []).filter((v) => String(v.estado || '').toLowerCase() !== 'anulado')
      const esAnt = (v) => String(v.folio || '').startsWith('ANT-')
      const ventas = validas.filter((v) => !esAnt(v)).map((v) => {
        const items = (itemsPorVenta[v.id] || []).map((x) => {
          const cant = Number(x.cantidad) || 0, valor = Number(x.subtotal) || 0, ps = prodStats[x.producto_id]
          const ok = !!(ps && ps.unit > 0)
          return { pid: x.producto_id, nombre: x.nombre_producto || 'Sin nombre', cant, valor, costoU: ok ? ps.unit : null, costo: ok ? cant * ps.unit : 0 }
        })
        return { id: v.id, folio: v.folio || '', fecha: diaBogota(v.creado_en), cliente: v.cliente_nombre || 'Sin cliente', total: Number(v.total) || 0, descuento: Number(v.descuento) || 0, items, costo: sum(items, 'costo'), sinCosto: sum(items.filter((i) => i.costoU == null), 'valor') }
      })
      const gastos = eg.filas.filter((r) => r.tipo === 'gasto').map((r) => ({ ...r, grupo: claseDe(r.categoria) || 'admin' }))
      const d = {
        error, ventas, prodStats, itemsProd, gastos,
        anterior: { n: validas.filter(esAnt).length, total: sum(validas.filter(esAnt), 'total') },
        sinClasificar: [...new Set(gastos.filter((r) => !claseDe(r.categoria)).map((r) => r.categoria))],
        otrosIng: (ig.data || []).filter((r) => !r.venta_id).map((r) => ({ id: r.id, fecha: String(r.fecha || '').slice(0, 10), monto: Number(r.monto) || 0, concepto: r.concepto || '' })),
      }
      if (!error) CACHE_RES = { t: Date.now(), d }
      return d
    })().finally(() => { EN_CURSO_RES = null })
  }
  return EN_CURSO_RES
}
export function useDatosRes() {
  const vacio = { ventas: [], prodStats: {}, itemsProd: [], gastos: [], otrosIng: [], anterior: { n: 0, total: 0 }, sinClasificar: [], error: null }
  const [d, setD] = useState(() => (CACHE_RES ? { ...CACHE_RES.d, cargando: false } : { ...vacio, cargando: true }))
  useEffect(() => {
    let vivo = true
    cargarResultados().then((x) => { if (vivo) setD({ ...x, cargando: false }) })
    return () => { vivo = false }
  }, [])
  return d
}

/* ---------- cálculos ---------- */
export function resumenPeriodo(d, y, m) {
  const vs = d.ventas.filter((v) => enPer(v.fecha, y, m))
  const gs = d.gastos.filter((r) => enPer(r.fecha, y, m))
  const por = (g) => sum(gs.filter((r) => r.grupo === g), 'monto')
  const ventas = sum(vs, 'total'), costoProd = sum(vs, 'costo'), otrosCostos = por('costo')
  const costoVentas = costoProd + otrosCostos, bruta = ventas - costoVentas
  const gv = por('venta'), ga = por('admin'), gn = por('nomina')
  const operacional = bruta - gv - ga - gn
  const otros = d.otrosIng.filter((r) => enPer(r.fecha, y, m))
  const otrosIng = sum(otros, 'monto'), noop = por('noop')
  return { vs, gs, otros, ventas, costoProd, otrosCostos, costoVentas, bruta, gv, ga, gn, operacional, otrosIng, noop, neto: operacional + otrosIng - noop, sinCosto: sum(vs, 'sinCosto') }
}

// líneas del estado de resultados (mejorSi: si subir es bueno o malo, para pintar la variación)
const lineasDe = (r) => [
  { k: 'ventas', n: 'Ventas netas', v: r.ventas, tipo: 'total', mejorSi: 'alto' },
  { k: 'costoProd', n: '(−) Costo de los productos vendidos', v: -r.costoProd, mejorSi: 'bajo' },
  { k: 'otrosCostos', n: '(−) Otros costos de producción (insumos y empaque)', v: -r.otrosCostos, mejorSi: 'bajo' },
  { k: 'bruta', n: '= Utilidad bruta', v: r.bruta, tipo: 'total', mejorSi: 'alto' },
  { k: 'gv', n: '(−) Gastos de ventas y distribución', v: -r.gv, mejorSi: 'bajo' },
  { k: 'ga', n: '(−) Gastos de administración y operación', v: -r.ga, mejorSi: 'bajo' },
  { k: 'gn', n: '(−) Nómina', v: -r.gn, mejorSi: 'bajo' },
  { k: 'operacional', n: '= Resultado operacional', v: r.operacional, tipo: 'total', mejorSi: 'alto' },
  { k: 'otrosIng', n: '(+) Otros ingresos', v: r.otrosIng, mejorSi: 'alto' },
  { k: 'noop', n: '(−) Préstamos y otros no operacionales', v: -r.noop, mejorSi: 'bajo' },
  { k: 'neto', n: '= Utilidad neta', v: r.neto, tipo: 'total', mejorSi: 'alto' },
]

function calcResultados(d, anio, mes) {
  const act = resumenPeriodo(d, anio, mes)
  const [ry, rm] = mes === null ? [anio - 1, null] : mes > 0 ? [anio, mes - 1] : [anio - 1, 11]
  const ref = resumenPeriodo(d, ry, rm)
  const refEtq = mes === null ? String(anio - 1) : MESES[rm] + (mes === 0 ? ' ' + ry : '')
  const mensual = MESES.map((m, i) => { const r = resumenPeriodo(d, anio, i); return { mes: m, Ventas: r.ventas, Bruta: r.bruta, Operacional: r.operacional, Neta: r.neto, r } })
  // cascada: de las ventas a la utilidad neta
  const pasos = []
  let run = 0
  const total = (nombre, v, k) => { pasos.push({ nombre, rango: [Math.min(0, v), Math.max(0, v)], txt: compacto(v), tipo: 'total', v, k }); run = v }
  const delta = (nombre, v, k) => { const nuevo = run + v; pasos.push({ nombre, rango: [Math.min(run, nuevo), Math.max(run, nuevo)], txt: (v >= 0 ? '+' : '−') + compacto(Math.abs(v)), tipo: v >= 0 ? 'suma' : 'resta', v, k }); run = nuevo }
  total('Ventas netas', act.ventas, 'ventas')
  delta('Costo de ventas', -act.costoVentas, 'costoVentas')
  total('Utilidad bruta', act.bruta, 'bruta')
  delta('Gastos de ventas', -act.gv, 'gv'); delta('Gastos de admón.', -act.ga, 'ga'); delta('Nómina', -act.gn, 'gn')
  total('Resultado operacional', act.operacional, 'operacional')
  delta('Otros (neto)', act.otrosIng - act.noop, 'otrosIng')
  total('Utilidad neta', act.neto, 'neto')
  return { act, ref, refEtq, mensual, pasos, lineas: lineasDe(act), lineasRef: lineasDe(ref) }
}

// ventas -> una fila por producto (con su costo y margen)
export function porProducto(vs, prodStats) {
  const g = {}
  vs.forEach((v) => v.items.forEach((i) => {
    const o = g[i.pid] || (g[i.pid] = { pid: i.pid, nombre: i.nombre, cant: 0, valor: 0, costo: 0, valorSinCosto: 0 })
    o.cant += i.cant; o.valor += i.valor; o.costo += i.costo
    if (i.costoU == null) o.valorSinCosto += i.valor
  }))
  return Object.values(g).map((o) => {
    const ps = prodStats[o.pid]
    const conCosto = o.valorSinCosto === 0 && !!(ps && ps.unit > 0)
    const utilidad = conCosto ? o.valor - o.costo : null
    return { ...o, conCosto, utilidad, margen: conCosto && o.valor > 0 ? (utilidad / o.valor) * 100 : null, precio: o.cant > 0 ? o.valor / o.cant : 0, unit: ps?.unit || 0, unitMP: ps?.unitMP || 0, unitMezcla: ps?.unitMezcla || 0 }
  }).sort((a, b) => b.valor - a.valor)
}

const topPor = (rows, keyFn, valFn, n = 6) => {
  const g = {}
  rows.forEach((r) => { const k = keyFn(r); g[k] = (g[k] || 0) + valFn(r) })
  return Object.entries(g).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, n)
}

/* ---------- SECCIÓN: Estado de resultados ---------- */
const AYUDA_BRUTA = 'Utilidad bruta = ventas netas − costo de ventas. Es lo que queda de cada venta después de pagar lo que costó fabricar el producto. El costo de ventas es el costo por unidad de cada producto (materia prima de los lotes + mezcla) por las unidades vendidas, más los otros insumos y empaque que pagaste como gasto.'
const AYUDA_OPER = 'Resultado operacional = utilidad bruta − gastos de ventas, de administración y nómina. Es lo que gana el negocio con su operación normal, antes de préstamos y otros ingresos.'
const AYUDA_NETA = 'Utilidad neta = resultado operacional + otros ingresos − préstamos y otros no operacionales. Es el resultado final del período. OJO: es utilidad causada (cuenta las ventas cuando se facturan, cobradas o no), no es dinero en caja; para eso está Flujo de caja.'

function Resultados({ anio, setAnio, mes, setMes }) {
  const d = useDatosRes()
  const [dr, setDr] = useState(null)
  const k = useMemo(() => calcResultados(d, anio, mes), [d, anio, mes])
  if (d.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los datos del estado de resultados: {d.error}</div>

  const a = k.act
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const pv = (v) => (a.ventas > 0 ? (v / a.ventas) * 100 : null)
  const pTxt = (v) => (a.ventas > 0 ? `${pct1((v / a.ventas) * 100)} %` : '—')
  const abrir = (o) => setDr({ izq: [], ...o })
  const delta = (v, p) => { const x = variacion(Math.abs(v), Math.abs(p)); return x == null ? null : x }

  const verVentas = () => abrir({
    titulo: 'Ventas netas', subtitulo: periodoTxt,
    kpis: [['Ventas netas', $(a.ventas)], ['Facturas', String(a.vs.length)], ['Ticket promedio', a.vs.length ? $(a.ventas / a.vs.length) : '—']],
    desglose: { titulo: 'Por cliente', items: topPor(a.vs, (v) => v.cliente, (v) => v.total) },
    cols: ['Fecha', 'Folio', 'Cliente', 'Venta', 'Costo', 'Utilidad'], izq: [1, 2],
    filas: [...[...a.vs].sort(porFechaDesc).slice(0, 300).map((v) => [fechaBonita(v.fecha), v.folio, v.cliente, $(v.total), v.sinCosto > 0 ? 'Sin costo' : $(v.costo), v.sinCosto > 0 ? '—' : $(v.total - v.costo)]), ['Total', '', '', $(a.ventas), $(a.costoProd), '']],
  })
  const verCostoProd = () => {
    const ps = porProducto(a.vs, d.prodStats)
    abrir({
      titulo: 'Costo de los productos vendidos', subtitulo: `${periodoTxt} · costo por unidad × unidades vendidas`,
      kpis: [['Costo de productos', $(a.costoProd)], ['Ventas de esos productos', $(sum(ps.filter((p) => p.conCosto), 'valor'))], ['Sin costo conocido', $(a.sinCosto)]],
      desglose: { titulo: 'Por producto', items: ps.filter((p) => p.conCosto).map((p) => ({ name: p.nombre, value: p.costo })).slice(0, 6) },
      cols: ['Producto', 'Unidades', 'Costo por unidad', 'Costo total', 'Venta'], izq: [0],
      filas: [...ps.map((p) => [p.nombre, String(Math.round(p.cant)), p.conCosto ? $(p.unit) : 'Sin costo', p.conCosto ? $(p.costo) : '—', $(p.valor)]), ['Total', '', '', $(a.costoProd), $(sum(ps, 'valor'))]],
    })
  }
  const verGastos = (grupo, titulo) => {
    const rows = a.gs.filter((r) => r.grupo === grupo)
    abrir({
      titulo, subtitulo: `${periodoTxt} · egresos registrados como gasto`,
      kpis: [['Total', $(sum(rows, 'monto'))], ['Movimientos', String(rows.length)], ['De las ventas', pTxt(sum(rows, 'monto'))]],
      desglose: { titulo: 'Por categoría', items: agrupa(rows, 'categoria').slice(0, 6) },
      cols: ['Fecha', 'Categoría', 'Quién recibe', 'Concepto', 'Monto'], izq: [1, 2, 3],
      filas: [...[...rows].sort(porFechaDesc).map((r) => [fechaBonita(r.fecha), r.categoria, r.quien, r.concepto || '—', $(r.monto)]), ['Total', '', '', '', $(sum(rows, 'monto'))]],
    })
  }
  const verOtros = () => abrir({
    titulo: 'Otros ingresos', subtitulo: `${periodoTxt} · ingresos que no vienen de una venta`,
    kpis: [['Total', $(a.otrosIng)], ['Movimientos', String(a.otros.length)]],
    cols: ['Fecha', 'Concepto', 'Monto'], izq: [1],
    filas: [...a.otros.map((r) => [fechaBonita(r.fecha), r.concepto || '—', $(r.monto)]), ['Total', '', $(a.otrosIng)]],
  })
  const verCalculo = (clave) => {
    const i = k.lineas.findIndex((l) => l.k === clave)
    abrir({
      titulo: k.lineas[i].n.replace('= ', ''), subtitulo: `${periodoTxt} · así se calcula`,
      kpis: [['Valor', $(k.lineas[i].v)], ['Margen sobre ventas', pTxt(k.lineas[i].v)]],
      cols: ['Concepto', 'Valor', '% de ventas'], izq: [0],
      filas: k.lineas.slice(0, i + 1).map((l) => [l.n, $(l.v), pTxt(l.v)]),
    })
  }
  const verMes = (i) => {
    const m = k.mensual[i], ls = lineasDe(m.r)
    abrir({
      titulo: `Estado de resultados · ${MESES[i]} ${anio}`, subtitulo: 'Todo el mes en una tabla',
      kpis: [['Ventas', $(m.r.ventas)], ['Utilidad bruta', $(m.r.bruta)], ['Utilidad neta', $(m.r.neto)]],
      cols: ['Concepto', 'Valor', '% de ventas'], izq: [0],
      filas: ls.map((l) => [l.n, $(l.v), m.r.ventas > 0 ? `${pct1((l.v / m.r.ventas) * 100)} %` : '—']),
      filtrar: { texto: `Ver solo ${MESES[i]} en todo el reporte`, fn: () => setMes(i) },
    })
  }
  const abrirLinea = (c) => {
    if (c === 'ventas') verVentas()
    else if (c === 'costoProd') verCostoProd()
    else if (c === 'costoVentas') verCalculo('otrosCostos')
    else if (c === 'otrosCostos') verGastos('costo', GRUPOS_RES.costo)
    else if (c === 'gv') verGastos('venta', GRUPOS_RES.venta)
    else if (c === 'ga') verGastos('admin', GRUPOS_RES.admin)
    else if (c === 'gn') verGastos('nomina', GRUPOS_RES.nomina)
    else if (c === 'noop') verGastos('noop', GRUPOS_RES.noop)
    else if (c === 'otrosIng') verOtros()
    else verCalculo(c)
  }

  const kpi = (label, v, color, ayuda, serieKey) => (
    <Kpi label={label} value={$(v)} color={color} sub={a.ventas > 0 ? `${pct1((v / a.ventas) * 100)} % de las ventas` : null} subColor={v < 0 ? C.rojo : null} ayuda={ayuda} serie={serieKey ? k.mensual.map((m) => ({ v: m[serieKey] })) : null} />
  )
  const dVentas = delta(a.ventas, k.ref.ventas)
  const cien = [
    ['Costo de los productos', a.costoProd, C.rojo], ['Otros costos de producción', a.otrosCostos, '#B85450'], ['Gastos de ventas', a.gv, C.naranja],
    ['Administración y operación', a.ga, '#E6A800'], ['Nómina', a.gn, '#7F6000'], ['Préstamos y no operacionales', a.noop, '#A5A5A5'],
  ].filter((x) => x[1] > 0)
  const gastoTotal = sum(cien.map((x) => ({ v: x[1] })), 'v') - a.otrosIng
  const escala = Math.max(a.ventas, gastoTotal, 1)

  const avisos = []
  if (d.anterior.n > 0) avisos.push(`${d.anterior.n} factura${d.anterior.n === 1 ? '' : 's'} de cartera anterior al sistema (folios ANT-, ${$(d.anterior.total)}) no cuentan como ventas del período.`)
  if (a.sinCosto > 0) avisos.push(`${$(a.sinCosto)} de las ventas son de productos sin producción registrada: no tienen costo, así que la utilidad se ve más alta de lo real.`)
  if (d.sinClasificar.length) avisos.push(`Categorías de gasto sin clasificar (van a administración): ${d.sinClasificar.join(', ')}. Se clasifican en CLASIFICACION, arriba en ReporteFinanzas2.jsx.`)
  avisos.push('Toca cualquier barra, línea o mes para ver de dónde sale.')

  return (
    <>
      <DashboardBase
        titulo="Estado de resultados"
        anio={anio} setAnio={setAnio} mes={mes} setMes={setMes}
        lateral={(fila) => <ResumenLateral anio={anio} mes={mes} fila={fila} extra={[['UTILIDAD NETA', $(a.neto), a.neto >= 0 ? '#C9E4B4' : '#F4B1B1', a.ventas > 0 ? `${pct1((a.neto / a.ventas) * 100)} % de las ventas` : null]]} />}
        exportar={{
          archivo: `estado-resultados-${anio}${mes !== null ? '-' + MESES[mes] : ''}`,
          hojas: [
            { nombre: 'Estado de resultados', cols: ['Concepto', periodoTxt, '% de ventas', k.refEtq], tipos: ['texto', 'moneda', 'texto', 'moneda'], filas: k.lineas.map((l, i) => [l.n.startsWith('=') ? 'Total ' + l.n.slice(2) : l.n, l.v, pTxt(l.v), k.lineasRef[i].v]) },
            { nombre: 'Mes a mes', cols: ['Mes', 'Ventas', 'Utilidad bruta', 'Resultado operacional', 'Utilidad neta'], filas: [...k.mensual.map((m) => [m.mes, m.Ventas, m.Bruta, m.Operacional, m.Neta]), ['Total', sum(k.mensual, 'Ventas'), sum(k.mensual, 'Bruta'), sum(k.mensual, 'Operacional'), sum(k.mensual, 'Neta')]] },
            { nombre: 'Ventas', cols: ['Fecha', 'Folio', 'Cliente', 'Venta', 'Costo'], tipos: ['texto', 'texto', 'texto', 'moneda', 'moneda'], filas: [...[...a.vs].sort(porFechaDesc).map((v) => [fechaBonita(v.fecha), v.folio, v.cliente, v.total, v.costo]), ['Total', '', '', a.ventas, a.costoProd]] },
            { nombre: 'Gastos clasificados', cols: ['Grupo', 'Fecha', 'Categoría', 'Quién recibe', 'Monto'], tipos: ['texto', 'texto', 'texto', 'texto', 'moneda'], filas: [...a.gs.map((r) => [GRUPOS_RES[r.grupo], fechaBonita(r.fecha), r.categoria, r.quien, r.monto]), ['Total', '', '', '', sum(a.gs, 'monto')]] },
          ],
        }}
        kpis={<>
          <Kpi label="Ventas netas" value={$(a.ventas)} color={C.azul} sub={dVentas == null ? `Sin datos de ${k.refEtq}` : `${a.ventas >= k.ref.ventas ? '▲' : '▼'} ${pct1(dVentas)}% vs ${k.refEtq}`} subColor={dVentas == null ? null : a.ventas >= k.ref.ventas ? '#0a7a3d' : C.rojo} serie={k.mensual.map((m) => ({ v: m.Ventas }))} />
          {kpi('Utilidad bruta', a.bruta, C.verde, AYUDA_BRUTA, 'Bruta')}
          {kpi('Resultado operacional', a.operacional, '#7F6000', AYUDA_OPER, 'Operacional')}
          {kpi('Utilidad neta', a.neto, a.neto >= 0 ? '#2E9E5B' : C.rojo, AYUDA_NETA, 'Neta')}
        </>}
        nota={<div style={{ fontSize: 12, lineHeight: 1.5 }}>{avisos.join(' ')}</div>}
      >
        {/* 1. cascada */}
        <div style={{ gridColumn: '1 / -1' }}>
          <Panel titulo={`De las ventas a la utilidad neta · ${periodoTxt}`} nota="Verde suma, rojo resta, azul es un resultado · toca una barra para ver de dónde sale" alto={300}>
            <BarChart data={k.pasos} margin={{ top: 22, right: 8 }} barCategoryGap="14%">
              {rejilla}<XAxis dataKey="nombre" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}
              <ReferenceLine y={0} stroke="#333" />
              <Bar dataKey="rango" name="Valor" radius={[6, 6, 6, 6]} cursor="pointer" onClick={(_, i) => abrirLinea(k.pasos[i].k)}>
                {k.pasos.map((p, i) => <Cell key={i} fill={p.tipo === 'total' ? (p.v >= 0 ? C.azul : C.rojo) : p.tipo === 'suma' ? C.verde : C.rojo} />)}
                <LabelList dataKey="txt" position="top" style={{ fontSize: 10.5, fontWeight: 800 }} />
              </Bar>
            </BarChart>
          </Panel>
        </div>

        {/* 2. de cada $100 */}
        <Detalle titulo="De cada $100 que vendes…">
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 10 }}>Dónde se va cada peso de {periodoTxt} y cuánto te queda</div>
          {a.ventas <= 0 ? <div style={{ fontSize: 13 }}>No hay ventas en este período.</div> : (
            <>
              <div style={{ display: 'flex', height: 36, borderRadius: 10, overflow: 'hidden', background: '#eadfa9' }}>
                {cien.map(([n, v, c]) => <div key={n} title={`${n}: ${$(v)}`} style={{ width: (v / escala) * 100 + '%', background: c }} />)}
                {a.neto > 0 && <div title={`Te quedan ${$(a.neto)}`} style={{ width: (a.neto / escala) * 100 + '%', background: C.verde }} />}
              </div>
              <div style={{ marginTop: 10 }}>
                {[...cien, ['Te quedan (utilidad neta)', a.neto, a.neto >= 0 ? C.verde : C.rojo]].map(([n, v, c]) => (
                  <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 4px', borderBottom: '1px dashed #E3D79A' }}>
                    <span style={{ width: 11, height: 11, borderRadius: 3, background: c, display: 'inline-block' }} />
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>{n}</span>
                    <b style={{ fontSize: 13 }}>${Math.round((v / a.ventas) * 100).toLocaleString('es-CO')}</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </Detalle>

        {/* 3. evolución mensual */}
        <Panel titulo={`Mes a mes · ${anio}`} nota="Barras: ventas · líneas: utilidades · toca un mes para ver su estado de resultados">
          <ComposedChart data={k.mensual} margin={{ top: 14, right: 8 }}>
            {degradados}{rejilla}<XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}{tip}
            <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
            <ReferenceLine y={0} stroke="#333" />
            <Bar dataKey="Ventas" fill="url(#gAzul)" radius={[6, 6, 0, 0]} cursor="pointer" onClick={(_, i) => verMes(i)}>
              {k.mensual.map((_, i) => <Cell key={i} fillOpacity={mes === null || mes === i ? 1 : 0.35} />)}
            </Bar>
            <Line dataKey="Bruta" name="Utilidad bruta" type="monotone" stroke={C.verde} strokeWidth={2.5} dot={{ r: 3 }} />
            <Line dataKey="Operacional" name="Resultado operacional" type="monotone" stroke={C.naranja} strokeWidth={2.5} dot={{ r: 3 }} />
            <Line dataKey="Neta" name="Utilidad neta" type="monotone" stroke="#7F6000" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 3 }} />
          </ComposedChart>
        </Panel>

        {/* 4. el estado de resultados */}
        <Detalle titulo={`Estado de resultados · ${periodoTxt}`} ancho>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>{['Concepto', periodoTxt, '% de ventas', `Vs ${k.refEtq}`].map((c, i) => <th key={c} style={{ background: C.dorado, padding: '7px 10px', textAlign: i ? 'right' : 'left', fontWeight: 800 }}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {k.lineas.map((l, i) => {
                const x = delta(l.v, k.lineasRef[i].v), alto = x != null && x > 0
                const bueno = x == null ? null : l.mejorSi === 'alto' ? l.v >= k.lineasRef[i].v : Math.abs(l.v) <= Math.abs(k.lineasRef[i].v)
                return (
                  <tr key={l.k} onClick={() => abrirLinea(l.k)} style={{ cursor: 'pointer', background: l.tipo === 'total' ? '#FBEFC8' : 'transparent', fontWeight: l.tipo === 'total' ? 800 : 500, borderBottom: '1px dashed #E3D79A' }}>
                    <td style={{ padding: '7px 10px', paddingLeft: l.tipo === 'total' ? 10 : 22 }}>{l.n}</td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: l.tipo === 'total' && l.v < 0 ? C.rojo : 'inherit' }}>{$(l.v)}</td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: '#6b6652' }}>{pTxt(l.v)}</td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', color: bueno == null ? '#6b6652' : bueno ? '#0a7a3d' : C.rojo }}>{x == null ? '—' : `${alto ? '▲' : '▼'} ${pct1(Math.abs(x))} %`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginTop: 8, lineHeight: 1.45 }}>Es utilidad causada: las ventas cuentan cuando se facturan, se hayan cobrado o no. El costo de los productos usa el costo por unidad de cada producto, calculado con la materia prima de los lotes que se usaron en la producción más la mezcla. Toca una línea para ver el detalle.</div>
        </Detalle>
      </DashboardBase>
      {dr && <VentanaDetalle {...dr} onClose={() => setDr(null)} />}
    </>
  )
}

/* ---------- SECCIÓN: Costos y rentabilidad por producto ---------- */
function calcCostos(d, anio, mes, fProd) {
  const vs = d.ventas.filter((v) => enPer(v.fecha, anio, mes))
  const todos = porProducto(vs, d.prodStats)
  const lista = fProd ? todos.filter((p) => p.nombre === fProd) : todos
  const conCosto = lista.filter((p) => p.conCosto)
  const valor = sum(conCosto, 'valor'), costo = sum(conCosto, 'costo'), utilidad = valor - costo
  // en qué se fue la materia prima de lo que se produjo en el período
  const prod = d.itemsProd.filter((x) => enPer(x.fecha, anio, mes) && (!fProd || x.producto === fProd))
  const ins = {}
  prod.forEach((x) => Object.entries(x.ins).forEach(([n, v]) => { const o = ins[n] || (ins[n] = { name: n, value: 0, cant: 0 }); o.value += v.costo; o.cant += v.cant }))
  const insumos = Object.values(ins).sort((a, b) => b.value - a.value)
  const top = insumos.slice(0, 7)
  if (insumos.length > 7) top.push({ name: 'Otros insumos', value: sum(insumos.slice(7), 'value'), cant: 0 })
  const mejorMargen = [...conCosto].filter((p) => p.margen != null).sort((a, b) => b.margen - a.margen)
  return {
    vs, todos, lista, conCosto, sinCosto: lista.filter((p) => !p.conCosto), valor, costo, utilidad, margen: valor > 0 ? (utilidad / valor) * 100 : null,
    insumos: top, costoProd: sum(prod, 'mp') + sum(prod, 'mezcla'), nProd: prod.length,
    mejor: mejorMargen[0] || null, peor: mejorMargen[mejorMargen.length - 1] || null, masUtilidad: [...conCosto].sort((a, b) => b.utilidad - a.utilidad)[0] || null,
  }
}

function Costos({ anio, setAnio, mes, setMes }) {
  const d = useDatosRes()
  const [fProd, setFProd] = useState(null)
  const [dr, setDr] = useState(null)
  const k = useMemo(() => calcCostos(d, anio, mes, fProd), [d, anio, mes, fProd])
  if (d.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los datos de costos: {d.error}</div>

  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const mTxt = (m) => (m == null ? 'Sin costo' : `${pct1(m)} %`)
  const abrir = (o) => setDr({ izq: [], ...o })
  const verProducto = (p) => {
    const ps = d.prodStats[p.pid]
    const filas = []
    k.vs.forEach((v) => v.items.filter((i) => i.pid === p.pid).forEach((i) => filas.push([fechaBonita(v.fecha), v.folio, v.cliente, String(Math.round(i.cant)), $(i.valor)])))
    abrir({
      titulo: p.nombre, subtitulo: `${periodoTxt} · ventas y costo de este producto`,
      kpis: [['Unidades vendidas', String(Math.round(p.cant))], ['Ventas', $(p.valor)], ['Costo por unidad', p.conCosto ? $(p.unit) : 'Sin costo'], ['Utilidad', p.conCosto ? $(p.utilidad) : '—'], ['Margen', mTxt(p.margen)], ['Precio promedio', $(p.precio)]],
      desglose: ps ? { titulo: 'En qué se va el costo (toda la producción de este producto)', items: Object.entries(ps.ins).map(([name, v]) => ({ name, value: v.costo })).sort((a, b) => b.value - a.value).slice(0, 6) } : null,
      cols: ['Fecha', 'Folio', 'Cliente', 'Unidades', 'Venta'], izq: [1, 2],
      filas: filas.length ? filas.slice(0, 300) : [['—', '', 'No hay ventas', '', '']],
      filtrar: { texto: `Ver solo ${p.nombre} en todo el reporte`, fn: () => setFProd(p.nombre) },
    })
  }
  const verInsumo = (n) => {
    const filas = []
    d.itemsProd.filter((x) => enPer(x.fecha, anio, mes) && (!fProd || x.producto === fProd) && x.ins[n]).forEach((x) => filas.push([fechaBonita(x.fecha), x.producto, String(Math.round(x.ins[n].cant)), $(x.ins[n].costo)]))
    abrir({
      titulo: `Insumo: ${n}`, subtitulo: `${periodoTxt} · lo que se usó al producir`,
      kpis: [['Costo en el período', $(sum(filas.map((f) => ({ v: Number(String(f[3]).replace(/\D/g, '')) })), 'v'))], ['Producciones', String(filas.length)]],
      cols: ['Fecha', 'Producto', 'Cantidad usada', 'Costo'], izq: [1], filas: filas.length ? filas.slice(0, 300) : [['—', 'Sin datos', '', '']],
    })
  }

  const cards = k.lista
  const chips = []
  if (k.mejor) chips.push(['🏆', `${k.mejor.nombre} deja el mejor margen`, `${pct1(k.mejor.margen)} % · gana ${$(k.mejor.precio - k.mejor.unit)} por unidad`])
  if (k.masUtilidad) chips.push(['💰', `${k.masUtilidad.nombre} es el que más utilidad deja`, `${$(k.masUtilidad.utilidad)} en ${periodoTxt}`])
  if (k.peor && k.peor !== k.mejor) chips.push(['⚠️', `${k.peor.nombre} es el de menor margen`, `${pct1(k.peor.margen)} % · cuesta ${$(k.peor.unit)} y se vende a ${$(k.peor.precio)}`])
  if (k.sinCosto.length) chips.push(['❓', `${k.sinCosto.length} producto${k.sinCosto.length === 1 ? '' : 's'} sin costo`, k.sinCosto.map((p) => p.nombre).join(', ') + ': no tienen producción registrada'])

  const anatomia = k.conCosto.slice(0, 8).map((p) => ({ name: p.nombre.length > 22 ? p.nombre.slice(0, 21) + '…' : p.nombre, completo: p.nombre, pid: p.pid, 'Materia prima': Math.round(p.unitMP), Mezcla: Math.round(p.unitMezcla), Utilidad: Math.max(0, Math.round(p.precio - p.unit)) }))
  const puntos = k.conCosto.filter((p) => p.margen != null).map((p) => ({ ...p, z: Math.max(1, Math.abs(p.utilidad)) }))
  const cols = ['Producto', 'Unidades', 'Precio prom.', 'Costo por unidad', 'Ventas', 'Costo', 'Utilidad', 'Margen']

  return (
    <>
      <DashboardBase
        titulo="Costos y rentabilidad por producto"
        anio={anio} setAnio={setAnio} mes={mes} setMes={setMes}
        filtros={[{ titulo: 'Producto', opciones: k.todos.map((p) => p.nombre), valor: fProd, onChange: setFProd }]}
        lateral={(fila) => <ResumenLateral anio={anio} mes={mes} fila={fila} extra={[['UTILIDAD DE PRODUCTOS', $(k.utilidad), k.utilidad >= 0 ? '#C9E4B4' : '#F4B1B1', k.margen == null ? null : `Margen ${pct1(k.margen)} %`]]} />}
        exportar={{
          archivo: `costos-productos-${anio}${mes !== null ? '-' + MESES[mes] : ''}`,
          hojas: [
            { nombre: 'Rentabilidad', cols, tipos: ['texto', 'numero', 'moneda', 'moneda', 'moneda', 'moneda', 'moneda', 'texto'], filas: [...k.lista.map((p) => [p.nombre, Math.round(p.cant), p.precio, p.conCosto ? p.unit : null, p.valor, p.conCosto ? p.costo : null, p.conCosto ? p.utilidad : null, mTxt(p.margen)]), ['Total', Math.round(sum(k.lista, 'cant')), null, null, sum(k.lista, 'valor'), k.costo, k.utilidad, mTxt(k.margen)]] },
            { nombre: 'Costo por insumo', cols: ['Insumo', 'Cantidad usada', 'Costo'], tipos: ['texto', 'numero', 'moneda'], filas: [...k.insumos.map((x) => [x.name, Math.round(x.cant), x.value]), ['Total', null, sum(k.insumos, 'value')]] },
          ],
        }}
        kpis={<>
          <Kpi label="Ventas de productos" value={$(k.valor)} color={C.azul} sub={`${k.conCosto.length} producto${k.conCosto.length === 1 ? '' : 's'} con costo`} />
          <Kpi label="Costo de lo vendido" value={$(k.costo)} color={C.rojo} ayuda="Costo por unidad de cada producto × unidades vendidas. El costo por unidad sale de la materia prima de los lotes usados en la producción (al precio al que se compraron) más la mezcla, dividido entre las unidades producidas." />
          <Kpi label="Utilidad bruta" value={$(k.utilidad)} color={C.verde} subColor={k.utilidad < 0 ? C.rojo : null} sub={k.margen == null ? null : `Margen ${pct1(k.margen)} %`} />
          <Kpi label="Producido en el período" value={$(k.costoProd)} color={C.naranja} sub={`${k.nProd} producto${k.nProd === 1 ? '' : 's'} fabricado${k.nProd === 1 ? '' : 's'}`} ayuda="Lo que costó fabricar lo que se produjo en el período (materia prima + mezcla), se haya vendido o no." />
        </>}
        nota={<div style={{ fontSize: 12 }}>Margen: verde desde {MARGEN_BUENO} %, amarillo desde {MARGEN_JUSTO} %, rojo por debajo. Toca un producto o una gráfica para ver el detalle.</div>}
      >
        {/* 1. frases */}
        <Detalle titulo={`Lo que dicen tus productos · ${periodoTxt}`} ancho>
          {chips.length === 0
            ? <div style={{ fontSize: 13 }}>No hay ventas de productos en este período.</div>
            : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {chips.map(([ico, t, s]) => (
                  <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#FFFDF3', border: '1px solid #E3D79A', borderRadius: 12, padding: '10px 12px' }}>
                    <div style={{ fontSize: 24, lineHeight: 1 }}>{ico}</div>
                    <div><div style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.3 }}>{t}</div><div style={{ fontSize: 12, color: '#6b6652', marginTop: 2 }}>{s}</div></div>
                  </div>
                ))}
              </div>}
        </Detalle>

        {/* 2. tarjetas de producto */}
        <Detalle titulo="Cada producto, su costo y su margen" ancho>
          <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>La barra muestra de qué se compone el precio de venta: costo y utilidad · toca una tarjeta</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 }}>
            {cards.map((p) => {
              const c = colorMargen(p.margen), precio = Math.max(p.precio, 1)
              const wMP = Math.min(100, (p.unitMP / precio) * 100), wMz = Math.min(100 - wMP, (p.unitMezcla / precio) * 100), wU = Math.max(0, 100 - wMP - wMz)
              return (
                <div key={p.pid} onClick={() => verProducto(p)} style={{ cursor: 'pointer', background: '#FFFDF3', border: '1px solid #E3D79A', borderTop: `6px solid ${c}`, borderRadius: 12, padding: '10px 12px', opacity: fProd && fProd !== p.nombre ? 0.4 : 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 12.5, lineHeight: 1.25, minHeight: 32 }}>{p.nombre}</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 28, fontWeight: 900, color: c }}>{p.margen == null ? '—' : `${pct1(p.margen)} %`}</span>
                    <span style={{ fontSize: 11, color: '#6b6652' }}>margen</span>
                  </div>
                  <div style={{ display: 'flex', height: 9, borderRadius: 5, overflow: 'hidden', background: '#eadfa9', margin: '6px 0 4px' }}>
                    {p.conCosto && <><div style={{ width: wMP + '%', background: C.naranja }} /><div style={{ width: wMz + '%', background: '#9DA7B3' }} /><div style={{ width: wU + '%', background: C.verde }} /></>}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#6b6652' }}>
                    <span>Cuesta {p.conCosto ? $(p.unit) : '—'}</span><span>Vende {$(p.precio)}</span>
                  </div>
                  <div style={{ fontSize: 11.5, marginTop: 3 }}><b>{Math.round(p.cant).toLocaleString('es-CO')}</b> und · {p.conCosto ? <>gana <b>{$(p.utilidad)}</b></> : 'sin costo'}</div>
                </div>
              )
            })}
          </div>
          <div style={{ fontSize: 11, color: '#6b6652', marginTop: 8 }}><span style={{ color: C.naranja, fontWeight: 800 }}>■</span> materia prima · <span style={{ color: '#9DA7B3', fontWeight: 800 }}>■</span> mezcla · <span style={{ color: C.verde, fontWeight: 800 }}>■</span> utilidad</div>
        </Detalle>

        {/* 3. mapa de rentabilidad */}
        <Panel titulo="Mapa de rentabilidad" nota="Hacia la derecha se vende más, hacia arriba deja más margen · el tamaño es la utilidad · toca un punto" alto={320}>
          <ScatterChart margin={{ top: 14, right: 24, bottom: 8, left: 0 }}>
            {rejilla}
            <XAxis type="number" dataKey="cant" name="Unidades" tickFormatter={compacto} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
            <YAxis type="number" dataKey="margen" name="Margen" tickFormatter={(v) => v + '%'} width={44} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
            <ZAxis type="number" dataKey="z" range={[120, 900]} />
            <ReferenceLine y={MARGEN_BUENO} stroke="#00B050" strokeDasharray="4 4" />
            <ReferenceLine y={MARGEN_JUSTO} stroke="#E6A800" strokeDasharray="4 4" />
            <Tooltip content={({ active, payload }) => (active && payload && payload.length ? (
              <div style={{ background: '#fff', border: '1px solid #eadfa9', borderRadius: 10, padding: '8px 12px', fontSize: 12.5, boxShadow: '0 6px 18px rgba(60,45,0,.18)' }}>
                <b>{payload[0].payload.nombre}</b><div>{Math.round(payload[0].payload.cant)} und · margen {pct1(payload[0].payload.margen)} %</div><div>Utilidad {$(payload[0].payload.utilidad)}</div>
              </div>) : null)} />
            <Scatter data={puntos} cursor="pointer" onClick={(e) => { const p = e?.payload || e; if (p && p.pid) verProducto(p) }}>
              {puntos.map((p, i) => <Cell key={i} fill={colorMargen(p.margen)} fillOpacity={0.8} />)}
            </Scatter>
          </ScatterChart>
        </Panel>

        {/* 4. anatomía del precio */}
        <Panel titulo="¿De qué se compone el precio?" nota="Por cada unidad vendida: materia prima + mezcla + lo que te queda · toca una barra" alto={320}>
          <BarChart data={anatomia} layout="vertical" margin={{ right: 16 }}>
            {rejilla}
            <XAxis type="number" tickFormatter={compacto} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 10.5, fontWeight: 600 }} axisLine={false} tickLine={false} />
            {tip}
            <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
            {[['Materia prima', C.naranja], ['Mezcla', '#9DA7B3'], ['Utilidad', C.verde]].map(([key, fill]) => (
              <Bar key={key} dataKey={key} stackId="a" fill={fill} cursor="pointer" onClick={(e) => { const p = k.conCosto.find((x) => x.pid === (e.payload?.pid ?? e.pid)); if (p) verProducto(p) }} />
            ))}
          </BarChart>
        </Panel>

        {/* 5. en qué se va la materia prima */}
        {k.insumos.length === 0
          ? <Detalle titulo="¿En qué se va la materia prima?"><div style={{ fontSize: 13 }}>No hay producción registrada en este período.</div></Detalle>
          : <Panel titulo="¿En qué se va la materia prima?" nota={`Lo que costó fabricar en ${periodoTxt}, por insumo · toca una porción`} alto={320}>
              <PieChart>
                <Pie data={k.insumos} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="70%" paddingAngle={2} cursor="pointer" onClick={(e) => { const n = nombreDe(e); if (n && n !== 'Otros insumos') verInsumo(n) }}
                  label={({ percent }) => (percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : '')} labelLine={false}>
                  {k.insumos.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
                </Pie>
                {tip}
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </Panel>}

        {/* 6. detalle */}
        <Detalle titulo={`Rentabilidad por producto · ${periodoTxt}`} alto={380} ancho>
          <Tabla cols={cols} izq={[0]}
            filas={[...k.lista.map((p) => [p.nombre, String(Math.round(p.cant)), $(p.precio), p.conCosto ? $(p.unit) : 'Sin costo', $(p.valor), p.conCosto ? $(p.costo) : '—', p.conCosto ? $(p.utilidad) : '—', mTxt(p.margen)]),
              ['Total', String(Math.round(sum(k.lista, 'cant'))), '', '', $(sum(k.lista, 'valor')), $(k.costo), $(k.utilidad), mTxt(k.margen)]]} />
        </Detalle>
      </DashboardBase>
      {dr && <VentanaDetalle {...dr} onClose={() => setDr(null)} />}
    </>
  )
}

/* ---------- router: ReportesHome le pasa la vista elegida ---------- */
export const VISTAS_FINANZAS2 = ['gastos', 'resultados', 'costos']

export default function ReporteFinanzas2({ vista, ...props }) {
  if (vista === 'gastos') return <Gastos {...props} />
  if (vista === 'resultados') return <Resultados {...props} />
  if (vista === 'costos') return <Costos {...props} />
  return null
}