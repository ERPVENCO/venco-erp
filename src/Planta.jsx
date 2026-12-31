import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import ConteoInsumos from './ConteoInsumos'
import { useNotasPlanta, ContenidoNotas } from './NotasFlotantes'

const ROJO = '#B22222'
const FONDO = '#F4F1ED'

const AREAS = ['Producción', 'Empaque', 'Mantenimiento', 'Limpieza', 'Bodega', 'Otro']

const ESTADOS_NOTA = {
  pendiente:  { t: 'Pendiente',  c: '#B45309', bg: '#FEF3C7' },
  en_proceso: { t: 'En proceso', c: '#1D4ED8', bg: '#DBEAFE' },
  hecho:      { t: 'Hecho',      c: '#166534', bg: '#DCFCE7' },
}
const ESTADOS_PEDIDO = {
  solicitado: { t: 'Solicitado', c: '#B45309', bg: '#FEF3C7' },
  aprobado:   { t: 'Aprobado',   c: '#1D4ED8', bg: '#DBEAFE' },
  comprado:   { t: 'Comprado',   c: '#6D28D9', bg: '#EDE9FE' },
  recibido:   { t: 'Recibido',   c: '#166534', bg: '#DCFCE7' },
  rechazado:  { t: 'Rechazado',  c: '#991B1B', bg: '#FEE2E2' },
  cancelado:  { t: 'Cancelado',  c: '#555',    bg: '#E5E5E5' },
}

const fmtFecha = (f) =>
  f ? new Date(f).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''
const fmtDia = (d) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short' }) : ''
const fmtNum = (n) => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })
const aNumero = (s) => Number(String(s ?? '').replace(',', '.'))

// ---------- estilos ----------
const card = { background: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' }
const campo = {
  width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cfc7bb', fontSize: 15,
  background: '#fff', color: '#222', boxSizing: 'border-box', fontFamily: 'inherit',
}
const etiqueta = { fontSize: 13, fontWeight: 600, color: '#555', marginBottom: 4, display: 'block' }
const btn = (color = ROJO, outline = false) => ({
  padding: '8px 14px', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer',
  border: `1px solid ${color}`, background: outline ? '#fff' : color, color: outline ? color : '#fff',
})
const chip = (activo) => ({
  padding: '6px 12px', borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: 'pointer',
  border: `1px solid ${activo ? ROJO : '#cfc7bb'}`, background: activo ? ROJO : '#fff', color: activo ? '#fff' : '#555',
})
const Badge = ({ e }) => (
  <span style={{ background: e.bg, color: e.c, padding: '3px 9px', borderRadius: 20, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>{e.t}</span>
)
const Urgente = () => (
  <span style={{ background: '#FEE2E2', color: '#991B1B', padding: '3px 9px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>🔥 Urgente</span>
)
const Aviso = ({ msg, onClose }) =>
  msg ? (
    <div style={{ background: '#FEE2E2', color: '#991B1B', padding: '10px 12px', borderRadius: 8, marginBottom: 10, fontSize: 14, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
      <span>{msg}</span>
      <button onClick={onClose} style={{ border: 'none', background: 'none', color: '#991B1B', cursor: 'pointer', fontWeight: 700 }}>✕</button>
    </div>
  ) : null

// =====================================================
//  PANTALLA PRINCIPAL
//  Props: rol  → 'admin' (Gerencia) aprueba pedidos y gestiona notas
// =====================================================
export default function Planta({ rol }) {
  const esGerencia = rol === 'admin'
  const [tab, setTab] = useState('notas')
  const notasInt = useNotasPlanta(esGerencia) // notas internas (las mismas de la ventana flotante)
  const [empleados, setEmpleados] = useState([])
  const [email, setEmail] = useState('')
  const [quienId, setQuienId] = useState(() => {
    try { return localStorage.getItem('planta_quien') || '' } catch { return '' }
  })
  // Si cambian "quién eres" desde las notas flotantes, se refleja aquí
  useEffect(() => {
    const h = (e) => setQuienId(e.detail || '')
    window.addEventListener('planta-quien', h)
    return () => window.removeEventListener('planta-quien', h)
  }, [])

  useEffect(() => {
    supabase.from('empleados').select('id,nombre,apellidos,estado').order('nombre').then(({ data }) => {
      setEmpleados((data || []).filter((e) => !e.estado || e.estado === 'activo'))
    })
    supabase.auth.getUser().then(({ data }) => setEmail(data?.user?.email || ''))
  }, [])

  const elegirQuien = (v) => {
    setQuienId(v)
    try { localStorage.setItem('planta_quien', v) } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new CustomEvent('planta-quien', { detail: v }))
  }

  const emp = empleados.find((e) => String(e.id) === String(quienId))
  const nombreQuien = emp ? `${emp.nombre || ''} ${emp.apellidos || ''}`.trim() : ''
  const actor = nombreQuien || (esGerencia ? email || 'Gerencia' : '')

  return (
    <div style={{ background: FONDO, minHeight: '100%', padding: 16 }}>
      <h2 style={{ margin: '0 0 12px', color: ROJO }}>🏭 Planta</h2>

      <div style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <label style={{ ...etiqueta, margin: 0 }}>👤 ¿Quién está usando la pantalla?</label>
        <select value={quienId} onChange={(e) => elegirQuien(e.target.value)} style={{ ...campo, width: 'auto', minWidth: 200, flex: 1 }}>
          <option value="">{esGerencia ? 'Gerencia (sin elegir)' : 'Elige tu nombre…'}</option>
          {empleados.map((e) => (
            <option key={e.id} value={e.id}>{`${e.nombre || ''} ${e.apellidos || ''}`.trim()}</option>
          ))}
        </select>
      </div>

      {notasInt.porAvisar > 0 && tab !== 'internas' && (
        <div onClick={() => setTab('internas')} style={{ background: '#FEF3C7', color: '#92400E', padding: '10px 12px', borderRadius: 8, marginBottom: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
          🔔 Tienes {notasInt.porAvisar} {notasInt.porAvisar === 1 ? 'recordatorio' : 'recordatorios'} para hoy o vencidos. Toca para verlos.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button onClick={() => setTab('notas')} style={{ ...chip(tab === 'notas'), flex: 1, padding: '10px 0', fontSize: 14 }}>📝 Pendientes</button>
        <button onClick={() => setTab('pedidos')} style={{ ...chip(tab === 'pedidos'), flex: 1, padding: '10px 0', fontSize: 14 }}>🛒 Pedidos</button>
        <button onClick={() => setTab('internas')} style={{ ...chip(tab === 'internas'), flex: 1, padding: '10px 0', fontSize: 14 }}>🗒️ Mis notas{notasInt.porAvisar > 0 ? ` (${notasInt.porAvisar})` : ''}</button>
      </div>

      {tab === 'notas' && <Notas esGerencia={esGerencia} quienId={quienId} actor={actor} />}
      {tab === 'pedidos' && <Pedidos esGerencia={esGerencia} quienId={quienId} actor={actor} />}
      {tab === 'internas' && (
        <div style={card}>
          <div style={{ zoom: 1.2 }}>
            <ContenidoNotas n={notasInt} mostrarQuien={false} rejilla />
          </div>
        </div>
      )}
    </div>
  )
}

// =====================================================
//  PENDIENTES (NOTAS)
// =====================================================
function Notas({ esGerencia, quienId, actor }) {
  const [notas, setNotas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [filtro, setFiltro] = useState('abiertas')
  const [soloUrgentes, setSoloUrgentes] = useState(false)
  const [form, setForm] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase.from('planta_notas').select('*').order('creado_en', { ascending: false }).limit(300)
    if (err) setError('No se pudieron cargar las notas: ' + err.message)
    else { setNotas(data || []); setError('') }
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const lista = useMemo(() => {
    let l = notas
    if (filtro === 'abiertas') l = l.filter((n) => n.estado !== 'hecho')
    else if (filtro === 'hechas') l = l.filter((n) => n.estado === 'hecho')
    if (soloUrgentes) l = l.filter((n) => n.prioridad === 'urgente')
    return [...l].sort((a, b) =>
      filtro === 'hechas' ? 0 : (b.prioridad === 'urgente') - (a.prioridad === 'urgente'))
  }, [notas, filtro, soloUrgentes])

  const abiertas = notas.filter((n) => n.estado !== 'hecho').length

  const guardar = async () => {
    if (!actor) return setError('Elige arriba quién deja la nota.')
    if (!form.titulo.trim()) return setError('Escribe un título para la nota.')
    setGuardando(true)
    const { error: err } = await supabase.from('planta_notas').insert({
      titulo: form.titulo.trim(),
      detalle: form.detalle.trim() || null,
      prioridad: form.prioridad,
      area: form.area,
      creado_por_id: quienId || null,
      creado_por_nombre: actor,
    })
    setGuardando(false)
    if (err) return setError('No se pudo guardar: ' + err.message)
    setForm(null); setError(''); cargar()
  }

  const cambiarEstado = async (n, estado) => {
    if (!actor) return setError('Elige arriba tu nombre para registrar quién lo atendió.')
    const upd = estado === 'pendiente'
      ? { estado, atendido_por_nombre: null, atendido_en: null }
      : { estado, atendido_por_nombre: actor, atendido_en: new Date().toISOString() }
    const { error: err } = await supabase.from('planta_notas').update(upd).eq('id', n.id)
    if (err) return setError('No se pudo actualizar: ' + err.message)
    setError(''); cargar()
  }

  const comentar = async (n, texto) => {
    const { error: err } = await supabase.from('planta_notas').update({ comentario_gerencia: texto.trim() || null }).eq('id', n.id)
    if (err) return setError('No se pudo guardar el comentario: ' + err.message)
    setError(''); cargar()
  }

  const eliminar = async (n) => {
    const { error: err } = await supabase.from('planta_notas').delete().eq('id', n.id)
    if (err) return setError('No se pudo eliminar: ' + err.message)
    setError(''); cargar()
  }

  return (
    <div>
      <Aviso msg={error} onClose={() => setError('')} />

      {!form && (
        <button onClick={() => setForm({ titulo: '', detalle: '', prioridad: 'normal', area: AREAS[0] })} style={{ ...btn(), width: '100%', padding: 12, fontSize: 16, marginBottom: 12 }}>
          ＋ Dejar un pendiente
        </button>
      )}

      {form && (
        <div style={card}>
          <label style={etiqueta}>¿Qué hay pendiente?</label>
          <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ej: Se dañó el sello de la selladora 2" style={{ ...campo, marginBottom: 10 }} />
          <label style={etiqueta}>Detalle (opcional)</label>
          <textarea value={form.detalle} onChange={(e) => setForm({ ...form, detalle: e.target.value })} rows={3} style={{ ...campo, marginBottom: 10, resize: 'vertical' }} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 150 }}>
              <label style={etiqueta}>Área</label>
              <select value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} style={campo}>
                {AREAS.map((a) => <option key={a}>{a}</option>)}
              </select>
            </div>
            <div style={{ flex: 1, minWidth: 150 }}>
              <label style={etiqueta}>Prioridad</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => setForm({ ...form, prioridad: 'normal' })} style={{ ...chip(form.prioridad === 'normal'), flex: 1 }}>Normal</button>
                <button onClick={() => setForm({ ...form, prioridad: 'urgente' })} style={{ ...chip(form.prioridad === 'urgente'), flex: 1 }}>🔥 Urgente</button>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={guardar} disabled={guardando} style={{ ...btn(), flex: 1 }}>{guardando ? 'Guardando…' : 'Guardar pendiente'}</button>
            <button onClick={() => { setForm(null); setError('') }} style={btn('#777', true)}>Cancelar</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <button onClick={() => setFiltro('abiertas')} style={chip(filtro === 'abiertas')}>Abiertas ({abiertas})</button>
        <button onClick={() => setFiltro('hechas')} style={chip(filtro === 'hechas')}>Hechas</button>
        <button onClick={() => setFiltro('todas')} style={chip(filtro === 'todas')}>Todas</button>
        <button onClick={() => setSoloUrgentes(!soloUrgentes)} style={chip(soloUrgentes)}>🔥 Solo urgentes</button>
      </div>

      {cargando && <p style={{ color: '#777' }}>Cargando…</p>}
      {!cargando && lista.length === 0 && (
        <div style={{ ...card, textAlign: 'center', color: '#777' }}>
          {filtro === 'abiertas' ? 'No hay pendientes abiertos. Usa el botón de arriba para dejar el primero.' : 'No hay notas en esta lista.'}
        </div>
      )}

      {lista.map((n) => (
        <NotaCard key={n.id} n={n} esGerencia={esGerencia} onEstado={cambiarEstado} onComentar={comentar} onEliminar={eliminar} />
      ))}
    </div>
  )
}

function NotaCard({ n, esGerencia, onEstado, onComentar, onEliminar }) {
  const [comentando, setComentando] = useState(false)
  const [texto, setTexto] = useState(n.comentario_gerencia || '')
  const [confirmando, setConfirmando] = useState(false)

  return (
    <div style={{ ...card, borderLeft: `5px solid ${n.prioridad === 'urgente' ? ROJO : '#d9d2c8'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <strong style={{ fontSize: 16, color: '#222' }}>{n.titulo}</strong>
        <Badge e={ESTADOS_NOTA[n.estado]} />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
        {n.prioridad === 'urgente' && <Urgente />}
        {n.area && <span style={{ background: '#F3F0EA', color: '#555', padding: '3px 9px', borderRadius: 20, fontSize: 12 }}>{n.area}</span>}
      </div>
      {n.detalle && <p style={{ margin: '4px 0 8px', color: '#444', whiteSpace: 'pre-wrap', fontSize: 14 }}>{n.detalle}</p>}
      <div style={{ fontSize: 12, color: '#888' }}>
        Dejada por {n.creado_por_nombre || '—'} · {fmtFecha(n.creado_en)}
        {n.atendido_por_nombre && <><br />{n.estado === 'hecho' ? '✅ Hecha' : '🔧 Tomada'} por {n.atendido_por_nombre} · {fmtFecha(n.atendido_en)}</>}
      </div>

      {n.comentario_gerencia && !comentando && (
        <div style={{ background: '#FFF7E6', borderRadius: 8, padding: '8px 10px', marginTop: 8, fontSize: 13, color: '#5b4a1f' }}>
          💬 Gerencia: {n.comentario_gerencia}
        </div>
      )}

      {comentando && (
        <div style={{ marginTop: 8 }}>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder="Comentario para planta" style={{ ...campo, marginBottom: 6 }} />
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => { onComentar(n, texto); setComentando(false) }} style={btn()}>Guardar</button>
            <button onClick={() => setComentando(false)} style={btn('#777', true)}>Cancelar</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        {n.estado === 'pendiente' && <button onClick={() => onEstado(n, 'en_proceso')} style={btn('#1D4ED8')}>🔧 Tomarla</button>}
        {n.estado !== 'hecho' && <button onClick={() => onEstado(n, 'hecho')} style={btn('#166534')}>✅ Hecha</button>}
        {n.estado === 'hecho' && <button onClick={() => onEstado(n, 'pendiente')} style={btn('#777', true)}>↩️ Reabrir</button>}
        {esGerencia && !comentando && <button onClick={() => setComentando(true)} style={btn('#B45309', true)}>💬 Comentar</button>}
        {esGerencia && !confirmando && <button onClick={() => setConfirmando(true)} style={btn('#991B1B', true)}>🗑️</button>}
        {esGerencia && confirmando && (
          <>
            <button onClick={() => onEliminar(n)} style={btn('#991B1B')}>Sí, eliminar</button>
            <button onClick={() => setConfirmando(false)} style={btn('#777', true)}>No</button>
          </>
        )}
      </div>
    </div>
  )
}

// =====================================================
//  PEDIDOS DE PLANTA
// =====================================================
const nuevoItem = () => ({ k: Math.random().toString(36).slice(2), producto_id: '', nombre: '', cantidad: '', unidad: '', libre: false })

function Pedidos({ esGerencia, quienId, actor }) {
  const [pedidos, setPedidos] = useState([])
  const [productos, setProductos] = useState([])
  const [contados, setContados] = useState([]) // insumos que exigen conteo al pedirlos
  useEffect(() => { supabase.from('insumo_conteo').select('producto_id').then(({ data }) => setContados((data || []).map((x) => String(x.producto_id)))) }, [])
  const [cargando, setCargando] = useState(true)
  const [filtro, setFiltro] = useState('activos')
  const [form, setForm] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('planta_pedidos').select('*, planta_pedido_items(*)').order('creado_en', { ascending: false }).limit(200)
    if (err) setError('No se pudieron cargar los pedidos: ' + err.message)
    else { setPedidos(data || []); setError('') }
    setCargando(false)
  }, [])

  useEffect(() => {
    cargar()
    ;(async () => {
      let r = await supabase.from('productos')
        .select('id,nombre,unidad,stock_actual,stock_minimo,categoria_mp,tipo_inventario,activo')
        .eq('tipo_inventario', 'materia_prima').order('nombre')
      if (r.error) { // si alguna columna no existe, se piden todas
        r = await supabase.from('productos').select('*').eq('tipo_inventario', 'materia_prima').order('nombre')
      }
      if (r.error) setError('No se pudo cargar el catálogo de productos: ' + r.error.message)
      else setProductos((r.data || []).filter((p) => p.activo !== false))
    })()
  }, [cargar])

  // Las mezclas se piden por bolsas: solo se trae el nombre, nunca los ingredientes
  const [mezclas, setMezclas] = useState([])
  useEffect(() => { supabase.from('formulaciones').select('id,nombre').eq('activo', true).order('nombre').then(({ data }) => setMezclas(data || [])) }, [])
  // Planta solo ve los insumos autorizados (los del conteo); gerencia ve todos
  const visibles = useMemo(() => productos.filter((p) => esGerencia || p.categoria_mp !== 'insumos' || contados.includes(String(p.id))), [productos, contados, esGerencia])

  const grupos = useMemo(() => {
    const g = {}
    visibles.forEach((p) => { const k = p.categoria_mp || 'materia_prima'; (g[k] = g[k] || []).push(p) })
    return g
  }, [visibles])
  const nombreGrupo = (k) => ({ materia_prima: 'Materia prima', insumos: 'Insumos', empaques: 'Empaques' }[k] || k)

  const lista = pedidos.filter((p) =>
    filtro === 'activos' ? ['solicitado', 'aprobado', 'comprado'].includes(p.estado)
      : filtro === 'cerrados' ? ['recibido', 'rechazado', 'cancelado'].includes(p.estado) : true)
  const porAprobar = pedidos.filter((p) => p.estado === 'solicitado').length
  const activos = pedidos.filter((p) => ['solicitado', 'aprobado', 'comprado'].includes(p.estado)).length

  // ----- formulario -----
  const setItem = (k, cambios) => setForm((f) => ({ ...f, items: f.items.map((i) => (i.k === k ? { ...i, ...cambios } : i)) }))
  const elegirProducto = (k, v) => {
    if (v.startsWith('mezcla:')) {
      const m = mezclas.find((x) => String(x.id) === v.slice(7))
      return setItem(k, { libre: false, mezcla: v.slice(7), producto_id: '', nombre: `Mezcla ${m?.nombre || ''}`, unidad: 'bolsas', queda: '' })
    }
    if (v === '__libre__') return setItem(k, { mezcla: '', queda: '', libre: true, producto_id: '', nombre: '', unidad: '' })
    const p = productos.find((x) => String(x.id) === v)
    setItem(k, { queda: '', mezcla: '', libre: false, producto_id: v, nombre: p?.nombre || '', unidad: p?.unidad || '' })
  }
  const agregarBajoMinimo = () => {
    const faltantes = visibles.filter((p) => Number(p.stock_minimo) > 0 && Number(p.stock_actual) < Number(p.stock_minimo))
    if (faltantes.length === 0) return setError('No hay productos por debajo del mínimo.')
    const nuevos = faltantes.map((p) => ({
      ...nuevoItem(), producto_id: String(p.id), nombre: p.nombre, unidad: p.unidad || '',
      cantidad: String(Math.round((Number(p.stock_minimo) - Number(p.stock_actual)) * 100) / 100),
    }))
    setForm((f) => ({ ...f, items: [...f.items.filter((i) => i.nombre.trim()), ...nuevos] }))
    setError('')
  }

  const guardar = async () => {
    if (!actor) return setError('Elige arriba quién hace el pedido.')
    const items = form.items.filter((i) => i.nombre.trim() && aNumero(i.cantidad) > 0)
    if (items.length === 0) return setError('Agrega al menos un ítem con nombre y cantidad mayor a 0.')
    const porContar = items.filter((i) => contados.includes(i.producto_id))
    if (porContar.some((i) => String(i.queda ?? '').trim() === '' || !(aNumero(i.queda) >= 0))) return setError('Escribe cuánto queda de cada insumo marcado con ⚖️.')
    setGuardando(true)
    const { data: ped, error: e1 } = await supabase.from('planta_pedidos').insert({
      solicitado_por_id: quienId || null,
      solicitado_por_nombre: actor,
      urgencia: form.urgencia,
      para_fecha: form.para_fecha || null,
      observaciones: form.observaciones.trim() || null,
    }).select().single()
    if (e1) { setGuardando(false); return setError('No se pudo crear el pedido: ' + e1.message) }

    const filas = items.map((i) => {
      const p = productos.find((x) => String(x.id) === i.producto_id)
      return {
        pedido_id: ped.id,
        producto_id: i.producto_id || null,
        nombre: i.nombre.trim(),
        cantidad: aNumero(i.cantidad),
        unidad: i.unidad.trim() || null,
        stock_al_pedir: p ? Number(p.stock_actual) : null,
      }
    })
    const { error: e2 } = await supabase.from('planta_pedido_items').insert(filas)
    if (e2) {
      await supabase.from('planta_pedidos').delete().eq('id', ped.id)
      setGuardando(false)
      return setError('No se pudieron guardar los ítems: ' + e2.message)
    }
    for (const i of porContar) {
      const { error: e3 } = await supabase.rpc('registrar_conteo', { p_insumo: i.producto_id, p_queda: aNumero(i.queda), p_origen: 'pedido', p_usuario: actor })
      if (e3) window.alert(`El pedido se envió, pero no se guardó el conteo de ${i.nombre}: ${e3.message}\nRegístralo con el botón "Conteo de insumos".`)
    }
    setGuardando(false); setForm(null); setError(''); cargar()
  }

  // ----- acciones sobre un pedido -----
  const actualizar = async (p, cambios) => {
    const { error: err } = await supabase.from('planta_pedidos').update(cambios).eq('id', p.id)
    if (err) return setError('No se pudo actualizar el pedido: ' + err.message)
    setError(''); cargar()
  }
  const ahora = () => new Date().toISOString()
  const acciones = {
    aprobar: (p) => actualizar(p, { estado: 'aprobado', aprobado_por: actor, aprobado_en: ahora() }),
    rechazar: (p, motivo) => actualizar(p, { estado: 'rechazado', motivo_rechazo: motivo || null, aprobado_por: actor, aprobado_en: ahora() }),
    comprado: (p) => actualizar(p, { estado: 'comprado', comprado_en: ahora() }),
    recibido: (p) => actualizar(p, { estado: 'recibido', recibido_por: actor, recibido_en: ahora() }),
    cancelar: (p) => actualizar(p, { estado: 'cancelado' }),
  }
  const requiereNombre = (fn) => (...a) => (actor ? fn(...a) : setError('Elige arriba tu nombre para registrar quién hizo este paso.'))

  return (
    <div>
      <Aviso msg={error} onClose={() => setError('')} />

      <ConteoInsumos gerencia={esGerencia} usuario={actor} origen="planta" />

      {!form && (
        <button onClick={() => setForm({ urgencia: 'normal', para_fecha: '', observaciones: '', items: [nuevoItem()] })} style={{ ...btn(), width: '100%', padding: 12, fontSize: 16, marginBottom: 12 }}>
          ＋ Hacer un pedido
        </button>
      )}

      {form && (
        <div style={card}>
          <strong style={{ color: ROJO }}>Nuevo pedido</strong>

          {form.items.map((i, idx) => {
            const p = productos.find((x) => String(x.id) === i.producto_id)
            const bajo = p && Number(p.stock_minimo) > 0 && Number(p.stock_actual) < Number(p.stock_minimo)
            return (
              <div key={i.k} style={{ background: '#FAF8F5', borderRadius: 10, padding: 10, marginTop: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#555' }}>Ítem {idx + 1}</span>
                  {form.items.length > 1 && (
                    <button onClick={() => setForm({ ...form, items: form.items.filter((x) => x.k !== i.k) })} style={{ border: 'none', background: 'none', color: '#991B1B', cursor: 'pointer' }}>Quitar</button>
                  )}
                </div>
                <select value={i.libre ? '__libre__' : i.mezcla ? `mezcla:${i.mezcla}` : i.producto_id} onChange={(e) => elegirProducto(i.k, e.target.value)} style={{ ...campo, marginBottom: 6 }}>
                  <option value="">Elige qué necesitas…</option>
                  {Object.entries(grupos).map(([g, arr]) => arr.length > 0 && (
                    <optgroup key={g} label={nombreGrupo(g)}>
                      {arr.map((x) => <option key={x.id} value={String(x.id)}>{x.nombre}</option>)}
                    </optgroup>
                  ))}
                  {mezclas.length > 0 && (
                    <optgroup label="Mezclas (por bolsas)">
                      {mezclas.map((m) => <option key={m.id} value={`mezcla:${m.id}`}>{m.nombre}</option>)}
                    </optgroup>
                  )}
                  <option value="__libre__">✏️ Otra cosa (escribirla)</option>
                </select>
                {i.libre && (
                  <input value={i.nombre} onChange={(e) => setItem(i.k, { nombre: e.target.value })} placeholder="¿Qué necesitas? Ej: Guantes talla M" style={{ ...campo, marginBottom: 6 }} />
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  <input value={i.cantidad} onChange={(e) => setItem(i.k, { cantidad: e.target.value })} inputMode="decimal" placeholder={i.mezcla ? '¿Cuántas bolsas?' : 'Cantidad'} style={{ ...campo, flex: 1 }} />
                  <input value={i.unidad} readOnly={!!i.mezcla} onChange={(e) => setItem(i.k, { unidad: e.target.value })} placeholder="Unidad (kg, cajas…)" style={{ ...campo, flex: 1 }} />
                </div>
                {contados.includes(i.producto_id) && (
                  <div style={{ marginTop: 8 }}>
                    <label style={etiqueta}>⚖️ ¿Cuánto queda hoy? ({p?.unidad || 'g'}) *</label>
                    <input value={i.queda || ''} onChange={(e) => setItem(i.k, { queda: e.target.value })} inputMode="decimal" placeholder="Pesa lo que queda" style={campo} />
                  </div>
                )}
                {p && (
                  <div style={{ fontSize: 12, marginTop: 6, color: bajo ? '#991B1B' : '#777' }}>
                    {bajo ? '⚠️ ' : ''}En stock: {fmtNum(p.stock_actual)} {p.unidad || ''}
                    {Number(p.stock_minimo) > 0 && ` · mínimo ${fmtNum(p.stock_minimo)}`}
                  </div>
                )}
              </div>
            )
          })}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 14px' }}>
            <button onClick={() => setForm({ ...form, items: [...form.items, nuevoItem()] })} style={btn('#444', true)}>＋ Otro ítem</button>
            <button onClick={agregarBajoMinimo} style={btn('#B45309', true)}>⚠️ Agregar lo que está bajo el mínimo</button>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ flex: 1, minWidth: 150 }}>
              <label style={etiqueta}>Urgencia</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => setForm({ ...form, urgencia: 'normal' })} style={{ ...chip(form.urgencia === 'normal'), flex: 1 }}>Normal</button>
                <button onClick={() => setForm({ ...form, urgencia: 'urgente' })} style={{ ...chip(form.urgencia === 'urgente'), flex: 1 }}>🔥 Urgente</button>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 150 }}>
              <label style={etiqueta}>¿Para cuándo lo necesitan?</label>
              <input type="date" value={form.para_fecha} onChange={(e) => setForm({ ...form, para_fecha: e.target.value })} style={campo} />
            </div>
          </div>

          <label style={etiqueta}>Observaciones (opcional)</label>
          <textarea value={form.observaciones} onChange={(e) => setForm({ ...form, observaciones: e.target.value })} rows={2} style={{ ...campo, marginBottom: 12 }} />

          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={guardar} disabled={guardando} style={{ ...btn(), flex: 1 }}>{guardando ? 'Enviando…' : 'Enviar pedido'}</button>
            <button onClick={() => { setForm(null); setError('') }} style={btn('#777', true)}>Cancelar</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <button onClick={() => setFiltro('activos')} style={chip(filtro === 'activos')}>En curso ({activos})</button>
        <button onClick={() => setFiltro('cerrados')} style={chip(filtro === 'cerrados')}>Cerrados</button>
        <button onClick={() => setFiltro('todos')} style={chip(filtro === 'todos')}>Todos</button>
      </div>
      {esGerencia && porAprobar > 0 && (
        <div style={{ background: '#FEF3C7', color: '#92400E', padding: '10px 12px', borderRadius: 8, marginBottom: 12, fontSize: 14, fontWeight: 600 }}>
          ⏳ {porAprobar} {porAprobar === 1 ? 'pedido espera' : 'pedidos esperan'} tu aprobación
        </div>
      )}

      {cargando && <p style={{ color: '#777' }}>Cargando…</p>}
      {!cargando && lista.length === 0 && (
        <div style={{ ...card, textAlign: 'center', color: '#777' }}>No hay pedidos en esta lista.</div>
      )}

      {lista.map((p) => (
        <PedidoCard key={p.id} p={p} esGerencia={esGerencia} acciones={{
          aprobar: requiereNombre(acciones.aprobar), rechazar: requiereNombre(acciones.rechazar),
          comprado: requiereNombre(acciones.comprado), recibido: requiereNombre(acciones.recibido),
          cancelar: acciones.cancelar,
        }} />
      ))}
    </div>
  )
}

function PedidoCard({ p, esGerencia, acciones }) {
  const [rechazando, setRechazando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const items = p.planta_pedido_items || []

  return (
    <div style={{ ...card, borderLeft: `5px solid ${p.urgencia === 'urgente' ? ROJO : '#d9d2c8'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 16 }}>{p.folio}</strong>
        <Badge e={ESTADOS_PEDIDO[p.estado]} />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
        {p.urgencia === 'urgente' && <Urgente />}
        {p.para_fecha && <span style={{ background: '#F3F0EA', color: '#555', padding: '3px 9px', borderRadius: 20, fontSize: 12 }}>📅 Para el {fmtDia(p.para_fecha)}</span>}
      </div>

      <div style={{ background: '#FAF8F5', borderRadius: 8, padding: '6px 10px', margin: '6px 0' }}>
        {items.map((i) => (
          <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0', fontSize: 14, borderBottom: '1px solid #eee8de' }}>
            <span>{i.nombre}</span>
            <strong style={{ whiteSpace: 'nowrap' }}>{fmtNum(i.cantidad)} {i.unidad || ''}</strong>
          </div>
        ))}
      </div>

      {p.observaciones && <p style={{ margin: '6px 0', fontSize: 13, color: '#555', whiteSpace: 'pre-wrap' }}>📌 {p.observaciones}</p>}
      {p.estado === 'rechazado' && p.motivo_rechazo && (
        <div style={{ background: '#FEE2E2', color: '#991B1B', borderRadius: 8, padding: '8px 10px', fontSize: 13, margin: '6px 0' }}>Motivo: {p.motivo_rechazo}</div>
      )}

      <div style={{ fontSize: 12, color: '#888' }}>
        Pedido por {p.solicitado_por_nombre || '—'} · {fmtFecha(p.creado_en)}
        {p.aprobado_por && <><br />{p.estado === 'rechazado' ? 'Rechazado' : 'Aprobado'} por {p.aprobado_por} · {fmtFecha(p.aprobado_en)}</>}
        {p.comprado_en && <><br />🛍️ Comprado · {fmtFecha(p.comprado_en)}</>}
        {p.recibido_en && <><br />📦 Recibido por {p.recibido_por || '—'} · {fmtFecha(p.recibido_en)}</>}
      </div>

      {rechazando && (
        <div style={{ marginTop: 8 }}>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo del rechazo" style={{ ...campo, marginBottom: 6 }} />
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => { acciones.rechazar(p, motivo.trim()); setRechazando(false) }} style={btn('#991B1B')}>Confirmar rechazo</button>
            <button onClick={() => setRechazando(false)} style={btn('#777', true)}>Volver</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        {esGerencia && p.estado === 'solicitado' && !rechazando && (
          <>
            <button onClick={() => acciones.aprobar(p)} style={btn('#166534')}>✅ Aprobar</button>
            <button onClick={() => setRechazando(true)} style={btn('#991B1B', true)}>Rechazar</button>
          </>
        )}
        {esGerencia && p.estado === 'aprobado' && <button onClick={() => acciones.comprado(p)} style={btn('#6D28D9')}>🛍️ Marcar comprado</button>}
        {(p.estado === 'aprobado' || p.estado === 'comprado') && <button onClick={() => acciones.recibido(p)} style={btn('#166534')}>📦 Ya lo recibimos</button>}
        {p.estado === 'solicitado' && <button onClick={() => acciones.cancelar(p)} style={btn('#777', true)}>Cancelar pedido</button>}
      </div>
    </div>
  )
}