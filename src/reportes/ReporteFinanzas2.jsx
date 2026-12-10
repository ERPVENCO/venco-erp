import { useEffect, useMemo, useState } from 'react'
import {
  BarChart, Bar, ComposedChart, Line, Treemap, Cell,
  XAxis, YAxis, Legend, LabelList, ReferenceLine,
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
   Aquí van: Egresos y gastos (id 'gastos'). Después se suman
   Estado de resultados ('resultados') y Costos por producto ('costos').
   Para agregar una vista: escribe su componente, súmala al router del final
   y a VISTAS_FINANZAS2, y agrégala a `secciones` de Finanzas en ReportesHome.
   ===================================================================== */

const pct1 = (v) => v.toLocaleString('es-CO', { maximumFractionDigits: 1 })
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
const enPer = (f, y, m) => { const p = partes(f); return p[0] === y && (m === null || p[1] - 1 === m) }
const sumPago = (r, n) => r.pagos.reduce((s, p) => (p[0] === n ? s + p[1] : s), 0)
const porFechaDesc = (a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)
const agrupa = (rows, key) => {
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

/* ---------- router: ReportesHome le pasa la vista elegida ---------- */
export const VISTAS_FINANZAS2 = ['gastos']

export default function ReporteFinanzas2({ vista, ...props }) {
  if (vista === 'gastos') return <Gastos {...props} />
  return null
}
