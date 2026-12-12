import { Component, useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from './supabase'
import { SelectorPeriodo, periodoInicial, etiquetaPeriodo, M, F, sumaDias, inicioMes } from './crmComun'

// =========================================================
// MAPA DE VENTAS POR UBICACIÓN
// Departamento → municipio → comuna (Medellín) → cliente. Toca una burbuja o una fila para entrar.
// Tamaño de la burbuja = ventas. Color = cumplimiento de la meta de la zona (si Gerencia la fijó):
// verde ≥ 100 %, ámbar ≥ 70 %, rojo < 70 %; azul = sin meta.
// vendedor = { nombre } → solo sus ventas · gerencia → todo el equipo y metas editables.
// =========================================================

// Contornos opcionales (si el archivo no existe, el mapa se dibuja solo con las burbujas)
const GEO = {
  dep: ['/geo/colombia-departamentos.geojson', '/geo/departamentos.geojson', '/geo/colombia.geojson'],
  mun: ['/geo/antioquia-municipios.geojson', '/geo/municipios-antioquia.geojson', '/geo/municipios.geojson'],
  com: ['/geo/medellin-comunas.geojson'],
}
const cacheGeo = {}
async function cargarGeo(clave) {
  if (clave in cacheGeo) return cacheGeo[clave]
  for (const url of GEO[clave] || []) {
    try {
      const r = await fetch(url)
      if (!r.ok) continue
      const j = JSON.parse(await r.text())
      if (j && j.features) return (cacheGeo[clave] = j)
    } catch (e) { /* prueba el siguiente */ }
  }
  return (cacheGeo[clave] = null)
}

// Mapa real (OpenStreetMap con Leaflet). Se carga una sola vez desde cdnjs; si no se puede, se usa el dibujo simple de respaldo.
let leafletP = null
function cargarLeaflet() {
  if (window.L) return Promise.resolve(window.L)
  if (!leafletP) {
    const hoja = new Promise((res, rej) => {
      const css = document.createElement('link')
      css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'
      css.onload = () => res(); css.onerror = () => rej(new Error('No cargó el estilo del mapa'))
      document.head.appendChild(css)
    })
    const codigo = new Promise((res, rej) => {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'
      s.onload = () => res(); s.onerror = () => rej(new Error('No cargó el código del mapa'))
      document.head.appendChild(s)
    })
    leafletP = Promise.all([hoja, codigo]).then(() => window.L).catch(e => { leafletP = null; throw e })
  }
  return leafletP
}
const HEX = { ok: '#1A9156', warn: '#C07D00', bad: '#B22222', bl: '#1A5FA8' }
const CSS_MAPA = `.mapa-wrap{position:relative;z-index:0}
.mapa-lbl{background:transparent;border:0;box-shadow:none;color:#fff;font-weight:700;font-size:10px;text-align:center;white-space:nowrap;text-shadow:0 0 3px rgba(0,0,0,.7);pointer-events:none}`

const normTxt = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const esMedellin = m => normTxt(m) === 'MEDELLIN'
const bonito = t => String(t || '').toLowerCase().replace(/(^|\s)([a-záéíóúñü])/g, (x, a, b) => a + b.toUpperCase())
const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente'
const fechaCO = iso => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10)
const dias = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5) + 1

async function enLotes(tabla, columna, ids, columnas) {
  const res = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase.from(tabla).select(columnas).in(columna, ids.slice(i, i + 100))
    if (data) res.push(...data)
  }
  return res
}

const anillos = g => !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []
const centroGeom = g => {
  const pts = anillos(g).flat()
  if (!pts.length) return null
  return { lng: pts.reduce((a, p) => a + p[0], 0) / pts.length, lat: pts.reduce((a, p) => a + p[1], 0) / pts.length }
}
const nombreFeat = f => {
  const p = f.properties || {}
  const k = Object.keys(p).find(x => /nombre|name|dpto|mpio|comuna/i.test(x) && typeof p[x] === 'string')
  return k ? p[k] : ''
}

function MapaInterno({ vendedor = null, gerencia = false }) {
  const [periodo, setPeriodo] = useState(periodoInicial())
  const [datos, setDatos] = useState(null)       // { actual: [{cid, total}], previo: [...], clientes: {id: cliente} }
  const [metas, setMetas] = useState({})
  const [nav, setNav] = useState({ dep: null, mun: null, com: null })
  const [geo, setGeo] = useState(null)
  const [aviso, setAviso] = useState('')
  const [sinMapa, setSinMapa] = useState(false)   // true = no cargó el mapa real: se usa el dibujo simple
  const mapEl = useRef(null)
  const mapa = useRef({ map: null, capa: null })
  const entrarRef = useRef(null)
  const autoPasos = useRef(0)

  const nivel = !nav.dep ? 'dep' : !nav.mun ? 'mun' : (esMedellin(nav.mun) && !nav.com) ? 'com' : 'cli'
  const mesMeta = inicioMes(periodo.desde)
  const unMes = periodo.desde.slice(0, 7) === periodo.hasta.slice(0, 7)

  // Ventas del período y del período anterior (misma duración) + clientes
  useEffect(() => {
    let vivo = true
    setDatos(null); autoPasos.current = 0
    ;(async () => {
      const largo = dias(periodo.desde, periodo.hasta)
      const prevDesde = sumaDias(periodo.desde, -largo)
      let q = supabase.from('ventas').select('id,cliente_id,total,creado_en')
        .eq('tipo', 'venta').neq('estado', 'anulado')
        .gte('creado_en', `${prevDesde}T00:00:00-05:00`).lt('creado_en', `${sumaDias(periodo.hasta, 1)}T00:00:00-05:00`).limit(8000)
      q = vendedor ? q.eq('vendedor', vendedor.nombre) : q.not('vendedor', 'is', null)
      const { data: vs } = await q
      const ids = [...new Set((vs || []).map(v => v.cliente_id).filter(Boolean))]
      const cls = await enLotes('clientes', 'id', ids, 'id,empresa,nombre,encargado,departamento,municipio,comuna,barrio,latitud,longitud,vendedor_id')
      const clientes = {}; cls.forEach(c => { clientes[c.id] = c })
      // En el portal del vendedor solo cuentan los clientes asignados a él (clientes.vendedor_id)
      const propios = vendedor
        ? (vs || []).filter(v => { const c = clientes[v.cliente_id]; return c && String(c.vendedor_id) === String(vendedor.id) })
        : (vs || [])
      const actual = [], previo = []
      propios.forEach(v => {
        const f = fechaCO(v.creado_en)
        const fila = { cid: v.cliente_id, total: Number(v.total || 0) }
        if (f >= periodo.desde && f <= periodo.hasta) actual.push(fila)
        else if (f < periodo.desde) previo.push(fila)
      })
      if (vivo) setDatos({ actual, previo, clientes })
    })()
    return () => { vivo = false }
  }, [periodo.desde, periodo.hasta, vendedor?.nombre, vendedor?.id])

  // Metas por zona del mes
  useEffect(() => {
    supabase.from('crm_metas_zona').select('zona_key,meta').eq('periodo', mesMeta).then(({ data, error }) => {
      const m = {}; if (!error) (data || []).forEach(r => { m[r.zona_key] = Number(r.meta || 0) }); setMetas(m)
    })
  }, [mesMeta])

  // Contorno del nivel actual (si hay archivo)
  useEffect(() => {
    let vivo = true
    setGeo(null)
    const clave = nivel === 'dep' ? 'dep' : nivel === 'mun' ? 'mun' : esMedellin(nav.mun) ? 'com' : null
    if (clave) cargarGeo(clave).then(g => { if (vivo) setGeo(g) })
    return () => { vivo = false }
  }, [nivel, nav.mun])

  // Filas del nivel actual
  const filas = useMemo(() => {
    if (!datos) return []
    const clave = c => {
      if (nivel === 'dep') return c.departamento || 'Sin ubicar'
      if (nav.dep && normTxt(c.departamento || 'Sin ubicar') !== normTxt(nav.dep)) return null
      if (nivel === 'mun') return c.municipio || 'Sin municipio'
      if (normTxt(c.municipio) !== normTxt(nav.mun)) return null
      if (nivel === 'com') return c.comuna || 'Sin comuna'
      if (nav.com && normTxt(c.comuna || 'Sin comuna') !== normTxt(nav.com)) return null
      return c.id
    }
    const m = {}
    const sumar = (lista, campo) => lista.forEach(f => {
      const c = datos.clientes[f.cid]
      const k = c ? clave(c) : (nivel === 'dep' ? 'Sin ubicar' : null)
      if (k == null) return
      const key = nivel === 'cli' ? String(k) : normTxt(k)
      const r = m[key] = m[key] || { key, nombre: nivel === 'cli' ? nomC(c) : bonito(k), v: 0, p: 0, pts: [] }
      r[campo] += f.total
      if (campo === 'v' && c && c.latitud && c.longitud && !r.pts.find(x => x.id === c.id)) r.pts.push({ id: c.id, lat: Number(c.latitud), lng: Number(c.longitud) })
    })
    sumar(datos.actual, 'v'); sumar(datos.previo, 'p')
    return Object.values(m).filter(r => r.v > 0 || r.p > 0).map(r => {
      // posición: centro de su polígono si existe; si no, promedio de sus clientes ubicados
      let pos = null
      if (geo) {
        const f = geo.features.find(x => normTxt(nombreFeat(x)) === r.key)
        if (f) pos = centroGeom(f.geometry)
      }
      if (!pos && r.pts.length) pos = { lat: r.pts.reduce((a, p) => a + p.lat, 0) / r.pts.length, lng: r.pts.reduce((a, p) => a + p.lng, 0) / r.pts.length }
      const zk = [nivel, nav.dep || '', nav.mun || '', nav.nombreCom || nav.com || '', r.nombre].join('|')
      return { ...r, pos, zk }
    }).sort((a, b) => b.v - a.v)
  }, [datos, nivel, nav, geo])

  const total = filas.reduce((a, r) => a + r.v, 0)
  const totalPrev = filas.reduce((a, r) => a + r.p, 0)
  const max = Math.max(1, ...filas.map(r => r.v))

  // Proyección simple (equirrectangular) que encaja los puntos y el contorno en el cuadro
  const W = 360, H = 300, PAD = 28
  const proy = useMemo(() => {
    const pts = filas.filter(r => r.pos).map(r => r.pos)
    const feats = geo ? geo.features : []
    const contorno = (nivel === 'com' || nivel === 'cli') && geo ? geo.features : []
    contorno.forEach(f => anillos(f.geometry).flat().forEach(p => pts.push({ lng: p[0], lat: p[1] })))
    if (!pts.length) return null
    const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng)
    const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lngs), lo1 = Math.max(...lngs)
    const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180)
    const dx = Math.max((lo1 - lo0) * k, 0.01), dy = Math.max(la1 - la0, 0.01)
    const s = Math.min((W - 2 * PAD) / dx, (H - 2 * PAD) / dy)
    const ox = (W - dx * s) / 2, oy = (H - dy * s) / 2
    return p => [ox + (p.lng - lo0) * k * s, H - oy - (p.lat - la0) * s]
  }, [filas, geo, nivel])

  const trazado = f => anillos(f.geometry).map(a => 'M' + a.map(p => proy({ lng: p[0], lat: p[1] }).map(n => n.toFixed(1)).join(',')).join('L') + 'Z').join('')

  const colorDe = r => {
    const meta = metas[r.zk]
    if (!unMes || !(meta > 0)) return 'var(--bl)'
    const c = r.v / meta * 100
    return c >= 100 ? 'var(--ok)' : c >= 70 ? 'var(--warn)' : 'var(--bad)'
  }

  const entrar = r => {
    if (nivel === 'dep') setNav({ dep: r.nombre, mun: null, com: null })
    else if (nivel === 'mun') setNav(n => ({ ...n, mun: r.nombre, com: null }))
    else if (nivel === 'com') setNav(n => ({ ...n, com: r.nombre, nombreCom: r.nombre }))
  }
  entrarRef.current = entrar
  const colorHex = r => {
    const meta = metas[r.zk]
    if (!unMes || !(meta > 0)) return HEX.bl
    const c = r.v / meta * 100
    return c >= 100 ? HEX.ok : c >= 70 ? HEX.warn : HEX.bad
  }
  const subir = hasta => setNav(n => hasta === 0 ? { dep: null, mun: null, com: null } : hasta === 1 ? { dep: n.dep, mun: null, com: null } : { dep: n.dep, mun: n.mun, com: null })

  const guardarMeta = async (r, valor) => {
    const meta = Number(valor) || 0
    if (meta === (metas[r.zk] || 0)) return
    const { error } = await supabase.from('crm_metas_zona').upsert({ zona_key: r.zk, periodo: mesMeta, meta, actualizado_en: new Date().toISOString() }, { onConflict: 'zona_key,periodo' })
    if (error) { setAviso(`No pude guardar la meta: ${error.message}. ¿Ya corriste crm_fase6.sql?`); return }
    setMetas(m => ({ ...m, [r.zk]: meta })); setAviso('')
  }

  const puedeEntrar = nivel !== 'cli'

  // Si todo cae en un solo departamento o municipio, entra directo (hasta 2 pasos) para no mostrar una sola burbuja gigante
  useEffect(() => {
    if (!datos || autoPasos.current >= 2) return
    if ((nivel === 'dep' || nivel === 'mun') && filas.length === 1 && !/^SIN/.test(filas[0].key)) {
      autoPasos.current += 1
      entrarRef.current && entrarRef.current(filas[0])
    }
  }, [datos, filas, nivel])

  // Dibuja el mapa real
  const hayPuntos = !!proy
  useEffect(() => {
    if (sinMapa) {
      if (mapa.current.map) { try { mapa.current.map.remove() } catch (e) { /* ya estaba cerrado */ } mapa.current = { map: null, capa: null } }
      return
    }
    if (!datos || !hayPuntos || !mapEl.current) return
    let cancelar = false
    cargarLeaflet().then(L => {
      if (cancelar || !mapEl.current) return
      if (mapa.current.map && mapa.current.map.getContainer() !== mapEl.current) { mapa.current.map.remove(); mapa.current = { map: null, capa: null } }
      if (!mapa.current.map) {
        const map = L.map(mapEl.current, { scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false })
        const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map)
        // si en 8 segundos no llegó ningún mapa base, usa el dibujo simple
        let llego = false
        tiles.on('tileload', () => { llego = true })
        setTimeout(() => { if (!llego && mapa.current.map === map) setSinMapa(true) }, 8000)
        mapa.current = { map, capa: L.layerGroup().addTo(map) }
      }
      const { map, capa } = mapa.current
      capa.clearLayers()
      const lim = []
      if (geo) {
        geo.features.forEach(f => {
          const g = L.geoJSON(f, { style: { color: '#8A7A5C', weight: 1, fillColor: '#C58B2A', fillOpacity: 0.06 }, interactive: false }).addTo(capa)
          if (nivel === 'com') { const b = g.getBounds(); lim.push(b.getSouthWest(), b.getNorthEast()) }
        })
      }
      filas.filter(r => r.pos && r.v > 0).sort((a, b) => b.v - a.v).forEach(r => {
        const ll = [r.pos.lat, r.pos.lng]
        lim.push(ll)
        const rad = 8 + 26 * Math.sqrt(r.v / max)
        const m = L.circleMarker(ll, { radius: rad, color: '#fff', weight: 2, fillColor: colorHex(r), fillOpacity: 0.78 }).addTo(capa)
        m.bindTooltip(`${r.nombre} · ${M(r.v)}`, { direction: 'top' })
        m.on('click', () => entrarRef.current && entrarRef.current(r))
        if (rad > 22) {
          L.marker(ll, { interactive: false, icon: L.divIcon({ className: 'mapa-lbl', html: r.nombre.length > 14 ? r.nombre.slice(0, 13) + '…' : r.nombre, iconSize: [90, 14], iconAnchor: [45, 7] }) }).addTo(capa)
        }
      })
      setTimeout(() => {
        if (cancelar) return
        map.invalidateSize()
        if (lim.length === 1) map.setView(lim[0], nivel === 'cli' ? 15 : 12)
        else if (lim.length) map.fitBounds(lim, { padding: [30, 30], maxZoom: 15 })
      }, 60)
    }).catch(e => { console.error('Mapa de ventas:', e); setSinMapa(true) })
    return () => { cancelar = true }
  }, [datos, filas, geo, nivel, sinMapa, hayPuntos, metas, unMes])

  useEffect(() => () => { if (mapa.current.map) { mapa.current.map.remove(); mapa.current = { map: null, capa: null } } }, [])
  const crec = (v, p) => p > 0 ? (v - p) / p * 100 : null

  return (
    <div>
      <SelectorPeriodo value={periodo} onChange={setPeriodo} />

      <div className="row" style={{ flexWrap: 'wrap', gap: 6, margin: '8px 0' }}>
        <span>
          <button className="lk" onClick={() => subir(0)}>🇨🇴 Colombia</button>
          {nav.dep && <> › <button className="lk" onClick={() => subir(1)}>{nav.dep}</button></>}
          {nav.mun && <> › <button className="lk" onClick={() => subir(2)}>{bonito(nav.mun)}</button></>}
          {nav.com && <> › <b>{bonito(nav.com)}</b></>}
        </span>
        <span className="mut">{etiquetaPeriodo(periodo)}</span>
      </div>

      {!datos ? <p className="mut">Calculando mapa…</p> : (
        <>
          <div className="grid">
            <div className="card"><span className="cap">Ventas del período</span><b>{M(total)}</b></div>
            <div className="card"><span className="cap">Vs. período anterior</span><b>{crec(total, totalPrev) == null ? '—' : (crec(total, totalPrev) >= 0 ? '▲ ' : '▼ ') + F(Math.abs(crec(total, totalPrev)))}</b></div>
          </div>

          {proy ? (
            <div className="card" style={{ padding: 8 }}>
              <style>{CSS_MAPA}</style>
              {sinMapa ? (
              <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Mapa de ventas por ubicación">
                {geo && geo.features.map((f, i) => <path key={i} d={trazado(f)} style={{ fill: 'var(--head)', stroke: 'var(--line)', strokeWidth: 0.6 }} />)}
                {filas.filter(r => r.pos && r.v > 0).map(r => {
                  const [x, y] = proy(r.pos)
                  const rad = 6 + 24 * Math.sqrt(r.v / max)
                  return (
                    <g key={r.key} style={{ cursor: puedeEntrar ? 'pointer' : 'default' }} onClick={() => puedeEntrar && entrar(r)}>
                      <circle cx={x} cy={y} r={rad} style={{ fill: colorDe(r), fillOpacity: 0.72, stroke: 'var(--card)', strokeWidth: 1.5 }}><title>{`${r.nombre}: ${M(r.v)}`}</title></circle>
                      {rad > 13 && <text x={x} y={y + 3} textAnchor="middle" fontSize="9" fontWeight="700" style={{ fill: 'var(--on)', pointerEvents: 'none' }}>{r.nombre.length > 11 ? r.nombre.slice(0, 10) + '…' : r.nombre}</text>}
                    </g>
                  )
                })}
              </svg>
              ) : <div className="mapa-wrap"><div ref={mapEl} style={{ height: 340, width: '100%', borderRadius: 8, overflow: 'hidden' }} /></div>}
              <div className="mut" style={{ fontSize: 11, padding: '4px 6px' }}>
                Tamaño = ventas · <span style={{ color: 'var(--ok)' }}>● ≥100 %</span> <span style={{ color: 'var(--warn)' }}>● 70–99 %</span> <span style={{ color: 'var(--bad)' }}>● &lt;70 %</span> <span style={{ color: 'var(--bl)' }}>● sin meta</span>
                {sinMapa ? ' · sin mapa base (solo burbujas) ' : ' · toca una burbuja para entrar '}
                <button className="lk" onClick={() => setSinMapa(s => !s)}>{sinMapa ? 'Intentar mapa base' : 'Ver sin mapa base'}</button>
              </div>
            </div>
          ) : <div className="card mut">Todavía no hay clientes con ubicación en mapa para este nivel. Puedes ubicarlos desde el módulo Clientes (📍 Ubicar pendientes).</div>}

          <div className="tw">
            <table className="xl">
              <thead>
                <tr><th>{nivel === 'dep' ? 'Departamento' : nivel === 'mun' ? 'Municipio' : nivel === 'com' ? 'Comuna' : 'Cliente'}</th><th className="n">Ventas</th><th className="n">% total</th><th className="n">Crecimiento</th>{unMes && <><th className="n">Meta mes</th><th className="n">Cumpl.</th></>}</tr>
              </thead>
              <tbody>
                {filas.map(r => {
                  const g = crec(r.v, r.p), meta = metas[r.zk] || 0
                  return (
                    <tr key={r.key} style={{ cursor: puedeEntrar ? 'pointer' : 'default' }} onClick={() => puedeEntrar && entrar(r)}>
                      <td>{r.nombre}{puedeEntrar ? ' ›' : ''}{!r.pos && r.v > 0 ? <span className="mut"> · sin coordenadas</span> : null}</td>
                      <td className="n">{M(r.v)}</td>
                      <td className="n">{total > 0 ? F(r.v / total * 100) : '—'}</td>
                      <td className="n" style={{ color: g == null ? undefined : g >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{g == null ? (r.v > 0 ? 'nuevo' : '—') : (g >= 0 ? '▲ ' : '▼ ') + F(Math.abs(g))}</td>
                      {unMes && (
                        <>
                          <td className="n" onClick={e => e.stopPropagation()}>
                            {gerencia
                              ? <input type="number" inputMode="numeric" defaultValue={meta || ''} placeholder="Meta" style={{ width: 110, textAlign: 'right' }} onBlur={e => guardarMeta(r, e.target.value)} aria-label={`Meta de ${r.nombre}`} />
                              : (meta > 0 ? M(meta) : '—')}
                          </td>
                          <td className="n">{meta > 0 ? F(r.v / meta * 100) : '—'}</td>
                        </>
                      )}
                    </tr>
                  )
                })}
                {!filas.length && <tr><td colSpan={unMes ? 6 : 4} className="mut">Sin ventas en este período.</td></tr>}
                <tr className="tot"><td>TOTAL</td><td className="n">{M(total)}</td><td className="n">{total > 0 ? '100 %' : '—'}</td><td className="n">{crec(total, totalPrev) == null ? '—' : (crec(total, totalPrev) >= 0 ? '▲ ' : '▼ ') + F(Math.abs(crec(total, totalPrev)))}</td>{unMes && <td colSpan={2} />}</tr>
              </tbody>
            </table>
          </div>
          {gerencia && !unMes && <p className="mut">Las metas por zona se fijan y se comparan cuando eliges un solo mes.</p>}
          {gerencia && unMes && <p className="mut">Escribe la meta mensual de cada zona; se guarda al salir del campo.</p>}
          {aviso && <div className="al bad">{aviso}</div>}
        </>
      )}
    </div>
  )
}

// Si algo falla al dibujar el mapa, se muestra el error en lugar de dejar la pantalla en blanco
class ErrorMapa extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(e) { console.error('Mapa de ventas:', e) }
  render() {
    if (this.state.error) {
      return (
        <div className="card">
          <div className="al bad">⚠️ No se pudo mostrar el mapa: <b>{String((this.state.error && this.state.error.message) || this.state.error)}</b></div>
          <button onClick={() => this.setState({ error: null })}>Reintentar</button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function CRMMapaVentas(props) {
  return <ErrorMapa><MapaInterno {...props} /></ErrorMapa>
}