import { useEffect, useMemo, useState } from 'react'
import {
  ResponsiveContainer, BarChart, Bar, ComposedChart, Line, Area, AreaChart, Cell, RadialBarChart, RadialBar, PolarAngleAxis,
  XAxis, YAxis, Tooltip, Legend, LabelList, ReferenceLine, ReferenceDot,
} from 'recharts'
import { supabase } from '../supabase'
import {
  C, PIE, MESES, $, compacto, sum, variacion, caja, rejilla, ejeY, tip, degradados,
  Kpi, Panel, Detalle, Tabla, Segmentado, VentanaDetalle,
  useDatosFinanzas, useCartera, useTope, motorSaldos, sigDia, iso, partes, fechaBonita, diaBogota, diasEntre,
  botonAccion, descargarXLSX, imprimirPagina, CSS_IMPRESION, sombraSuave,
} from './ReporteFinanzas'
import {
  useDatosRes, resumenPeriodo, GRUPOS_RES, enPer, agrupa, porFechaDesc, porProducto, MARGEN_JUSTO, colorMargen, pct1,
} from './ReporteFinanzas2'

/* =====================================================================
   PARTE 3 DE FINANZAS
   Presupuesto vs ejecución ('presupuesto'), Indicadores financieros ('indicadores') y el Dashboard final ('dashboard').
   Cada pantalla tiene su propio diseño (no usan la barra lateral de los otros reportes):
   · Presupuesto: franja de meses, medidores, tarjetas de avance y ritmo del mes.
   · Indicadores: cuatro familias con pestañas, simulador y punto de equilibrio.
   · Dashboard: tablero de mando con puntaje de salud financiera, mosaico de tarjetas y alertas.
   ===================================================================== */

const VIG = 2 * 60 * 1000
const hoyDia = () => diaBogota(new Date().toISOString())
const ENTRE = (hoy, f, n) => { const x = diasEntre(hoy, String(f).slice(0, 10)); return x >= 0 && x < n } // ¿fue en los últimos n días?

/* ---------- piezas comunes ---------- */
// Medidor semicircular (0 a 100 %)
function Medidor({ pct, color, texto, sub, alto = 150 }) {
  const v = Math.max(0, Math.min(100, pct || 0))
  return (
    <div style={{ textAlign: 'center' }}>
      <div className="pbi-chart" style={{ position: 'relative', height: alto }}>
        <ResponsiveContainer>
          <RadialBarChart cx="50%" cy="88%" innerRadius="115%" outerRadius="165%" data={[{ name: 'v', value: v, fill: color }]} startAngle={180} endAngle={0}>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="value" background={{ fill: '#eadfa9' }} cornerRadius={10} isAnimationActive={false} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, fontSize: 30, fontWeight: 900, color, lineHeight: 1 }}>{texto}</div>
      </div>
      {sub && <div style={{ fontSize: 12, color: '#6b6652', marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

// Franja de meses: 'Año' + 12 chips, cada uno con una barrita de color (estado) opcional
function FranjaMeses({ mes, setMes, estados = [], textos = [] }) {
  const chip = (activo) => ({ cursor: 'pointer', borderRadius: 12, padding: '6px 4px 5px', textAlign: 'center', background: activo ? C.marca : '#FFFDF3', color: activo ? '#fff' : C.texto, border: `1px solid ${activo ? C.marca : '#E3D79A'}`, boxShadow: activo ? sombraSuave : 'none' })
  return (
    <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(54px, 1fr))', gap: 6, overflowX: 'auto' }}>
      {[null, ...MESES.keys()].map((i) => (
        <div key={String(i)} onClick={() => setMes(mes === i ? null : i)} style={chip(mes === i)}>
          <div style={{ fontWeight: 900, fontSize: 12.5 }}>{i === null ? 'Año' : MESES[i]}</div>
          <div style={{ height: 5, borderRadius: 3, margin: '4px 8px 2px', background: i === null || !estados[i] ? (mes === i ? 'rgba(255,255,255,.5)' : '#eadfa9') : estados[i] }} />
          <div style={{ fontSize: 10.5, fontWeight: 700, minHeight: 13, opacity: 0.85 }}>{i === null ? '' : textos[i] || ''}</div>
        </div>
      ))}
    </div>
  )
}

const AccionesFin = ({ onExcel, children }) => (
  <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
    {children}
    {onExcel && <button onClick={onExcel} style={botonAccion}>⬇ Excel (.xlsx)</button>}
    <button onClick={imprimirPagina} style={botonAccion}>🖨 Imprimir / PDF</button>
  </div>
)

const SelectorAnio = ({ anio, setAnio }) => (
  <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} style={{ padding: '6px 10px', borderRadius: 8, fontWeight: 800, border: '1px solid #E3D79A', background: '#fff' }}>
    {[0, 1, 2].map((i) => { const y = new Date().getFullYear() - i; return <option key={y}>{y}</option> })}
  </select>
)

const EncabezadoImp = ({ titulo, subtitulo }) => (
  <div className="solo-print" style={{ display: 'none' }}>
    <div style={{ fontSize: 20, fontWeight: 900 }}>Ahumados M&Y · {titulo}</div>
    <div style={{ fontSize: 12, marginBottom: 8 }}>{subtitulo} · Generado el {new Date().toLocaleDateString('es-CO')}</div>
  </div>
)

/* =====================================================================
   PRESUPUESTO VS EJECUCIÓN
   ===================================================================== */
const SQL_PRES = `create table if not exists presupuestos (
  id uuid primary key default gen_random_uuid(),
  anio int not null,
  mes int not null check (mes between 1 and 12),
  tipo text not null check (tipo in ('ventas','gasto')),
  concepto text not null default '',
  valor numeric not null default 0,
  creado_en timestamptz default now(),
  unique (anio, mes, tipo, concepto)
);
alter table presupuestos disable row level security;`

function usePresupuesto(anio) {
  const [e, setE] = useState({ rows: [], error: null, cargando: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let vivo = true
    supabase.from('presupuestos').select('mes,tipo,concepto,valor').eq('anio', anio).range(0, 9999).then((r) => {
      if (vivo) setE({ rows: r.error ? [] : (r.data || []).map((x) => ({ mes: Number(x.mes), tipo: x.tipo, concepto: x.concepto, valor: Number(x.valor) || 0 })), error: r.error ? r.error.message : null, cargando: false })
    })
    return () => { vivo = false }
  }, [anio, tick])
  return { ...e, recargar: () => setTick((t) => t + 1) }
}

// estado de una línea: en gastos conviene gastar menos de lo presupuestado; en ventas, vender más
const ESTADO_COLOR = { ok: '#2E9E5B', cerca: '#E6A800', pasado: '#E5252A', sin: '#A5A5A5' }
const estadoDe = (tipo, p) => (p == null ? 'sin' : tipo === 'ventas' ? (p >= 100 ? 'ok' : p >= 70 ? 'cerca' : 'pasado') : (p <= 90 ? 'ok' : p <= 100 ? 'cerca' : 'pasado'))
const TEXTO_ESTADO = { gasto: { ok: 'Vas bien', cerca: 'Cerca del límite', pasado: 'Te pasaste', sin: 'Sin presupuesto' }, ventas: { ok: 'Meta cumplida', cerca: 'Casi', pasado: 'Por debajo', sin: 'Sin presupuesto' } }

export function calcPres(d, rows, anio, mes) {
  const hoy = hoyDia(), [hy, hm] = partes(hoy)
  const desde = mes ?? 0
  const hasta = mes !== null ? mes : anio === hy ? hm - 1 : anio < hy ? 11 : -1
  const mesesPer = hasta >= desde ? Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i) : []
  const gast = d.gastos.filter((r) => partes(r.fecha)[0] === anio)
  const vent = d.ventas.filter((r) => partes(r.fecha)[0] === anio)
  const delMes = (arr, i) => arr.filter((r) => partes(r.fecha)[1] - 1 === i)
  const realMes = (tipo, c) => MESES.map((_, i) => (tipo === 'ventas' ? sum(delMes(vent, i), 'total') : sum(delMes(gast, i).filter((r) => r.categoria === c), 'monto')))
  const presMes = (tipo, c) => MESES.map((_, i) => sum(rows.filter((r) => r.tipo === tipo && r.concepto === c && r.mes === i + 1), 'valor'))
  const nombres = [...new Set([...gast.map((r) => r.categoria), ...rows.filter((r) => r.tipo === 'gasto').map((r) => r.concepto)])].sort()
  const lineas = [['ventas', 'Ventas'], ...nombres.map((c) => ['gasto', c])].map(([tipo, concepto]) => {
    const rm = realMes(tipo, concepto), pm = presMes(tipo, concepto)
    const real = mesesPer.reduce((s, i) => s + rm[i], 0), pres = mesesPer.reduce((s, i) => s + pm[i], 0)
    const pct = pres > 0 ? (real / pres) * 100 : null
    return { tipo, concepto, rm, pm, real, pres, presAnio: pm.reduce((s, v) => s + v, 0), dif: real - pres, pct, estado: estadoDe(tipo, pct) }
  }).filter((l) => l.pres > 0 || l.real > 0 || l.presAnio > 0)
  const gastos = lineas.filter((l) => l.tipo === 'gasto'), ventasL = lineas.find((l) => l.tipo === 'ventas')
  const conPres = gastos.filter((l) => l.pres > 0)
  const gReal = sum(conPres, 'real'), gPres = sum(conPres, 'pres')
  const gPct = gPres > 0 ? (gReal / gPres) * 100 : null
  // estado de cada mes (para la franja): gastos con presupuesto de ese mes
  const mesInfo = MESES.map((_, i) => {
    const cp = gastos.filter((l) => l.pm[i] > 0)
    const rr = sum(cp.map((l) => ({ v: l.rm[i] })), 'v'), pp = sum(cp.map((l) => ({ v: l.pm[i] })), 'v')
    const p = pp > 0 ? (rr / pp) * 100 : null
    return { p, estado: i > hasta && mes === null ? 'sin' : estadoDe('gasto', p) }
  })
  // ritmo del mes: gasto acumulado día a día contra el presupuesto repartido en partes iguales
  const mr = mes ?? (anio === hy ? hm - 1 : null)
  let ritmo = null
  if (mr !== null) {
    const dias = new Date(anio, mr + 1, 0).getDate()
    const cats = new Set(gastos.filter((l) => l.pm[mr] > 0).map((l) => l.concepto))
    const presMr = sum(gastos.map((l) => ({ v: l.pm[mr] })), 'v')
    if (presMr > 0) {
      const dia = Array(dias).fill(0)
      delMes(gast, mr).filter((r) => cats.has(r.categoria)).forEach((r) => { dia[partes(r.fecha)[2] - 1] += r.monto })
      const tope = anio === hy && mr === hm - 1 ? partes(hoy)[2] : dias
      let ac = 0
      ritmo = { mes: mr, pres: presMr, datos: Array.from({ length: dias }, (_, k) => { ac += dia[k]; return { dia: k + 1, Real: k < tope ? ac : null, Ideal: (presMr * (k + 1)) / dias } }), acum: dia.slice(0, tope).reduce((s, v) => s + v, 0), tope, dias }
    }
  }
  return { lineas, gastos, ventasL, mesesPer, hasta, gReal, gPres, gPct, sinPres: sum(gastos.filter((l) => !(l.pres > 0)), 'real'), mesInfo, ritmo, hayPres: rows.length > 0, desde }
}

function ModalPresupuesto({ anio, conceptos, rows, sugerir, onClose, onGuardado }) {
  const [sel, setSel] = useState('ventas|Ventas')
  const [vals, setVals] = useState(MESES.map(() => ''))
  const [todos, setTodos] = useState('')
  const [clave, setClave] = useState('')
  const [msg, setMsg] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [tipo, concepto] = [sel.split('|')[0], sel.split('|').slice(1).join('|')]
  useEffect(() => {
    setVals(MESES.map((_, i) => { const f = rows.find((x) => x.tipo === tipo && x.concepto === concepto && x.mes === i + 1); return f ? String(f.valor) : '' }))
  }, [sel, rows])
  const guardar = async () => {
    if (clave !== '1234') return setMsg('Contraseña incorrecta.')
    const filas = vals.map((v, i) => (v === '' ? null : { anio, mes: i + 1, tipo, concepto, valor: Number(v) || 0 })).filter(Boolean)
    if (!filas.length) return setMsg('Escribe al menos un valor.')
    setGuardando(true)
    const r = await supabase.from('presupuestos').upsert(filas, { onConflict: 'anio,mes,tipo,concepto' })
    setGuardando(false)
    if (r.error) return setMsg('No se pudo guardar: ' + r.error.message)
    onGuardado()
  }
  const campo = { padding: 6, borderRadius: 6, border: '1px solid #bbb', width: '100%', boxSizing: 'border-box' }
  const sug = sugerir(tipo, concepto)
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 3100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.crema, borderRadius: 16, padding: 20, width: 600, maxWidth: '100%', maxHeight: '92vh', overflowY: 'auto', boxShadow: sombraSuave }}>
        <div style={{ fontWeight: 900, fontSize: 20, marginBottom: 10 }}>Fijar presupuesto {anio}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ flex: '1 1 230px' }}>
            <div style={{ fontWeight: 800, fontSize: 12 }}>Presupuesto de</div>
            <select value={sel} onChange={(e) => setSel(e.target.value)} style={campo}>
              {conceptos.map(([t, c]) => <option key={t + c} value={t + '|' + c}>{t === 'ventas' ? 'Ventas (meta)' : 'Gasto: ' + c}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 230px' }}>
            <div style={{ fontWeight: 800, fontSize: 12 }}>Mismo valor para todos los meses</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="number" value={todos} onChange={(e) => setTodos(e.target.value)} style={campo} />
              <button onClick={() => todos !== '' && setVals(MESES.map(() => todos))} style={{ background: C.dorado, border: 'none', borderRadius: 6, fontWeight: 800, padding: '0 12px', cursor: 'pointer' }}>Aplicar</button>
            </div>
          </div>
        </div>
        <button onClick={() => sug > 0 && setVals(MESES.map(() => String(sug)))} disabled={!(sug > 0)} style={{ ...botonAccion, marginBottom: 12, opacity: sug > 0 ? 1 : 0.5 }}>
          ✨ Sugerir con el promedio de los últimos 3 meses {sug > 0 ? `(${$(sug)})` : '(sin datos)'}
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {MESES.map((m, i) => (
            <div key={m}>
              <div style={{ fontWeight: 800, fontSize: 12 }}>{m}</div>
              <input type="number" value={vals[i]} onChange={(e) => setVals(vals.map((x, k) => (k === i ? e.target.value : x)))} style={campo} />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'end', marginTop: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px' }}>
            <div style={{ fontWeight: 800, fontSize: 12 }}>Contraseña</div>
            <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} style={campo} />
          </div>
          <button onClick={onClose} style={{ background: '#fff', border: '1px solid #bbb', borderRadius: 8, padding: '9px 16px', fontWeight: 800, cursor: 'pointer' }}>Cancelar</button>
          <button onClick={guardar} disabled={guardando} style={{ background: C.marca, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 18px', fontWeight: 800, cursor: 'pointer' }}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
        {msg && <div style={{ marginTop: 10, fontWeight: 700, color: C.rojo }}>{msg}</div>}
        <div style={{ fontSize: 11, marginTop: 10 }}>Un mes vacío no cambia su valor anterior. Para quitar un presupuesto, escribe 0. Se guarda un valor por mes y por categoría.</div>
      </div>
    </div>
  )
}

function Presupuesto({ anio, setAnio, mes, setMes }) {
  const d = useDatosRes()
  const pr = usePresupuesto(anio)
  const [modal, setModal] = useState(false)
  const [dr, setDr] = useState(null)
  const k = useMemo(() => calcPres(d, pr.rows, anio, mes), [d, pr.rows, anio, mes])
  if (d.cargando || pr.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los datos: {d.error}</div>
  const falta = pr.error && /presupuestos/i.test(pr.error)
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : k.mesesPer.length ? `${MESES[k.desde]}–${MESES[k.hasta]} ${anio}` : String(anio)
  const conceptos = [['ventas', 'Ventas'], ...[...new Set([...d.gastos.map((r) => r.categoria), ...pr.rows.filter((r) => r.tipo === 'gasto').map((r) => r.concepto)])].sort().map((c) => ['gasto', c])]
  const sugerir = (tipo, c) => {
    const [hy, hm] = partes(hoyDia()); const base = anio === hy ? hm - 1 : 12
    const ms = [1, 2, 3].map((x) => base - x).filter((i) => i >= 0)
    if (!ms.length) return 0
    const tot = ms.reduce((s, i) => s + (tipo === 'ventas' ? sum(d.ventas.filter((v) => enPer(v.fecha, anio, i)), 'total') : sum(d.gastos.filter((r) => r.categoria === c && enPer(r.fecha, anio, i)), 'monto')), 0)
    return Math.round(tot / ms.length / 1000) * 1000
  }
  const dif = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + $(Math.abs(v))

  const verLinea = (l) => {
    const rows = l.tipo === 'ventas'
      ? d.ventas.filter((v) => k.mesesPer.some((i) => enPer(v.fecha, anio, i))).map((v) => ({ fecha: v.fecha, a: v.folio, b: v.cliente, monto: v.total }))
      : d.gastos.filter((r) => r.categoria === l.concepto && k.mesesPer.some((i) => enPer(r.fecha, anio, i))).map((r) => ({ fecha: r.fecha, a: r.quien, b: r.concepto || '—', monto: r.monto }))
    rows.sort(porFechaDesc)
    setDr({
      titulo: l.tipo === 'ventas' ? 'Ventas vs meta' : l.concepto, subtitulo: `${periodoTxt} · ${TEXTO_ESTADO[l.tipo][l.estado]}`,
      kpis: [['Real', $(l.real)], ['Presupuesto', l.pres > 0 ? $(l.pres) : 'Sin presupuesto'], ['Diferencia', l.pres > 0 ? dif(l.dif) : '—'], ['Ejecución', l.pct == null ? '—' : `${pct1(l.pct)} %`]],
      cols: l.tipo === 'ventas' ? ['Fecha', 'Folio', 'Cliente', 'Monto'] : ['Fecha', 'Quién recibe', 'Concepto', 'Monto'], izq: [1, 2],
      filas: [...rows.slice(0, 300).map((r) => [fechaBonita(r.fecha), r.a, r.b, $(r.monto)]), ['Total', '', '', $(sum(rows, 'monto'))]],
      filtrar: { texto: 'Cambiar el presupuesto de esta categoría', fn: () => setModal(true) },
    })
  }
  const excel = () => descargarXLSX(`presupuesto-vs-ejecucion-${anio}`, [
    { nombre: 'Presupuesto vs real', titulo: `Presupuesto vs ejecución · ${periodoTxt}`, subtitulo: 'Ahumados M&Y', cols: ['Concepto', 'Tipo', 'Presupuesto', 'Real', 'Diferencia', '% ejecución'], tipos: ['texto', 'texto', 'moneda', 'moneda', 'moneda', 'texto'], filas: k.lineas.map((l) => [l.concepto, l.tipo === 'ventas' ? 'Meta de ventas' : 'Gasto', l.pres, l.real, l.dif, l.pct == null ? '—' : pct1(l.pct) + ' %']) },
    { nombre: 'Mes a mes', titulo: `Presupuesto y real por mes · ${anio}`, subtitulo: 'Ahumados M&Y', cols: ['Concepto', 'Tipo', ...MESES.flatMap((m) => [m + ' pres.', m + ' real'])], tipos: ['texto', 'texto', ...MESES.flatMap(() => ['moneda', 'moneda'])], filas: k.lineas.map((l) => [l.concepto, l.tipo === 'ventas' ? 'Meta de ventas' : 'Gasto', ...MESES.flatMap((_, i) => [l.pm[i], l.rm[i]])]) },
  ])

  const colG = ESTADO_COLOR[estadoDe('gasto', k.gPct)], vL = k.ventasL
  const colV = vL ? ESTADO_COLOR[vL.estado] : ESTADO_COLOR.sin
  const pasados = k.gastos.filter((l) => l.pres > 0 && l.dif > 0).sort((a, b) => b.dif - a.dif).slice(0, 5)
  const bien = k.gastos.filter((l) => l.pres > 0 && l.dif <= 0).sort((a, b) => a.dif - b.dif).slice(0, 3)

  return (
    <div className="pbi-main" style={{ display: 'grid', gap: 14 }}>
      <style>{CSS_IMPRESION}</style>
      <EncabezadoImp titulo="Presupuesto vs ejecución" subtitulo={periodoTxt} />
      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <SelectorAnio anio={anio} setAnio={setAnio} />
          <button onClick={() => setModal(true)} disabled={falta} style={{ ...botonAccion, background: C.marca, color: '#fff', border: 'none' }}>⚙ Fijar presupuesto</button>
        </div>
        <AccionesFin onExcel={k.lineas.length ? excel : null} />
      </div>

      {falta && (
        <div style={{ ...caja, borderColor: C.rojo }}>
          <b>Falta crear la tabla del presupuesto.</b> Ejecuta esto en el SQL Editor de Supabase y recarga:
          <pre style={{ background: '#fff8', padding: 10, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>{SQL_PRES}</pre>
        </div>
      )}
      {pr.error && !falta && <div style={{ ...caja, borderColor: C.rojo }}>No se pudo leer el presupuesto: {pr.error}</div>}

      <FranjaMeses mes={mes} setMes={setMes} estados={k.mesInfo.map((m) => ESTADO_COLOR[m.estado])} textos={k.mesInfo.map((m) => (m.p == null ? '' : `${Math.round(m.p)}%`))} />

      {!falta && !k.hayPres && (
        <div style={{ ...caja, textAlign: 'center', padding: 28 }}>
          <div style={{ fontSize: 40 }}>🎯</div>
          <div style={{ fontWeight: 900, fontSize: 18, margin: '4px 0' }}>Todavía no hay presupuesto para {anio}</div>
          <div style={{ fontSize: 13, color: '#6b6652', maxWidth: 520, margin: '0 auto 12px' }}>Define cuánto quieres vender y cuánto gastar en cada categoría. Te muestro, mes a mes, si vas bien o te estás pasando. En el botón puedes pedir una sugerencia con el promedio de los últimos 3 meses.</div>
          <button onClick={() => setModal(true)} style={{ ...botonAccion, background: C.marca, color: '#fff', border: 'none', padding: '10px 18px' }}>Crear el presupuesto</button>
        </div>
      )}

      {k.hayPres && (
        <>
          {/* medidores */}
          <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
            <div style={{ ...caja, minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 14.5 }}>Gastos: lo gastado vs lo presupuestado</div>
              <Medidor pct={k.gPct == null ? 0 : Math.min(100, (k.gPct / 130) * 100)} color={colG} texto={k.gPct == null ? '—' : `${Math.round(k.gPct)} %`} sub={k.gPct == null ? 'Sin presupuesto de gastos' : `${$(k.gReal)} de ${$(k.gPres)} · ${k.gReal <= k.gPres ? `te sobran ${$(k.gPres - k.gReal)}` : `te pasaste ${$(k.gReal - k.gPres)}`}`} />
              {k.sinPres > 0 && <div style={{ fontSize: 11, color: '#b36b00', fontWeight: 700, textAlign: 'center', marginTop: 4 }}>Además gastaste {$(k.sinPres)} en categorías sin presupuesto</div>}
            </div>
            <div style={{ ...caja, minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 14.5 }}>Ventas: lo vendido vs la meta</div>
              <Medidor pct={vL && vL.pct != null ? Math.min(100, vL.pct) : 0} color={colV} texto={vL && vL.pct != null ? `${Math.round(vL.pct)} %` : '—'} sub={vL && vL.pres > 0 ? `${$(vL.real)} de ${$(vL.pres)} · ${vL.real >= vL.pres ? `superas la meta por ${$(vL.real - vL.pres)}` : `faltan ${$(vL.pres - vL.real)}`}` : 'Sin meta de ventas'} />
            </div>
            <div style={{ ...caja, minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 14.5, marginBottom: 6 }}>Lo que más se pasó</div>
              {pasados.length === 0 ? <div style={{ fontSize: 13 }}>{k.gastos.some((l) => l.pres > 0) ? '🎉 Ninguna categoría se ha pasado del presupuesto.' : 'Sin categorías con presupuesto.'}</div> : pasados.map((l) => (
                <div key={l.concepto} onClick={() => verLinea(l)} style={{ cursor: 'pointer', padding: '5px 0', borderBottom: '1px dashed #E3D79A' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 800 }}><span>{l.concepto}</span><span style={{ color: C.rojo }}>+{compacto(l.dif)}</span></div>
                  <div style={{ height: 6, borderRadius: 3, background: '#eadfa9', marginTop: 3 }}><div style={{ width: Math.min(100, (l.dif / pasados[0].dif) * 100) + '%', height: '100%', borderRadius: 3, background: C.rojo }} /></div>
                </div>
              ))}
              {bien.length > 0 && <div style={{ fontSize: 11.5, color: '#0a7a3d', fontWeight: 700, marginTop: 6 }}>Ahorrando: {bien.map((l) => `${l.concepto} (${compacto(-l.dif)})`).join(' · ')}</div>}
            </div>
          </div>

          {/* ritmo del mes */}
          {k.ritmo && (
            <Panel titulo={`Ritmo de gasto de ${MESES[k.ritmo.mes]}: ¿vas más rápido de lo presupuestado?`} nota={`La línea punteada es el gasto "ideal" repartido en partes iguales (${$(k.ritmo.pres)}); la sólida es lo que llevas gastado${k.ritmo.acum > (k.ritmo.pres * k.ritmo.tope) / k.ritmo.dias ? ' · vas por encima del ritmo' : ' · vas dentro del ritmo'}`} alto={250}>
              <ComposedChart data={k.ritmo.datos} margin={{ top: 10, right: 12 }}>
                {degradados}{rejilla}<XAxis dataKey="dia" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={2} />{ejeY}{tip}
                <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
                <Area dataKey="Real" name="Gastado" type="monotone" stroke={C.rojo} strokeWidth={3} fill="url(#gRojo)" fillOpacity={0.2} connectNulls={false} dot={false} />
                <Line dataKey="Ideal" name="Ritmo presupuestado" type="monotone" stroke="#333" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                <ReferenceLine y={k.ritmo.pres} stroke={C.rojo} strokeDasharray="2 4" label={{ value: 'Presupuesto', fontSize: 10, fill: C.rojo, position: 'insideTopLeft' }} />
              </ComposedChart>
            </Panel>
          )}

          {/* tarjetas de avance */}
          <Detalle titulo={`Avance por categoría · ${periodoTxt}`} ancho>
            <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>La barra llena hasta la raya negra es el 100 % del presupuesto · toca una tarjeta para ver los movimientos</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 10 }}>
              {k.lineas.map((l) => {
                const col = ESTADO_COLOR[l.estado], escala = Math.max(100, l.pct || 0), maxM = Math.max(1, ...l.rm, ...l.pm)
                return (
                  <div key={l.tipo + l.concepto} onClick={() => verLinea(l)} style={{ cursor: 'pointer', background: '#FFFDF3', border: '1px solid #E3D79A', borderLeft: `6px solid ${col}`, borderRadius: 12, padding: '9px 12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                      <b style={{ fontSize: 13 }}>{l.tipo === 'ventas' ? '🎯 Ventas (meta)' : l.concepto}</b>
                      <span style={{ fontWeight: 900, color: col, fontSize: 13 }}>{l.pct == null ? '—' : `${Math.round(l.pct)} %`}</span>
                    </div>
                    <div style={{ position: 'relative', height: 14, borderRadius: 7, background: '#eadfa9', margin: '7px 0 4px', overflow: 'hidden' }}>
                      <div style={{ width: l.pct == null ? 0 : (l.pct / escala) * 100 + '%', height: '100%', background: col }} />
                      <div style={{ position: 'absolute', top: 0, bottom: 0, left: (100 / escala) * 100 + '%', width: 2, background: '#222' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#6b6652' }}>
                      <span>{$(l.real)} de {l.pres > 0 ? $(l.pres) : '—'}</span><span style={{ fontWeight: 800, color: col }}>{TEXTO_ESTADO[l.tipo][l.estado]}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 26, marginTop: 6 }}>
                      {l.rm.map((v, i) => <div key={i} title={`${MESES[i]}: ${$(v)}`} style={{ flex: 1, height: Math.max(2, (v / maxM) * 100) + '%', background: k.mesesPer.includes(i) ? col : '#d8cf9a', borderRadius: 2, opacity: k.mesesPer.includes(i) ? 1 : 0.7 }} />)}
                    </div>
                  </div>
                )
              })}
            </div>
          </Detalle>

          <Detalle titulo={`Presupuesto vs real · ${periodoTxt}`} alto={360} ancho>
            <Tabla cols={['Concepto', 'Presupuesto', 'Real', 'Diferencia', '% ejecución']} izq={[0]}
              filas={[...k.lineas.map((l) => [l.tipo === 'ventas' ? 'Ventas (meta)' : l.concepto, l.pres > 0 ? $(l.pres) : '—', $(l.real), l.pres > 0 ? dif(l.dif) : '—', l.pct == null ? '—' : `${pct1(l.pct)} %`]),
                ['Total gastos', $(k.gPres), $(k.gReal), k.gPres > 0 ? dif(k.gReal - k.gPres) : '—', k.gPct == null ? '—' : `${pct1(k.gPct)} %`]]} />
            <div style={{ fontSize: 11, color: '#6b6652', marginTop: 6 }}>En gastos, verde hasta el 90 % del presupuesto, amarillo hasta el 100 % y rojo si se pasa. En ventas, verde desde el 100 % de la meta y rojo bajo el 70 %.</div>
          </Detalle>
        </>
      )}
      {modal && !falta && <ModalPresupuesto anio={anio} conceptos={conceptos} rows={pr.rows} sugerir={sugerir} onClose={() => setModal(false)} onGuardado={() => { setModal(false); pr.recargar() }} />}
      {dr && <VentanaDetalle {...dr} onClose={() => setDr(null)} />}
    </div>
  )
}

/* =====================================================================
   INDICADORES FINANCIEROS
   Cuatro familias (rentabilidad, punto de equilibrio, liquidez y crecimiento), cada una con su propio visual.
   Liquidez y endeudamiento van en versión simplificada: no hay activos fijos ni deudas financieras registradas.
   ===================================================================== */
let CACHE_LIQ = null
export function useLiquidez() {
  const [d, setD] = useState(() => (CACHE_LIQ ? CACHE_LIQ.d : { inv: null, compras30: 0, error: null, cargando: true }))
  useEffect(() => {
    if (CACHE_LIQ && Date.now() - CACHE_LIQ.t < VIG) return
    let vivo = true
    ;(async () => {
      const [p, c] = await Promise.all([
        supabase.from('productos').select('stock_actual,costo_promedio,ultimo_costo').range(0, 9999),
        supabase.from('compras').select('fecha_compra,total,estado_registro').range(0, 9999),
      ])
      const hoy = hoyDia()
      const inv = p.error ? null : (p.data || []).reduce((s, x) => s + (Number(x.stock_actual) || 0) * (Number(x.costo_promedio) > 0 ? Number(x.costo_promedio) : Number(x.ultimo_costo) || 0), 0)
      const compras30 = c.error ? 0 : (c.data || []).filter((x) => !['anulado', 'anulada'].includes(String(x.estado_registro || '').toLowerCase()) && ENTRE(hoy, x.fecha_compra, 30)).reduce((s, x) => s + (Number(x.total) || 0), 0)
      const nuevo = { inv, compras30, error: p.error?.message || c.error?.message || null, cargando: false }
      if (!nuevo.error) CACHE_LIQ = { t: Date.now(), d: nuevo }
      if (vivo) setD(nuevo)
    })()
    return () => { vivo = false }
  }, [])
  return d
}

// punto de equilibrio y utilidad con ajustes (vol, precio, costo, fijos en %)
function simula(r, s) {
  const f = (x) => 1 + x / 100
  const ventas = r.ventas * f(s.vol) * f(s.precio)
  const costoV = r.costoVentas * f(s.vol) * f(s.costo)
  const gv = r.gv * f(s.vol)
  const fijos = (r.ga + r.gn) * f(s.fijos)
  const mc = ventas > 0 ? (ventas - costoV - gv) / ventas : null
  return { ventas, costoV, gv, fijos, mc, util: ventas - costoV - gv - fijos + r.otrosIng - r.noop, bep: mc != null && mc > 0 ? fijos / mc : null, varPct: ventas > 0 ? (costoV + gv) / ventas : 0 }
}

export function calcIndicadores(d, fin, car, liq, anio, mes) {
  const r = resumenPeriodo(d, anio, mes)
  const [ry, rm] = mes === null ? [anio - 1, null] : mes > 0 ? [anio, mes - 1] : [anio - 1, 11]
  const ref = resumenPeriodo(d, ry, rm)
  const refEtq = mes === null ? String(anio - 1) : MESES[rm] + (mes === 0 ? ' ' + ry : '')
  const variables = r.costoVentas + r.gv, fijos = r.ga + r.gn
  const mc = r.ventas > 0 ? (r.ventas - variables) / r.ventas : null
  const bep = mc != null && mc > 0 ? fijos / mc : null
  const pv = (v) => (r.ventas > 0 ? (v / r.ventas) * 100 : null)
  const hoy = hoyDia()
  const S = fin.cargando || fin.error ? null : motorSaldos(fin)
  const efectivo = S && S.hay ? S.total(sigDia(hoy)) : null
  const egr30 = sum(fin.egr.filter((x) => ENTRE(hoy, x.fecha, 30)), 'monto')
  const diasCaja = efectivo != null && egr30 > 0 ? efectivo / (egr30 / 30) : null
  const cxc = car.cobrar, cxp = car.pagar, inv = liq.inv
  const activosC = efectivo != null && cxc != null ? efectivo + cxc + (inv || 0) : null
  const ventas30 = sum(d.ventas.filter((v) => ENTRE(hoy, v.fecha, 30)), 'total'), costo30 = sum(d.ventas.filter((v) => ENTRE(hoy, v.fecha, 30)), 'costo')
  const dso = cxc != null && ventas30 > 0 ? cxc / (ventas30 / 30) : null
  const dio = inv != null && costo30 > 0 ? inv / (costo30 / 30) : null
  const dpo = cxp != null && liq.compras30 > 0 ? cxp / (liq.compras30 / 30) : null
  const mensual = MESES.map((m, i) => { const x = resumenPeriodo(d, anio, i); return { mes: m, Ventas: x.ventas, Gastos: x.costoVentas + x.gv + x.ga + x.gn, Neta: x.neto } })
  const base = mensual.find((x) => x.Ventas > 0 && x.Gastos > 0)
  const indice = mensual.map((x, i) => ({ mes: x.mes, Ventas: base && x.Ventas > 0 ? (x.Ventas / base.Ventas) * 100 : null, Gastos: base && x.Gastos > 0 ? (x.Gastos / base.Gastos) * 100 : null, mom: i > 0 && mensual[i - 1].Ventas > 0 ? ((x.Ventas - mensual[i - 1].Ventas) / mensual[i - 1].Ventas) * 100 : null, momG: i > 0 && mensual[i - 1].Gastos > 0 ? ((x.Gastos - mensual[i - 1].Gastos) / mensual[i - 1].Gastos) * 100 : null }))
  const gastoTot = r.costoVentas + r.gv + r.ga + r.gn, gastoRef = ref.costoVentas + ref.gv + ref.ga + ref.gn
  return {
    r, ref, refEtq, variables, fijos, mc, bep, margenSeg: bep != null && r.ventas > 0 ? ((r.ventas - bep) / r.ventas) * 100 : null,
    mb: pv(r.bruta), mcon: mc == null ? null : mc * 100, mo: pv(r.operacional), mn: pv(r.neto),
    efectivo, diasCaja, cxc, cxp, inv, activosC, razonEfectivo: efectivo != null && cxp > 0 ? efectivo / cxp : null,
    liqCorriente: activosC != null && cxp > 0 ? activosC / cxp : null, endeud: activosC > 0 && cxp != null ? (cxp / activosC) * 100 : null,
    dso, dio, dpo, ciclo: dso != null && dio != null && dpo != null ? dso + dio - dpo : null,
    mensual, indice, varVentas: variacion(r.ventas, ref.ventas), varGastos: variacion(gastoTot, gastoRef), gastoTot, gastoRef,
  }
}

const Deslizador = ({ label, valor, onChange, color = C.azul, ayuda }) => (
  <div style={{ background: '#FFFDF3', border: '1px solid #E3D79A', borderRadius: 12, padding: '8px 12px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 800 }}>
      <span>{label}</span><span style={{ color: valor === 0 ? '#6b6652' : color }}>{valor > 0 ? '+' : ''}{valor} %</span>
    </div>
    <input type="range" min={-30} max={30} step={1} value={valor} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '100%', accentColor: color }} />
    {ayuda && <div style={{ fontSize: 10.5, color: '#6b6652' }}>{ayuda}</div>}
  </div>
)

const AY = {
  mb: 'Margen bruto = utilidad bruta ÷ ventas. De cada $100 que vendes, cuánto queda después de pagar lo que costó fabricar.',
  mcon: 'Margen de contribución = (ventas − costos variables) ÷ ventas. Aquí los costos variables son el costo de ventas y los gastos de ventas y distribución (suben o bajan con lo que vendes). Es lo que aporta cada venta para pagar los gastos fijos.',
  mo: 'Margen operacional = resultado operacional ÷ ventas. Lo que deja el negocio por operar, antes de préstamos y otros ingresos.',
  mn: 'Margen neto = utilidad neta ÷ ventas. Lo que realmente te queda de cada $100 vendidos.',
  bep: 'Punto de equilibrio = gastos fijos ÷ margen de contribución. Es lo que tienes que vender en el período para no ganar ni perder. Gastos fijos aquí: administración y operación + nómina.',
  seg: 'Margen de seguridad = (ventas − punto de equilibrio) ÷ ventas. Cuánto pueden caer tus ventas antes de entrar en pérdidas.',
  caja: 'Días de caja = efectivo ÷ egresos promedio por día (últimos 30 días). Cuántos días podrías pagar todo sin recibir un peso más.',
  razon: 'Razón de efectivo = efectivo ÷ cuentas por pagar. Con 1,0 el efectivo cubre justo lo que debes a proveedores; más de 1 te sobra.',
  corriente: 'Liquidez corriente simplificada = (efectivo + por cobrar + inventario) ÷ cuentas por pagar. Al no haber deudas financieras, lo único que se debe es a proveedores. Más de 1 es sano.',
  endeud: 'Endeudamiento simplificado = cuentas por pagar ÷ (efectivo + por cobrar + inventario). Qué parte de lo que tienes corriente está financiada por proveedores.',
  ciclo: 'Ciclo de conversión del efectivo = días de cartera + días de inventario − días de pago. Cuántos días pasan desde que pagas la materia prima hasta que cobras la venta. Menos días es mejor.',
}

function Indicadores({ anio, setAnio, mes, setMes }) {
  const d = useDatosRes()
  const fin = useDatosFinanzas()
  const car = useCartera()
  const liq = useLiquidez()
  const [tab, setTab] = useState('rentabilidad')
  const [sim, setSim] = useState({ vol: 0, precio: 0, costo: 0, fijos: 0 })
  const k = useMemo(() => calcIndicadores(d, fin, car, liq, anio, mes), [d, fin, car, liq, anio, mes])
  const s = useMemo(() => simula(k.r, sim), [k.r, sim])
  const s0 = useMemo(() => simula(k.r, { vol: 0, precio: 0, costo: 0, fijos: 0 }), [k.r])
  if (d.cargando || fin.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los datos: {d.error}</div>

  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const pt = (v) => (v == null ? '—' : `${pct1(v)} %`)
  const dt = (v) => (v == null ? '—' : `${Math.round(v)} días`)
  const xt = (v) => (v == null ? '—' : pct1(v))
  const sinVentas = k.r.ventas <= 0
  const colorV = (v, bueno, justo) => (v == null ? null : v >= bueno ? '#0a7a3d' : v >= justo ? '#b36b00' : C.rojo)

  const excel = () => descargarXLSX(`indicadores-financieros-${anio}${mes !== null ? '-' + MESES[mes] : ''}`, [{
    nombre: 'Indicadores', titulo: `Indicadores financieros · ${periodoTxt}`, subtitulo: 'Ahumados M&Y', cols: ['Indicador', 'Valor', 'Qué significa'], tipos: ['texto', 'texto', 'texto'],
    filas: [
      ['Margen bruto', pt(k.mb), AY.mb], ['Margen de contribución', pt(k.mcon), AY.mcon], ['Margen operacional', pt(k.mo), AY.mo], ['Margen neto', pt(k.mn), AY.mn],
      ['Punto de equilibrio', k.bep == null ? '—' : $(k.bep), AY.bep], ['Margen de seguridad', pt(k.margenSeg), AY.seg],
      ['Días de caja', dt(k.diasCaja), AY.caja], ['Razón de efectivo', xt(k.razonEfectivo), AY.razon], ['Liquidez corriente (simplificada)', xt(k.liqCorriente), AY.corriente], ['Endeudamiento (simplificado)', pt(k.endeud), AY.endeud],
      ['Días de cartera', dt(k.dso), 'Cartera por cobrar ÷ ventas diarias de los últimos 30 días.'], ['Días de inventario', dt(k.dio), 'Inventario valorado ÷ costo de ventas diario de los últimos 30 días.'], ['Días de pago', dt(k.dpo), 'Cuentas por pagar ÷ compras diarias de los últimos 30 días.'], ['Ciclo de conversión del efectivo', dt(k.ciclo), AY.ciclo],
      [`Variación de ventas vs ${k.refEtq}`, pt(k.varVentas), 'Cuánto subieron o bajaron las ventas frente al período anterior.'], [`Variación de gastos y costos vs ${k.refEtq}`, pt(k.varGastos), 'Cuánto subieron o bajaron los costos y gastos frente al período anterior.'],
    ],
  }])

  const TABS = [
    ['rentabilidad', '📈', 'Rentabilidad', pt(k.mn), 'margen neto'],
    ['equilibrio', '⚖️', 'Punto de equilibrio', k.bep == null ? '—' : compacto(k.bep), 'para no perder'],
    ['liquidez', '💧', 'Liquidez y efectivo', dt(k.diasCaja), 'de caja'],
    ['crecimiento', '🚀', 'Crecimiento', k.varVentas == null ? '—' : `${k.varVentas >= 0 ? '▲' : '▼'} ${pct1(Math.abs(k.varVentas))} %`, `ventas vs ${k.refEtq}`],
  ]
  const anillos = [
    { name: 'Margen bruto', value: Math.max(0, k.mb || 0), fill: C.verde },
    { name: 'Contribución', value: Math.max(0, k.mcon || 0), fill: C.azul },
    { name: 'Operacional', value: Math.max(0, k.mo || 0), fill: C.naranja },
    { name: 'Margen neto', value: Math.max(0, k.mn || 0), fill: '#7F6000' },
  ]
  const x2 = Math.max(s.ventas, s.bep || 0, 1) * 2
  const equi = Array.from({ length: 21 }, (_, i) => { const x = (x2 * i) / 20; return { x, Ingresos: x, Costos: s.fijos + s.varPct * x } })
  const tengo = [{ name: 'Lo que tengo', Efectivo: k.efectivo || 0, 'Por cobrar': k.cxc || 0, Inventario: k.inv || 0 }, { name: 'Lo que debo', 'Por pagar': k.cxp || 0 }]
  const mayor = Math.max(k.dso || 0, k.dio || 0, k.dpo || 0, 1)

  return (
    <div className="pbi-main" style={{ display: 'grid', gap: 14 }}>
      <style>{CSS_IMPRESION}</style>
      <EncabezadoImp titulo="Indicadores financieros" subtitulo={periodoTxt} />
      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <SelectorAnio anio={anio} setAnio={setAnio} />
          <Segmentado opciones={[[null, 'Todo el año'], ...MESES.map((m, i) => [i, m])]} valor={mes} onChange={setMes} />
        </div>
        <AccionesFin onExcel={excel} />
      </div>

      {/* pestañas-tarjeta: cada familia muestra su cifra principal */}
      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        {TABS.map(([id, ico, nombre, cifra, sub]) => (
          <div key={id} onClick={() => setTab(id)} style={{ cursor: 'pointer', borderRadius: 16, padding: '12px 14px', background: tab === id ? 'linear-gradient(135deg, #B22222 0%, #7A1414 100%)' : C.crema, color: tab === id ? '#fff' : C.texto, border: `1px solid ${tab === id ? C.marca : '#E3D79A'}`, boxShadow: sombraSuave }}>
            <div style={{ fontSize: 22 }}>{ico}</div>
            <div style={{ fontWeight: 900, fontSize: 13.5 }}>{nombre}</div>
            <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.15 }}>{cifra}</div>
            <div style={{ fontSize: 11.5, opacity: 0.8 }}>{sub}</div>
          </div>
        ))}
      </div>

      {sinVentas && tab !== 'liquidez' && <div style={{ ...caja, fontWeight: 700 }}>No hay ventas en {periodoTxt}, así que estos indicadores no se pueden calcular. Elige otro período.</div>}

      {/* RENTABILIDAD: anillos concéntricos */}
      {tab === 'rentabilidad' && !sinVentas && (
        <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'start' }}>
          <Panel titulo="Cuatro márgenes, cuatro anillos" nota="Cada anillo es un margen: de afuera hacia adentro, bruto, contribución, operacional y neto" alto={330}>
            <RadialBarChart cx="50%" cy="50%" innerRadius="22%" outerRadius="100%" data={[...anillos].reverse()} startAngle={90} endAngle={-270}>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
              <RadialBar dataKey="value" background={{ fill: '#eadfa9' }} cornerRadius={8} isAnimationActive={false} />
              <Tooltip formatter={(v) => pct1(v) + ' %'} />
              <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v, e) => `${v}: ${pct1(e.payload.value)} %`} />
            </RadialBarChart>
          </Panel>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
            <Kpi label="Margen bruto" value={pt(k.mb)} color={C.verde} sub={`Vs ${k.refEtq}: ${k.ref.ventas > 0 ? pt((k.ref.bruta / k.ref.ventas) * 100) : '—'}`} ayuda={AY.mb} />
            <Kpi label="Margen de contribución" value={pt(k.mcon)} color={C.azul} ayuda={AY.mcon} />
            <Kpi label="Margen operacional" value={pt(k.mo)} color={C.naranja} subColor={k.mo != null && k.mo < 0 ? C.rojo : null} sub={k.mo != null && k.mo < 0 ? 'Operando con pérdida' : null} ayuda={AY.mo} />
            <Kpi label="Margen neto" value={pt(k.mn)} color="#7F6000" subColor={colorV(k.mn, 10, 0)} sub={k.mn == null ? null : k.mn >= 10 ? 'Sano' : k.mn >= 0 ? 'Ajustado' : 'Pérdida'} ayuda={AY.mn} />
          </div>
          <Detalle titulo="¿Qué dice cada margen?" ancho>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, fontSize: 12.5, lineHeight: 1.45 }}>
              {[['Bruto', AY.mb], ['Contribución', AY.mcon], ['Operacional', AY.mo], ['Neto', AY.mn]].map(([t, x]) => <div key={t} style={{ background: '#FFFDF3', border: '1px solid #E3D79A', borderRadius: 10, padding: '8px 10px' }}><b>{t}</b><div>{x}</div></div>)}
            </div>
          </Detalle>
        </div>
      )}

      {/* PUNTO DE EQUILIBRIO + SIMULADOR */}
      {tab === 'equilibrio' && !sinVentas && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Kpi label="Punto de equilibrio" value={k.bep == null ? '—' : $(k.bep)} color={C.azul} sub={k.bep == null ? 'La venta no cubre sus costos variables' : `Vendiste ${$(k.r.ventas)}`} ayuda={AY.bep} />
            <Kpi label="Margen de seguridad" value={pt(k.margenSeg)} color={C.verde} subColor={k.margenSeg != null && k.margenSeg < 0 ? C.rojo : '#0a7a3d'} sub={k.margenSeg == null ? null : k.margenSeg >= 0 ? 'Ventas por encima del equilibrio' : 'Ventas por debajo del equilibrio'} ayuda={AY.seg} />
            <Kpi label="Gastos fijos del período" value={$(k.fijos)} color={C.naranja} sub="Administración, operación y nómina" />
            <Kpi label="Costos variables" value={$(k.variables)} color={C.rojo} sub="Costo de ventas y gastos de ventas" />
          </div>
          <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', alignItems: 'start' }}>
            <Panel titulo="¿Dónde se cruzan los ingresos y los costos?" nota={`Con los ajustes del simulador · la raya vertical es lo que vendes (${compacto(s.ventas)}) y el punto es el equilibrio`} alto={320}>
              <ComposedChart data={equi} margin={{ top: 14, right: 16 }}>
                {rejilla}<XAxis type="number" dataKey="x" domain={[0, x2]} tickFormatter={compacto} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />{ejeY}{tip}
                <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
                <Line dataKey="Ingresos" type="linear" stroke={C.verde} strokeWidth={3} dot={false} isAnimationActive={false} />
                <Line dataKey="Costos" name="Costos totales" type="linear" stroke={C.rojo} strokeWidth={3} dot={false} isAnimationActive={false} />
                <ReferenceLine x={s.ventas} stroke="#333" strokeDasharray="4 4" />
                {s.bep != null && <ReferenceDot x={s.bep} y={s.bep} r={8} fill={C.azul} stroke="#fff" strokeWidth={2} />}
              </ComposedChart>
            </Panel>
            <div style={{ ...caja, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
                <div style={{ fontWeight: 900, fontSize: 15 }}>🎛 Simulador: ¿y si…?</div>
                <button className="no-print" onClick={() => setSim({ vol: 0, precio: 0, costo: 0, fijos: 0 })} style={botonAccion}>Restablecer</button>
              </div>
              <div style={{ fontSize: 11.5, color: '#6b6652', margin: '2px 0 8px' }}>Mueve las barras y mira al instante qué pasa con tu utilidad y tu equilibrio</div>
              <div style={{ display: 'grid', gap: 8 }}>
                <Deslizador label="Vendo (unidades)" valor={sim.vol} onChange={(v) => setSim({ ...sim, vol: v })} color={C.azul} />
                <Deslizador label="Subo o bajo el precio" valor={sim.precio} onChange={(v) => setSim({ ...sim, precio: v })} color={C.verde} />
                <Deslizador label="Cambia el costo de producir" valor={sim.costo} onChange={(v) => setSim({ ...sim, costo: v })} color={C.rojo} />
                <Deslizador label="Cambian los gastos fijos" valor={sim.fijos} onChange={(v) => setSim({ ...sim, fijos: v })} color={C.naranja} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                {[['Utilidad neta', s0.util, s.util], ['Punto de equilibrio', s0.bep, s.bep]].map(([t, a, b], i) => {
                  const mejor = b == null || a == null ? null : i === 0 ? b >= a : b <= a
                  return (
                    <div key={t} style={{ background: '#fff', border: '1px solid #E3D79A', borderRadius: 12, padding: '8px 10px' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b6652' }}>{t}</div>
                      <div style={{ fontSize: 11, color: '#6b6652' }}>Hoy: {a == null ? '—' : $(a)}</div>
                      <div style={{ fontSize: 20, fontWeight: 900, color: mejor == null ? 'inherit' : mejor ? '#0a7a3d' : C.rojo }}>{b == null ? '—' : $(b)}</div>
                      {a != null && b != null && <div style={{ fontSize: 11.5, fontWeight: 800, color: mejor ? '#0a7a3d' : C.rojo }}>{b - a >= 0 ? '▲ +' : '▼ -'}{$(Math.abs(b - a))}</div>}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* LIQUIDEZ Y EFECTIVO */}
      {tab === 'liquidez' && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Kpi label="Días de caja" value={dt(k.diasCaja)} color={C.azul} subColor={colorV(k.diasCaja, 30, 15)} sub={k.efectivo == null ? 'Sin saldos registrados' : `Efectivo ${$(k.efectivo)}`} ayuda={AY.caja} />
            <Kpi label="Razón de efectivo" value={xt(k.razonEfectivo)} color={C.verde} subColor={colorV(k.razonEfectivo, 1, 0.5)} sub="Efectivo ÷ lo que debes" ayuda={AY.razon} />
            <Kpi label="Liquidez corriente" value={xt(k.liqCorriente)} color="#7F6000" subColor={colorV(k.liqCorriente, 1.5, 1)} sub="Versión simplificada" ayuda={AY.corriente} />
            <Kpi label="Endeudamiento" value={pt(k.endeud)} color={C.rojo} sub="Con proveedores (simplificado)" ayuda={AY.endeud} />
          </div>
          <div className="cartera-fila" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', alignItems: 'start' }}>
            <Panel titulo="Lo que tengo vs lo que debo" nota="Efectivo + por cobrar + inventario, frente a lo que debes a proveedores" alto={260}>
              <BarChart data={tengo} layout="vertical" margin={{ right: 16 }} barCategoryGap="30%">
                {rejilla}<XAxis type="number" tickFormatter={compacto} tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12, fontWeight: 700 }} axisLine={false} tickLine={false} />{tip}
                <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Efectivo" stackId="a" fill={C.verde} /><Bar dataKey="Por cobrar" stackId="a" fill={C.cobrar} /><Bar dataKey="Inventario" stackId="a" fill="#9DA7B3" radius={[0, 6, 6, 0]} />
                <Bar dataKey="Por pagar" stackId="a" fill={C.pagar} radius={[0, 6, 6, 0]} />
              </BarChart>
            </Panel>
            <Detalle titulo="Ciclo de conversión del efectivo">
              <div style={{ fontSize: 11.5, color: '#6b6652', marginBottom: 8 }}>Cuántos días pasan desde que pagas la materia prima hasta que cobras la venta</div>
              {[['Días de cartera (cobrar)', k.dso, C.cobrar, '+'], ['Días de inventario (guardado)', k.dio, '#9DA7B3', '+'], ['Días de pago a proveedores', k.dpo, C.pagar, '−']].map(([t, v, c, sg]) => (
                <div key={t} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700 }}><span>{sg} {t}</span><b>{dt(v)}</b></div>
                  <div style={{ height: 14, borderRadius: 7, background: '#eadfa9' }}><div style={{ width: v == null ? 0 : Math.min(100, (v / mayor) * 100) + '%', height: '100%', borderRadius: 7, background: c }} /></div>
                </div>
              ))}
              <div style={{ borderTop: '2px solid #222', paddingTop: 6, display: 'flex', justifyContent: 'space-between', fontWeight: 900 }}>
                <span>= Ciclo del efectivo</span><span style={{ color: k.ciclo != null && k.ciclo > 45 ? C.rojo : '#0a7a3d' }}>{dt(k.ciclo)}</span>
              </div>
              <div style={{ fontSize: 11, color: '#6b6652', marginTop: 6 }}>{AY.ciclo} Se calcula con las ventas, el costo y las compras de los últimos 30 días.</div>
            </Detalle>
          </div>
        </>
      )}

      {/* CRECIMIENTO: la tijera */}
      {tab === 'crecimiento' && !sinVentas && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Kpi label={`Ventas vs ${k.refEtq}`} value={k.varVentas == null ? '—' : `${k.varVentas >= 0 ? '▲' : '▼'} ${pct1(Math.abs(k.varVentas))} %`} color={C.verde} subColor={k.varVentas != null && k.varVentas < 0 ? C.rojo : '#0a7a3d'} sub={`${compacto(k.r.ventas)} vs ${compacto(k.ref.ventas)}`} />
            <Kpi label={`Gastos y costos vs ${k.refEtq}`} value={k.varGastos == null ? '—' : `${k.varGastos >= 0 ? '▲' : '▼'} ${pct1(Math.abs(k.varGastos))} %`} color={C.rojo} subColor={k.varGastos != null && k.varGastos > 0 ? C.rojo : '#0a7a3d'} sub={`${compacto(k.gastoTot)} vs ${compacto(k.gastoRef)}`} />
            <Kpi label="La tijera" value={k.varVentas == null || k.varGastos == null ? '—' : k.varVentas >= k.varGastos ? 'Abierta a tu favor' : 'Cerrándose'} color="#7F6000" sub="Ventas crecen más rápido que los gastos = bien" ayuda="Si las ventas crecen más rápido que los costos y gastos, la distancia entre las dos líneas se abre y la utilidad sube. Si los costos crecen más rápido, la tijera se cierra." />
          </div>
          <Panel titulo={`La tijera: ventas vs gastos y costos · ${anio}`} nota="Las dos líneas parten de 100 en el primer mes con datos · si las ventas van por encima, ganas más" alto={300}>
            <ComposedChart data={k.indice} margin={{ top: 14, right: 12 }}>
              {degradados}{rejilla}<XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b6652' }} axisLine={false} tickLine={false} interval={0} />{ejeY}{tip}
              <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, top: -4 }} />
              <ReferenceLine y={100} stroke="#333" strokeDasharray="4 4" />
              <Area dataKey="Ventas" type="monotone" stroke={C.verde} strokeWidth={3} fill="url(#gVerde)" fillOpacity={0.15} connectNulls dot={{ r: 3 }} />
              <Line dataKey="Gastos" name="Gastos y costos" type="monotone" stroke={C.rojo} strokeWidth={3} connectNulls dot={{ r: 3 }} />
            </ComposedChart>
          </Panel>
          <Detalle titulo="Cambio frente al mes anterior" ancho>
            <Tabla cols={['Mes', 'Ventas', 'Cambio ventas', 'Gastos y costos', 'Cambio gastos']} filas={k.mensual.map((m, i) => [m.mes, $(m.Ventas), pt(k.indice[i].mom), $(m.Gastos), pt(k.indice[i].momG)])} />
          </Detalle>
        </>
      )}
    </div>
  )
}

/* =====================================================================
   DASHBOARD FINAL DE FINANZAS: tablero de mando
   Puntaje de salud financiera + mosaico de tarjetas (cada una lleva a su reporte) + alertas.
   ===================================================================== */
// puntaje lineal de 0 a 100: `malo` vale 0 y `bueno` vale 100 (sirve en los dos sentidos)
const puntaje = (v, malo, bueno) => (v == null ? null : Math.max(0, Math.min(100, ((v - malo) / (bueno - malo)) * 100)))
const colorSalud = (p) => (p == null ? '#A5A5A5' : p >= 70 ? '#2E9E5B' : p >= 45 ? '#E6A800' : C.rojo)

function Tile({ titulo, ico, vista, ir, doble, children, color = '#E3D79A' }) {
  const ir_ = ir && vista
  return (
    <div onClick={() => ir_ && ir(vista)} style={{ ...caja, minWidth: 0, gridColumn: doble ? 'span 2' : 'auto', cursor: ir_ ? 'pointer' : 'default', borderTop: `5px solid ${color}`, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
        <div style={{ fontWeight: 900, fontSize: 13.5 }}>{ico} {titulo}</div>
        {ir_ && <span className="no-print" style={{ fontSize: 11, color: C.marca, fontWeight: 800 }}>Ver ›</span>}
      </div>
      {children}
    </div>
  )
}

const Grande = ({ v, color, sub, subColor }) => (
  <div>
    <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1, color: color || 'inherit' }}>{v}</div>
    {sub && <div style={{ fontSize: 11.5, fontWeight: 700, color: subColor || '#6b6652' }}>{sub}</div>}
  </div>
)

function DashboardFinanzas({ anio, setAnio, mes, setMes, ir }) {
  const d = useDatosRes()
  const fin = useDatosFinanzas()
  const car = useCartera()
  const liq = useLiquidez()
  const pr = usePresupuesto(anio)
  const tope = useTope(anio)
  const k = useMemo(() => calcIndicadores(d, fin, car, liq, anio, mes), [d, fin, car, liq, anio, mes])
  const pres = useMemo(() => calcPres(d, pr.rows, anio, mes), [d, pr.rows, anio, mes])
  const saldos = useMemo(() => {
    if (fin.cargando || fin.error) return []
    const S = motorSaldos(fin), hoy = hoyDia()
    return MESES.map((m, i) => { const ini = iso(anio, i, 1), fim = iso(anio, i + 1, 0); return { mes: m, Saldo: S.hay && ini <= hoy ? S.total(sigDia(fim < hoy ? fim : hoy)) : null } })
  }, [fin, anio])
  if (d.cargando || fin.cargando) return <div style={{ ...caja, fontWeight: 700 }}>Cargando datos…</div>
  if (d.error) return <div style={{ ...caja, padding: 20 }}>No se pudo leer los datos: {d.error}</div>

  const r = k.r
  const periodoTxt = mes !== null ? `${MESES[mes]} ${anio}` : String(anio)
  const topes = tope.r ? tope.r.titulares : []
  const maxTope = topes.length ? Math.max(...topes.map((t) => t.pct)) : null
  const hayPres = pres.hayPres && pres.gPct != null
  const prods = porProducto(r.vs, d.prodStats).filter((p) => p.conCosto && p.margen != null).sort((a, b) => b.margen - a.margen)
  const comp = [
    ['Liquidez', puntaje(k.diasCaja, 0, 45), 25, k.diasCaja == null ? 'sin datos' : `${Math.round(k.diasCaja)} días de caja`],
    ['Rentabilidad', puntaje(k.mn, 0, 15), 25, k.mn == null ? 'sin ventas' : `margen neto ${pct1(k.mn)} %`],
    ['Cobro de cartera', puntaje(k.dso, 90, 30), 20, k.dso == null ? 'sin datos' : `${Math.round(k.dso)} días de cartera`],
    ['Presupuesto', hayPres ? puntaje(pres.gPct, 130, 100) : null, 15, hayPres ? `gastos al ${Math.round(pres.gPct)} %` : 'sin presupuesto'],
    ['Tope de IVA (UVT)', puntaje(maxTope, 100, 60), 15, maxTope == null ? 'sin datos' : `${Math.round(maxTope)} % del tope`],
  ]
  const disp = comp.filter((c) => c[1] != null)
  const score = disp.length ? disp.reduce((s, c) => s + c[1] * c[2], 0) / disp.reduce((s, c) => s + c[2], 0) : null
  const colScore = colorSalud(score)

  const al = []
  if (k.diasCaja != null && k.diasCaja < 15) al.push(['rojo', `La caja solo alcanza para ${Math.round(k.diasCaja)} días de egresos`, 'flujo'])
  else if (k.diasCaja != null && k.diasCaja < 30) al.push(['ambar', `La caja alcanza para ${Math.round(k.diasCaja)} días de egresos: conviene reforzarla`, 'flujo'])
  if (k.mn != null && k.mn < 0) al.push(['rojo', `Estás con pérdida: la utilidad neta es ${$(r.neto)} (${pct1(k.mn)} % de las ventas)`, 'resultados'])
  else if (k.mn != null && k.mn < 5) al.push(['ambar', `Margen neto ajustado: ${pct1(k.mn)} %`, 'resultados'])
  if (k.margenSeg != null && k.margenSeg < 0) al.push(['rojo', `Las ventas están por debajo del punto de equilibrio (${$(k.bep)})`, 'indicadores'])
  if (k.dso != null && k.dso > 60) al.push(['ambar', `Tardas ${Math.round(k.dso)} días en cobrar la cartera`, 'cartera'])
  const pasados = pres.gastos.filter((l) => l.pres > 0 && l.dif > 0)
  if (pasados.length) al.push(['ambar', `${pasados.length} categoría${pasados.length === 1 ? '' : 's'} se pasó del presupuesto: ${pasados.slice(0, 3).map((l) => l.concepto).join(', ')}`, 'presupuesto'])
  topes.filter((t) => t.pct >= 80).forEach((t) => al.push([t.pct >= 100 ? 'rojo' : 'ambar', `${t.nombre} lleva el ${Math.round(t.pct)} % del tope de 3.500 UVT`, 'ingresos']))
  if (r.sinCosto > 0) al.push(['ambar', `${$(r.sinCosto)} de ventas son de productos sin costo registrado`, 'costos'])
  const flojos = prods.filter((p) => p.margen < MARGEN_JUSTO)
  if (flojos.length) al.push(['ambar', `Margen bajo en ${flojos.slice(0, 2).map((p) => p.nombre).join(' y ')}${flojos.length > 2 ? ` y ${flojos.length - 2} más` : ''}`, 'costos'])
  if (!al.length) al.push(['verde', 'Todo en orden: no hay alertas en este período', null])
  const ordenAl = { rojo: 0, ambar: 1, verde: 2 }
  al.sort((a, b) => ordenAl[a[0]] - ordenAl[b[0]])
  const colAl = { rojo: C.rojo, ambar: '#E6A800', verde: '#2E9E5B' }

  const gastosOp = r.gv + r.ga + r.gn
  const topGastos = agrupa(r.gs, 'categoria').slice(0, 3)
  const maxCar = Math.max(1, car.cobrar || 0, car.pagar || 0)
  const titular = r.ventas > 0
    ? `En ${periodoTxt} vendiste ${$(r.ventas)} y te quedaron ${$(r.neto)} de utilidad (${pct1(k.mn)} %).${k.efectivo != null ? ` Tienes ${$(k.efectivo)} en caja${k.diasCaja != null ? `, suficiente para ${Math.round(k.diasCaja)} días` : ''}.` : ''}`
    : `No hay ventas en ${periodoTxt}.`

  const excel = () => descargarXLSX(`dashboard-finanzas-${anio}${mes !== null ? '-' + MESES[mes] : ''}`, [{
    nombre: 'Resumen', titulo: `Dashboard de Finanzas · ${periodoTxt}`, subtitulo: 'Ahumados M&Y', cols: ['Indicador', 'Valor', 'Detalle'], tipos: ['texto', 'texto', 'texto'],
    filas: [
      ['Puntaje de salud financiera', score == null ? '—' : `${Math.round(score)} / 100`, comp.map((c) => `${c[0]}: ${c[1] == null ? '—' : Math.round(c[1])}`).join(' · ')],
      ['Ventas netas', $(r.ventas), ''], ['Utilidad bruta', $(r.bruta), pct1(k.mb || 0) + ' %'], ['Resultado operacional', $(r.operacional), ''], ['Utilidad neta', $(r.neto), k.mn == null ? '' : pct1(k.mn) + ' %'],
      ['Saldo de caja', k.efectivo == null ? '—' : $(k.efectivo), k.diasCaja == null ? '' : `${Math.round(k.diasCaja)} días de caja`],
      ['Cuentas por cobrar', car.cobrar == null ? '—' : $(car.cobrar), ''], ['Cuentas por pagar', car.pagar == null ? '—' : $(car.pagar), ''],
      ['Punto de equilibrio', k.bep == null ? '—' : $(k.bep), k.margenSeg == null ? '' : `Margen de seguridad ${pct1(k.margenSeg)} %`],
      ['Ejecución de gastos vs presupuesto', hayPres ? pct1(pres.gPct) + ' %' : 'Sin presupuesto', ''],
      ...al.map((a) => ['Alerta', a[1], a[0]]),
    ],
  }])

  return (
    <div className="pbi-main" style={{ display: 'grid', gap: 14 }}>
      <style>{CSS_IMPRESION}</style>
      <EncabezadoImp titulo="Dashboard de Finanzas" subtitulo={periodoTxt} />
      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <SelectorAnio anio={anio} setAnio={setAnio} />
        <AccionesFin onExcel={excel} />
      </div>
      <FranjaMeses mes={mes} setMes={setMes} />

      {/* titular */}
      <div style={{ borderRadius: 18, padding: '16px 20px', color: '#fff', background: 'linear-gradient(135deg, #B22222 0%, #7A1414 100%)', boxShadow: sombraSuave, fontSize: 16, fontWeight: 700, lineHeight: 1.45 }}>
        {titular}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 14, gridAutoFlow: 'dense', alignItems: 'stretch' }}>
        {/* salud financiera */}
        <Tile titulo="Salud financiera" ico="🩺" doble color={colScore}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, alignItems: 'center' }}>
            <Medidor pct={score || 0} color={colScore} texto={score == null ? '—' : String(Math.round(score))} sub={score == null ? 'Faltan datos' : score >= 70 ? 'Buena salud' : score >= 45 ? 'Hay que vigilar' : 'Atención urgente'} />
            <div>
              {comp.map(([n, p, w, t]) => (
                <div key={n} style={{ padding: '3px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}><span>{n}</span><span style={{ color: colorSalud(p) }}>{p == null ? '—' : Math.round(p)}</span></div>
                  <div style={{ height: 5, borderRadius: 3, background: '#eadfa9' }}><div style={{ width: (p || 0) + '%', height: '100%', borderRadius: 3, background: colorSalud(p) }} /></div>
                  <div style={{ fontSize: 10.5, color: '#6b6652' }}>{t}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 10.5, color: '#6b6652' }}>El puntaje promedia cinco señales con su peso (liquidez 25, rentabilidad 25, cobro 20, presupuesto 15, tope de IVA 15). Si falta una, las demás se reparten su peso.</div>
        </Tile>

        {/* alertas */}
        <Tile titulo="Alertas y recomendaciones" ico="🔔" doble color={colAl[al[0][0]]}>
          <div style={{ display: 'grid', gap: 6 }}>
            {al.map(([n, t, v], i) => (
              <div key={i} onClick={(e) => { if (ir && v) { e.stopPropagation(); ir(v) } }} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 8px', borderRadius: 10, background: n === 'rojo' ? '#FDE7E7' : n === 'ambar' ? '#FFF3D6' : '#E8F5E0', cursor: ir && v ? 'pointer' : 'default' }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: colAl[n], marginTop: 4, flexShrink: 0 }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.35 }}>{t}</span>
              </div>
            ))}
          </div>
        </Tile>

        {/* saldo de caja */}
        <Tile titulo="Saldo de caja" ico="🏦" vista="flujo" ir={ir} color={C.azul}>
          <Grande v={k.efectivo == null ? '—' : $(k.efectivo)} sub={k.diasCaja == null ? 'Dinero en cajas y cuentas, a hoy' : `Alcanza para ${Math.round(k.diasCaja)} días de egresos`} subColor={k.diasCaja != null && k.diasCaja < 15 ? C.rojo : null} />
          <div className="pbi-chart" style={{ height: 64 }}>
            <ResponsiveContainer><AreaChart data={saldos} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>{degradados}<Area dataKey="Saldo" type="monotone" stroke={C.azul} strokeWidth={2} fill="url(#gAreaAzul)" connectNulls={false} dot={false} isAnimationActive={false} /></AreaChart></ResponsiveContainer>
          </div>
        </Tile>

        {/* utilidad neta */}
        <Tile titulo="Utilidad neta" ico="💵" vista="resultados" ir={ir} color={r.neto >= 0 ? C.verde : C.rojo}>
          <Grande v={$(r.neto)} color={r.neto < 0 ? C.rojo : null} sub={k.mn == null ? null : `${pct1(k.mn)} % de las ventas`} subColor={r.neto < 0 ? C.rojo : '#0a7a3d'} />
          <div className="pbi-chart" style={{ height: 64 }}>
            <ResponsiveContainer><BarChart data={k.mensual} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}><Bar dataKey="Neta" isAnimationActive={false} radius={[3, 3, 3, 3]}>{k.mensual.map((m, i) => <Cell key={i} fill={m.Neta >= 0 ? C.verde : C.rojo} fillOpacity={mes === null || mes === i ? 1 : 0.35} />)}</Bar></BarChart></ResponsiveContainer>
          </div>
        </Tile>

        {/* ventas */}
        <Tile titulo="Ventas" ico="🛒" vista="ingresos" ir={ir} color={C.azul}>
          <Grande v={$(r.ventas)} sub={k.varVentas == null ? `Sin datos de ${k.refEtq}` : `${k.varVentas >= 0 ? '▲' : '▼'} ${pct1(Math.abs(k.varVentas))} % vs ${k.refEtq}`} subColor={k.varVentas == null ? null : k.varVentas >= 0 ? '#0a7a3d' : C.rojo} />
          <div className="pbi-chart" style={{ height: 64 }}>
            <ResponsiveContainer><BarChart data={k.mensual} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}><Bar dataKey="Ventas" fill={C.azul} isAnimationActive={false} radius={[3, 3, 3, 3]}>{k.mensual.map((m, i) => <Cell key={i} fillOpacity={mes === null || mes === i ? 1 : 0.35} />)}</Bar></BarChart></ResponsiveContainer>
          </div>
        </Tile>

        {/* gastos */}
        <Tile titulo="Gastos del período" ico="🧾" vista="gastos" ir={ir} color={C.rojo}>
          <Grande v={$(gastosOp)} sub="Ventas, administración y nómina" />
          <div style={{ display: 'grid', gap: 3 }}>
            {topGastos.length === 0 ? <div style={{ fontSize: 12 }}>Sin gastos en el período.</div> : topGastos.map((g) => (
              <div key={g.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }}>{g.name}</span><span>{compacto(g.value)}</span></div>
            ))}
          </div>
        </Tile>

        {/* cartera */}
        <Tile titulo="Cartera" ico="📒" vista="cartera" ir={ir} color={C.naranja}>
          {[['Por cobrar', car.cobrar, C.cobrar], ['Por pagar', car.pagar, C.pagar]].map(([n, v, c]) => (
            <div key={n}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 800 }}><span>{n}</span><span>{v == null ? '…' : $(v)}</span></div>
              <div style={{ height: 10, borderRadius: 5, background: '#eadfa9' }}><div style={{ width: ((v || 0) / maxCar) * 100 + '%', height: '100%', borderRadius: 5, background: c }} /></div>
            </div>
          ))}
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#6b6652' }}>Neto: {car.cobrar == null || car.pagar == null ? '…' : $(car.cobrar - car.pagar)}{k.dso != null ? ` · cobras en ${Math.round(k.dso)} días` : ''}</div>
        </Tile>

        {/* equilibrio */}
        <Tile titulo="Punto de equilibrio" ico="⚖️" vista="indicadores" ir={ir} color="#7F6000">
          <Grande v={k.bep == null ? '—' : $(k.bep)} sub={k.margenSeg == null ? 'Sin datos' : k.margenSeg >= 0 ? `Vendes ${pct1(k.margenSeg)} % por encima` : `Te faltan ${$(k.bep - r.ventas)} para empatar`} subColor={k.margenSeg != null && k.margenSeg < 0 ? C.rojo : '#0a7a3d'} />
          <div style={{ position: 'relative', height: 14, borderRadius: 7, background: '#eadfa9', marginTop: 4 }}>
            {k.bep != null && <div style={{ width: Math.min(100, (r.ventas / Math.max(k.bep * 1.5, 1)) * 100) + '%', height: '100%', borderRadius: 7, background: r.ventas >= k.bep ? C.verde : C.rojo }} />}
            {k.bep != null && <div style={{ position: 'absolute', top: -3, bottom: -3, left: (1 / 1.5) * 100 + '%', width: 3, background: '#222' }} />}
          </div>
          <div style={{ fontSize: 10.5, color: '#6b6652' }}>La raya negra es el equilibrio</div>
        </Tile>

        {/* presupuesto */}
        <Tile titulo="Presupuesto" ico="🎯" vista="presupuesto" ir={ir} color={hayPres ? ESTADO_COLOR[estadoDe('gasto', pres.gPct)] : '#A5A5A5'}>
          {hayPres
            ? <><Grande v={`${Math.round(pres.gPct)} %`} color={ESTADO_COLOR[estadoDe('gasto', pres.gPct)]} sub={`${$(pres.gReal)} de ${$(pres.gPres)} presupuestados`} />
                <div style={{ height: 10, borderRadius: 5, background: '#eadfa9' }}><div style={{ width: Math.min(100, pres.gPct) + '%', height: '100%', borderRadius: 5, background: ESTADO_COLOR[estadoDe('gasto', pres.gPct)] }} /></div></>
            : <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>{pr.error ? 'Aún no existe la tabla del presupuesto.' : 'Todavía no hay presupuesto para este año.'} Defínelo y verás aquí si te estás pasando.</div>}
        </Tile>

        {/* tope UVT */}
        <Tile titulo="Tope de IVA (3.500 UVT)" ico="🧮" vista="ingresos" ir={ir} color={maxTope != null && maxTope >= 80 ? C.rojo : '#2E9E5B'}>
          {topes.length === 0 ? <div style={{ fontSize: 12 }}>Cargando…</div> : topes.map((t) => (
            <div key={t.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 800 }}><span>{t.nombre}</span><span>{Math.round(t.pct)} %</span></div>
              <div style={{ position: 'relative', height: 10, borderRadius: 5, background: '#eadfa9' }}>
                <div style={{ width: Math.min(100, t.pct) + '%', height: '100%', borderRadius: 5, background: t.pct >= 100 ? C.rojo : t.pct >= 80 ? C.naranja : '#2E9E5B' }} />
                <div style={{ position: 'absolute', top: 0, bottom: 0, left: '80%', width: 2, background: '#222', opacity: 0.5 }} />
              </div>
            </div>
          ))}
        </Tile>

        {/* productos */}
        <Tile titulo="Productos más rentables" ico="🏆" vista="costos" ir={ir} color={C.verde}>
          {prods.length === 0 ? <div style={{ fontSize: 12.5 }}>Sin ventas con costo conocido.</div> : prods.slice(0, 3).map((p) => (
            <div key={p.pid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 900, fontSize: 15, color: colorMargen(p.margen), minWidth: 52 }}>{pct1(p.margen)} %</span>
              <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.25 }}>{p.nombre}</span>
            </div>
          ))}
        </Tile>
      </div>
    </div>
  )
}

/* ---------- router: ReportesHome le pasa la vista elegida ---------- */
export const VISTAS_FINANZAS3 = ['presupuesto', 'indicadores', 'dashboard']

export default function ReporteFinanzas3({ vista, ...props }) {
  if (vista === 'presupuesto') return <Presupuesto {...props} />
  if (vista === 'indicadores') return <Indicadores {...props} />
  if (vista === 'dashboard') return <DashboardFinanzas {...props} />
  return null
}