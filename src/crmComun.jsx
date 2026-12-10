import { useState, useEffect } from 'react'

// =========================================================
// CRM Ventas — piezas comunes (estilos, formato, componentes chicos)
// Diseño: blanco, crema claro y dorado suave, igual al prototipo aprobado.
// Todo el CSS vive bajo la clase .crm para no tocar el resto del ERP.
// =========================================================

export const CRM_CSS = `.crm{--bg:#FFFBF1;--card:#FFFFFF;--cream:#FCF3DB;--ink:#3B3328;--mut:#7A6F58;--line:#F0E2B8;--head:#F8EBC6;--zb:#FFFCF3;--gold:#E9CF8A;--gd:#D4A63F;--ac:#8C6418;--on:#fff;--ok:#3F7A58;--warn:#A06E15;--bl:#4A6D92;--bad:#B4543F;color-scheme:light;background:var(--bg);color:var(--ink);font:400 15px/1.45 Archivo,system-ui,sans-serif;padding:12px 14px 0;border-radius:12px;margin:0 auto;max-width:480px;min-height:78vh}
.crm.ancho{max-width:940px}
.crm button{font-family:inherit}
.crm .cnav{position:sticky;bottom:0;margin:14px -14px 0;background:var(--card);border-top:1px solid var(--gold);display:flex;border-radius:0 0 12px 12px;z-index:5}
.crm .cnav button{flex:1;border:0;border-radius:0;background:none;font-size:11px;line-height:1.25;padding:8px 1px;color:var(--mut)}
.crm .cnav button.on{color:var(--ac);font-weight:700;box-shadow:inset 0 2px 0 var(--ac);background:var(--cream)}
.crm .cmodal{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:2000}
.crm .cmodal>div{background:var(--bg);width:100%;max-width:480px;max-height:92%;overflow:auto;border-radius:14px 14px 0 0;padding:16px}
.crm .toast{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px;font-size:14px;max-width:90%;z-index:2100}
.crm .vista-prueba{background:var(--cream);border:1px dashed var(--gd);border-radius:10px;padding:8px 10px;margin-bottom:0}
.crm a{color:var(--ac)}
/* ---------- versión PC ---------- */
.crm.pc{max-width:1120px;padding:16px 24px 20px}
.crm.pc h1{font-size:22px}
.crm.pc .cnav{position:static;margin:0 0 14px;border:1px solid var(--gold);border-radius:10px;overflow:hidden}
.crm.pc .cnav button{display:flex;gap:8px;justify-content:center;align-items:center;font-size:14px;padding:11px 4px}
.crm.pc .cnav br{display:none}
.crm.pc .dos{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}
.crm.pc .lista{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:10px;margin-bottom:10px}
.crm.pc .lista .card{margin:0}
.crm.pc .cmodal{align-items:center}
.crm.pc .cmodal>div{max-width:560px;border-radius:14px;max-height:88vh}
.crm.pc .xl{min-width:0}
.crm.pc .toast{bottom:30px}
@media print{
  body *{visibility:hidden!important}
  .crm .sheet,.crm .sheet *{visibility:visible!important}
  .crm .sheet{position:absolute;left:0;top:0;width:100%;border:0;box-shadow:none}
  .crm .noprint{display:none!important}
}
.crm,.crm *{box-sizing:border-box}
.crm h1{font-size:20px;margin:0;font-weight:700;letter-spacing:-.01em}
.crm h2{font-size:14px;margin:18px 0 8px;font-weight:700}
.crm .cap{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--mut);font-weight:600}
.crm .mut{color:var(--mut);font-size:13px}
.crm .row{display:flex;justify-content:space-between;align-items:center;gap:8px}
.crm .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:10px}
.crm .big{font-size:30px;font-weight:600;letter-spacing:-.02em;line-height:1.1}
.crm .bar{height:6px;background:var(--line);border-radius:3px;position:relative;margin:12px 0 6px}
.crm .bar i{display:block;height:100%;background:var(--ac);border-radius:3px}
.crm .bar b{position:absolute;top:-4px;bottom:-4px;width:1px;background:var(--mut)}
.crm .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.crm .grid .card{margin:0}
.crm .grid b{font-size:17px;font-weight:600;display:block}
.crm button{font:inherit;font-size:14px;cursor:pointer;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:8px;padding:9px 12px;font-weight:500}
.crm button:focus-visible,.crm input:focus-visible,.crm select:focus-visible,.crm textarea:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.crm button:disabled{opacity:.5;cursor:default}
.crm .pri{background:var(--ac);color:var(--on);border-color:var(--ac)}
.crm .full{width:100%;margin-top:8px}
.crm .lk{border:0;background:none;color:var(--mut);padding:6px 0}
.crm .acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.crm input,.crm select,.crm textarea{font:inherit;font-size:14px;width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);margin:3px 0 8px}
.crm label{font-size:12px;color:var(--mut);font-weight:500}
.crm .tag{font-size:11.5px;font-weight:600;padding:2px 7px;border-radius:4px;border:1px solid currentColor;white-space:nowrap}
.crm .ok{color:var(--ok)}
.crm .warn{color:var(--warn)}
.crm .bl{color:var(--bl)}
.crm .bad{color:var(--bad)}
.crm .ac{color:var(--ac)}
.crm .al{border-left:3px solid var(--warn);background:var(--card);border-radius:6px;padding:8px 12px;margin-bottom:8px;font-size:14px}
.crm .al.bad{border-color:var(--bad)}
.crm .cnav{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);display:flex;justify-content:center;padding-bottom:env(safe-area-inset-bottom,0px);z-index:5;margin:0 auto}
.crm .cnav div{display:flex;width:100%}
.crm .cnav button{flex:1;border:0;border-radius:0;background:none;font-size:12px;padding:13px 1px;color:var(--mut)}
.crm .cnav button.on{color:var(--ac);font-weight:700;box-shadow:inset 0 2px 0 var(--ac)}
.crm .seg{display:flex;gap:0;margin:8px 0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}
.crm .seg button{flex:1;border:0;border-radius:0;padding:7px;font-size:13px;background:none;color:var(--mut)}
.crm .seg .on{background:var(--ink);color:var(--bg)}
.crm .it2{display:grid;grid-template-columns:1fr 1.2fr;gap:6px}
.crm .toast{position:fixed;left:50%;transform:translateX(-50%);bottom:74px;background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px;font-size:14px;max-width:90%;z-index:10}
.crm .pipe{display:flex;gap:6px;overflow-x:auto;margin-bottom:10px}
.crm .pipe div{flex:1;min-width:76px;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 2px}
.crm .pipe b{display:block;font-size:19px;font-weight:600}
.crm .trk{display:flex;gap:4px;margin-top:8px}
.crm .trk div{flex:1;font-size:11px;color:var(--mut)}
.crm .trk i{display:block;height:4px;background:var(--line);border-radius:2px;margin-bottom:3px}
.crm .trk .d i{background:var(--ok)}
.crm .trk .w i{background:var(--warn)}
.crm .trk .d,.crm .trk .w{color:var(--ink)}
.crm .rw{display:grid;grid-template-columns:112px 1fr auto;gap:8px;align-items:center;font-size:13px;margin:6px 0}
.crm .bt{height:8px;background:var(--line);border-radius:4px;overflow:hidden}
.crm .bt i{display:block;height:100%}
.crm .vb{display:flex;gap:8px;align-items:flex-end;height:130px}
.crm .vb div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;text-align:center;font-size:11px;color:var(--mut)}
.crm .vb i{display:block;background:var(--ac);border-radius:3px 3px 0 0;opacity:.85}
.crm .kp{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--c,var(--bl));border-radius:8px;padding:8px 12px}
.crm .kp span{font-size:12px;color:var(--mut);display:block}
.crm .kp b{font-size:19px;font-weight:600}
.crm .hd{display:flex;gap:12px;align-items:center;padding-bottom:10px;border-bottom:1px solid var(--line);margin:10px 0 12px}
.crm .sheet{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px;margin-bottom:10px}
.crm .info{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--line);border-left:1px solid var(--line);margin-bottom:12px}
.crm .info div{padding:6px 9px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);font-size:13px;font-weight:500}
.crm .info span{display:block;color:var(--mut);font-size:11px;font-weight:400}
.crm .tw{overflow-x:auto}
.crm .xl{border-collapse:collapse;width:100%;font-size:12.5px;min-width:620px}
.crm .xl th{background:var(--head);text-align:left;border-bottom:2px solid var(--ink);font-weight:600}
.crm .xl th,.crm .xl td{border:1px solid var(--line);padding:6px 8px}
.crm .xl td.n,.crm .xl th.n{text-align:right;font-variant-numeric:tabular-nums}
.crm .xl tr:nth-child(even) td{background:var(--zb)}
.crm .xl .tot td{font-weight:700;background:var(--head);border-top:2px solid var(--ink)}
.crm .sum{margin:12px 0 0 auto;max-width:310px;border:1px solid var(--line)}
.crm .sum div{display:flex;justify-content:space-between;padding:6px 9px;border-bottom:1px solid var(--line);font-size:13px}
.crm .sum .f{background:var(--head);font-weight:700}
.crm .firma{display:grid;grid-template-columns:1fr 1fr;gap:34px;margin-top:38px;text-align:center;font-size:12px;color:var(--mut)}
.crm .firma div{border-top:1px solid var(--ink);padding-top:4px}
.crm .sc{cursor:pointer;border-top:2px solid var(--ac)}
.crm .cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-bottom:10px;text-align:center}
.crm .cal b{font-size:11px;color:var(--mut);font-weight:500}
.crm .cal button{padding:7px 0;font-size:13px;position:relative;border-color:transparent;background:var(--card)}
.crm .cal .hoy{border-color:var(--ac)}
.crm .cal .on{background:var(--ink);color:var(--bg)}
.crm .cal i{position:absolute;bottom:3px;left:50%;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:var(--ac)}
.crm .g2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:10px;align-items:start}
.crm .fl{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}
@media (min-width:700px){.crm .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}}
.crm .card{box-shadow:0 1px 4px rgba(150,120,40,.08)}
.crm .grid .card,.crm .kp,.crm .pipe div,.crm .al{background:var(--cream)}
.crm .kp{border-left-color:var(--c,var(--gd))}
.crm .hd{border-bottom:2px solid var(--gold)}
.crm .sheet{border-color:var(--gold);box-shadow:0 2px 10px rgba(150,120,40,.12)}
.crm .xl th{background:var(--head);border-bottom:2px solid var(--gd)}
.crm .xl .tot td{border-top:2px solid var(--gd);background:var(--head)}
.crm .seg{border-color:var(--gold)}
.crm .seg .on,.crm .cal .on{background:var(--ac);color:var(--on)}
.crm button{border-color:var(--gold)}
.crm button:hover:not(:disabled){background:var(--cream)}
.crm .seg .on:hover,.crm .cal .on:hover,.crm .pri:hover:not(:disabled){background:var(--ac)}
.crm .pri{box-shadow:0 1px 3px rgba(138,109,36,.35)}
.crm .pri:hover{filter:brightness(1.08)}
.crm .cnav{border-top:1px solid var(--gold)}
.crm .cnav button{font-size:11px;line-height:1.25;padding:8px 1px}
.crm .cnav button.on{background:var(--cream)}
.crm .info{border-color:var(--gold)}
.crm .sum{border-color:var(--gold)}
.crm .firma div{border-top-color:var(--gd)}
.crm .cal .hoy{border-color:var(--gd)}
.crm .sc{border-top:3px solid var(--gd)}
.crm .tag{border-radius:999px}`

export function Estilos() { return <style>{CRM_CSS}</style> }

// Igual que App.jsx: celular = pantalla táctil (no depende del ancho de la ventana)
export function useEsMovil() {
  const q = '(pointer: coarse)'
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const f = e => setM(e.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return m
}

// ---------- formato ----------
export const TZ = 'America/Bogota'
export const M = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO')
export const F = x => (Number(x) || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %'
export const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
export const diaDe = ts => ts ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ts)) : ''
export const sumaDias = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
export const inicioMes = iso => iso.slice(0, 7) + '-01'
export const mesAnterior = iso => {
  const [y, m] = iso.slice(0, 7).split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 10)
}
export const nombreMes = iso => {
  const t = new Date(iso.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
export const mesCorto = iso => new Date(iso.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString('es-CO', { month: 'short', timeZone: 'UTC' }).replace('.', '')
export const finMes = iso => sumaDias(sumaDias(iso.slice(0, 7) + '-28', 7).slice(0, 7) + '-01', -1)

// Períodos rápidos para reportes y planillas: { tipo, desde, hasta } (fechas YYYY-MM-DD, ambas incluidas)
export const rangoPeriodo = (tipo, hoy = hoyISO()) => {
  const ini = inicioMes(hoy)
  if (tipo === 'mesAnt') { const a = mesAnterior(ini); return { desde: a, hasta: finMes(a) } }
  if (tipo === '3m') { return { desde: mesAnterior(mesAnterior(ini)), hasta: finMes(ini) } }
  if (tipo === 'anio') { return { desde: hoy.slice(0, 4) + '-01-01', hasta: hoy.slice(0, 4) + '-12-31' } }
  return { desde: ini, hasta: finMes(ini) }
}
export const periodoInicial = () => ({ tipo: 'mes', ...rangoPeriodo('mes') })
export const etiquetaPeriodo = p => {
  if (p.tipo === 'mes' || p.tipo === 'mesAnt') return nombreMes(p.desde)
  return `${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}`
}
export const enPeriodo = (ts, p) => { const d = diaDe(ts); return d >= p.desde && d <= p.hasta }

export const etiquetaDia = iso => {
  const h = hoyISO()
  if (iso === h) return 'Hoy'
  if (iso === sumaDias(h, 1)) return 'Mañana'
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
export const fechaCorta = v => {
  if (!v) return '—'
  const solo = /^\d{4}-\d\d-\d\d$/.test(String(v).slice(0, 10)) && String(v).length === 10
  return new Date(solo ? v + 'T12:00:00Z' : v).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', timeZone: solo ? 'UTC' : TZ }).replace('.', '')
}
// Números de la empresa para recibir los pedidos por WhatsApp: [texto, número con 57]
export const WA_EMPRESA = [['302 213 0107', '573022130107'], ['300 629 3875', '573006293875']]
export const linkWhatsAppNum = (num, texto) => `https://wa.me/${num}?text=${encodeURIComponent(texto)}`
// Abre el menú de compartir del celular (ahí se elige el grupo de pedidos); en PC copia el texto
export async function compartirTexto(texto) {
  if (navigator.share) {
    try { await navigator.share({ text: texto }); return 'ok' } catch (e) { return 'cancelado' }
  }
  try { await navigator.clipboard.writeText(texto); return 'copiado' } catch (e) { return 'error' }
}
export const soloDigitos = t => String(t || '').replace(/\D/g, '')
export const linkWhatsApp = (tel, texto) => {
  let d = soloDigitos(tel); if (d.length === 10) d = '57' + d
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`
}

// ---------- catálogos ----------
export const ETAPAS = [
  { id: 'nuevo', t: '🌱 Nuevo' }, { id: 'contactado', t: '📞 Contactado' },
  { id: 'cotizado', t: '🧾 Cotizado' }, { id: 'negociacion', t: '🤝 Negociación' },
]
export const TIPOS_AGENDA = { visita: '📍 Visita', llamada: '📞 Llamada', cobro: '💰 Cobro', seguimiento: '🔁 Seguimiento' }
// estado_calculado de vista_crm_pedidos -> texto, color y emoji
export const EST_PEDIDO = {
  por_aprobar: { t: 'Por confirmar', c: 'warn', e: '🕓' },
  confirmado: { t: 'Confirmado', c: 'bl', e: '✅' },
  despachado: { t: 'Despachado', c: 'warn', e: '🚚' },
  entregado_pagado: { t: 'Entregado y pagado', c: 'ok', e: '💚' },
  entregado_pendiente: { t: 'Entregado · pendiente de pago', c: 'warn', e: '⏳' },
  cancelado: { t: 'Cancelado', c: 'bad', e: '✖️' },
}
export const EST_COT = {
  borrador: { t: 'Borrador', c: '' }, enviada: { t: 'Enviada', c: 'warn' },
  aceptada: { t: 'Aceptada', c: 'ok' }, vencida: { t: 'Vencida', c: 'bad' }, rechazada: { t: 'Rechazada', c: 'bad' },
}
export const DEPARTAMENTOS = ['Amazonas','Antioquia','Arauca','Atlántico','Bogotá D.C.','Bolívar','Boyacá','Caldas','Caquetá','Casanare','Cauca','Cesar','Chocó','Córdoba','Cundinamarca','Guainía','Guaviare','Huila','La Guajira','Magdalena','Meta','Nariño','Norte de Santander','Putumayo','Quindío','Risaralda','San Andrés y Providencia','Santander','Sucre','Tolima','Valle del Cauca','Vaupés','Vichada']
export const MUNICIPIOS = ['Medellín','Envigado','Bello','Itagüí','Sabaneta','Rionegro','La Estrella','Copacabana','Caldas','Girardota','Guarne','Marinilla','El Retiro','La Ceja']

// ---------- componentes chicos ----------
export function Logo({ size = 44 }) {
  const [falla, setFalla] = useState(false)
  if (falla) {
    return (
      <div style={{ width: size, height: size, borderRadius: 8, background: 'var(--ac)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: size * 0.36 }}>M&amp;Y</div>
    )
  }
  return <img src="/logo.jpg" alt="Ahumados M&Y" width={size} height={size} style={{ objectFit: 'contain', borderRadius: 8 }} onError={() => setFalla(true)} />
}

export const Hd = ({ t }) => (
  <div className="hd"><Logo /><div><div className="cap">Ahumados M&amp;Y</div><h1>{t}</h1></div></div>
)

export const Seg = ({ value, opts, onChange }) => (
  <div className="seg">
    {opts.map(([id, txt]) => (
      <button key={id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{txt}</button>
    ))}
  </div>
)

export const Tag = ({ c = '', children }) => <span className={'tag ' + c}>{children}</span>

// Selector de período: este mes, mes pasado, 3 meses, año o rango de fechas
export function SelectorPeriodo({ value, onChange }) {
  return (
    <div className="noprint">
      <label>Período</label>
      <select value={value.tipo} aria-label="Período" onChange={e => {
        const t = e.target.value
        onChange(t === 'rango' ? { tipo: 'rango', desde: value.desde, hasta: value.hasta } : { tipo: t, ...rangoPeriodo(t) })
      }}>
        <option value="mes">Este mes</option>
        <option value="mesAnt">Mes pasado</option>
        <option value="3m">Últimos 3 meses</option>
        <option value="anio">Este año</option>
        <option value="rango">Rango de fechas…</option>
      </select>
      {value.tipo === 'rango' && (
        <div className="it2">
          <input type="date" value={value.desde} max={value.hasta} aria-label="Desde" onChange={e => onChange({ ...value, desde: e.target.value })} />
          <input type="date" value={value.hasta} min={value.desde} aria-label="Hasta" onChange={e => onChange({ ...value, hasta: e.target.value })} />
        </div>
      )}
    </div>
  )
}

export function Hoja({ onClose, children }) {
  return (
    <div className="cmodal" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div>{children}</div>
    </div>
  )
}

export const Kp = ({ l, v, c = 'var(--bl)' }) => (
  <div className="kp" style={{ '--c': c }}><span>{l}</span><b>{v}</b></div>
)

// Barras horizontales: filas = [etiqueta, valor, texto opcional]
export function Barras({ filas, color = 'var(--ac)' }) {
  const mx = Math.max(1, ...filas.map(f => f[1]))
  if (!filas.length) return <div className="mut">Sin datos todavía.</div>
  return filas.map((f, i) => (
    <div className="rw" key={i}>
      <span>{f[0]}</span>
      <div className="bt"><i style={{ width: (f[1] / mx * 100) + '%', background: color }} /></div>
      <b>{f[2] || M(f[1])}</b>
    </div>
  ))
}

// Barras verticales: filas = [etiqueta, valor]
export function BarrasV({ filas }) {
  const mx = Math.max(1, ...filas.map(f => f[1]))
  return (
    <div className="vb">
      {filas.map((f, i) => (
        <div key={i}><i style={{ height: (f[1] / mx * 100) + '%' }} /><span>{f[0]}</span></div>
      ))}
    </div>
  )
}

// Fecha: opciones rápidas + calendario
export function FechaRapida({ value, onChange }) {
  const h = hoyISO()
  const rapidas = [['Hoy', 0], ['Mañana', 1], ['En 3 días', 3], ['En una semana', 7]]
  return (
    <div className="it2">
      <select aria-label="Día rápido" value="" onChange={e => e.target.value && onChange(e.target.value)}>
        <option value="">Elegir rápido…</option>
        {rapidas.map(([t, n]) => <option key={t} value={sumaDias(h, n)}>{t}</option>)}
      </select>
      <input type="date" value={value} min={h} onChange={e => onChange(e.target.value)} aria-label="Calendario" />
    </div>
  )
}