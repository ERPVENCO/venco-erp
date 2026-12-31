import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'

const ROJO = '#B22222'
const FONDO = '#F4F1ED'

// ---- Tamaños (ajústalos aquí) ----
const BOTON_FLOTANTE = 28    // diámetro del botón 📝 (más pequeño que el de la calculadora)
const BOTON_CALCULADORA = 34 // debe coincidir con BOTON_FLOTANTE de CalculadoraFlotante.jsx
const ANCHO_PANEL = 240
const AUMENTO = 1.4          // cuánto crece la ventana al darle "A+"
// El botón de notas es más chico: se centra justo encima del de la calculadora
const SANGRIA = 16 + Math.round((BOTON_CALCULADORA - BOTON_FLOTANTE) / 2)

const COLORES = { amarillo: '#FEF3A6', verde: '#D7F2D0', azul: '#D6E6FA', rosa: '#FADBE6' }

const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const fmtDia = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short' }) : '')
const fmtFecha = (f) =>
  f ? new Date(f).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''

const campo = {
  width: '100%', padding: '4px 6px', borderRadius: 6, border: '1px solid #cfc7bb', fontSize: 12,
  background: '#fff', color: '#222', boxSizing: 'border-box', fontFamily: 'inherit',
}
const mini = (color = ROJO, outline = false) => ({
  padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer',
  border: `1px solid ${color}`, background: outline ? '#fff' : color, color: outline ? color : '#fff',
})
const btnCab = {
  background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', borderRadius: 5, minWidth: 20, height: 18,
  cursor: 'pointer', fontSize: 10.5, padding: '0 4px', fontWeight: 700,
}

// =====================================================
//  HOOK: datos y acciones de las notas internas
//  (lo usan la ventana flotante y la pestaña "Mis notas" de Planta)
// =====================================================
export function useNotasPlanta(esGerencia) {
  const [notas, setNotas] = useState([])
  const [empleados, setEmpleados] = useState([])
  const [email, setEmail] = useState('')
  const [quienId, setQuienId] = useState(() => {
    try { return localStorage.getItem('planta_quien') || '' } catch { return '' }
  })
  const [form, setForm] = useState(null) // { id?, texto, color, privada, recordar_en }
  const [verListas, setVerListas] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [confirmando, setConfirmando] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase.from('planta_notas_internas').select('*').order('creado_en', { ascending: false }).limit(300)
    if (err) setError('No se pudieron cargar las notas: ' + err.message)
    else { setNotas(data || []); setError('') }
  }, [])

  // Avisos entre las dos vistas (flotante y pestaña): "quién eres" y cambios en las notas
  useEffect(() => {
    const q = (e) => setQuienId(e.detail || '')
    const c = () => cargar()
    window.addEventListener('planta-quien', q)
    window.addEventListener('planta-notas-cambio', c)
    return () => {
      window.removeEventListener('planta-quien', q)
      window.removeEventListener('planta-notas-cambio', c)
    }
  }, [cargar])

  useEffect(() => {
    cargar()
    const t = setInterval(cargar, 120000) // refresca el contador cada 2 min
    supabase.from('empleados').select('id,nombre,apellidos,estado').order('nombre').then(({ data }) => {
      setEmpleados((data || []).filter((e) => !e.estado || e.estado === 'activo'))
    })
    supabase.auth.getUser().then(({ data }) => setEmail(data?.user?.email || ''))
    return () => clearInterval(t)
  }, [cargar])

  const elegirQuien = (v) => {
    setQuienId(v)
    try { localStorage.setItem('planta_quien', v) } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new CustomEvent('planta-quien', { detail: v }))
  }
  const avisarCambio = () => window.dispatchEvent(new CustomEvent('planta-notas-cambio'))

  const emp = empleados.find((e) => String(e.id) === String(quienId))
  const nombreQuien = emp ? `${emp.nombre || ''} ${emp.apellidos || ''}`.trim() : ''
  const actor = nombreQuien || (esGerencia ? email || 'Gerencia' : '')
  const hoy = hoyBogota()

  // Gerencia ve todas (incluso las privadas). El resto: las de todos y las suyas.
  const visibles = useMemo(
    () => notas.filter((n) => esGerencia || !n.privada || (quienId && String(n.empleado_id) === String(quienId))),
    [notas, esGerencia, quienId]
  )
  const porAvisar = visibles.filter((n) => !n.listo && n.recordar_en && n.recordar_en <= hoy).length
  const lista = useMemo(
    () => visibles
      .filter((n) => (verListas ? n.listo : !n.listo))
      .sort((a, b) => (b.fijada - a.fijada) || (new Date(b.creado_en) - new Date(a.creado_en))),
    [visibles, verListas]
  )

  const guardar = async () => {
    if (!form.texto.trim()) return setError('Escribe la nota.')
    if (!actor) return setError('Elige tu nombre en la lista.')
    if (form.privada && !quienId) return setError('Para una nota privada elige tu nombre.')
    setGuardando(true)
    const datos = {
      texto: form.texto.trim(), color: form.color, privada: form.privada,
      recordar_en: form.recordar_en || null, actualizado_en: new Date().toISOString(),
    }
    const { error: err } = form.id
      ? await supabase.from('planta_notas_internas').update(datos).eq('id', form.id)
      : await supabase.from('planta_notas_internas').insert({ ...datos, empleado_id: quienId || null, empleado_nombre: actor })
    setGuardando(false)
    if (err) return setError('No se pudo guardar: ' + err.message)
    setForm(null); setError(''); cargar(); avisarCambio()
  }
  const cambiar = async (n, cambios) => {
    const { error: err } = await supabase.from('planta_notas_internas').update({ ...cambios, actualizado_en: new Date().toISOString() }).eq('id', n.id)
    if (err) return setError('No se pudo actualizar: ' + err.message)
    setError(''); cargar(); avisarCambio()
  }
  const eliminar = async (n) => {
    const { error: err } = await supabase.from('planta_notas_internas').delete().eq('id', n.id)
    if (err) return setError('No se pudo eliminar: ' + err.message)
    setConfirmando(null); setError(''); cargar(); avisarCambio()
  }

  return {
    esGerencia, empleados, quienId, elegirQuien, actor, hoy, lista, porAvisar, cargar,
    form, setForm, verListas, setVerListas, guardando, confirmando, setConfirmando,
    error, setError, guardar, cambiar, eliminar,
  }
}

// =====================================================
//  CONTENIDO de las notas (sin marco): formulario + lista
//  rejilla = true → tarjetas en varias columnas (para la pestaña de Planta)
// =====================================================
export function ContenidoNotas({ n, mostrarQuien = true, rejilla = false, altoLista = null }) {
  const {
    esGerencia, empleados, quienId, elegirQuien, hoy, lista, form, setForm, verListas, setVerListas,
    guardando, confirmando, setConfirmando, error, setError, guardar, cambiar, eliminar,
  } = n

  return (
    <div>
      {error && (
        <div onClick={() => setError('')} style={{ background: '#FEE2E2', color: '#991B1B', borderRadius: 6, padding: '4px 6px', fontSize: 10.5, marginBottom: 5, cursor: 'pointer' }}>{error}</div>
      )}

      {mostrarQuien && (
        <select value={quienId} onChange={(e) => elegirQuien(e.target.value)} style={{ ...campo, marginBottom: 5 }}>
          <option value="">{esGerencia ? 'Gerencia (sin elegir)' : '👤 Elige tu nombre…'}</option>
          {empleados.map((e) => <option key={e.id} value={e.id}>{`${e.nombre || ''} ${e.apellidos || ''}`.trim()}</option>)}
        </select>
      )}

      {!form ? (
        <button onClick={() => setForm({ texto: '', color: 'amarillo', privada: false, recordar_en: '' })} style={{ ...mini(), width: '100%', padding: '5px 0', marginBottom: 5 }}>＋ Nueva nota</button>
      ) : (
        <div style={{ background: '#fff', borderRadius: 8, padding: 6, marginBottom: 5 }}>
          <textarea value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} rows={2} placeholder="¿Qué quieres recordar?" style={{ ...campo, resize: 'vertical', marginBottom: 4 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
            {Object.entries(COLORES).map(([k, c]) => (
              <button key={k} onClick={() => setForm({ ...form, color: k })} aria-label={k}
                style={{ width: 18, height: 18, borderRadius: '50%', background: c, cursor: 'pointer', padding: 0, border: form.color === k ? `2px solid ${ROJO}` : '1px solid #cfc7bb' }} />
            ))}
            <button onClick={() => setForm({ ...form, privada: !form.privada })} style={{ ...mini('#555', !form.privada), marginLeft: 'auto' }}>{form.privada ? '🔒 Solo yo' : '👥 Todos'}</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 5 }}>
            <span style={{ fontSize: 11 }}>🔔</span>
            <input type="date" value={form.recordar_en || ''} onChange={(e) => setForm({ ...form, recordar_en: e.target.value })} style={campo} />
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={guardar} disabled={guardando} style={{ ...mini(), flex: 1 }}>{guardando ? '…' : form.id ? 'Guardar cambios' : 'Guardar'}</button>
            <button onClick={() => { setForm(null); setError('') }} style={mini('#777', true)}>Cancelar</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 4, marginBottom: 5 }}>
        {[[false, 'Activas'], [true, '✅ Archivadas']].map(([v, t]) => (
          <button key={t} onClick={() => setVerListas(v)}
            style={{ flex: 1, padding: '2px 0', borderRadius: 6, fontSize: 10.5, fontWeight: 600, cursor: 'pointer', border: `1px solid ${verListas === v ? ROJO : '#cfc7bb'}`, background: verListas === v ? ROJO : '#fff', color: verListas === v ? '#fff' : '#555' }}>{t}</button>
        ))}
      </div>

      <div style={{
        ...(altoLista ? { maxHeight: altoLista, overflowY: 'auto' } : {}),
        ...(rejilla
          ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }
          : { display: 'flex', flexDirection: 'column', gap: 5 }),
      }}>
        {lista.length === 0 && (
          <div style={{ textAlign: 'center', color: '#888', fontSize: 11, padding: '10px 4px', gridColumn: '1 / -1' }}>
            {verListas ? 'No hay notas archivadas.' : 'Aquí van las cosas que no quieres olvidar.'}
          </div>
        )}
        {lista.map((nota) => {
          const vencida = !nota.listo && nota.recordar_en && nota.recordar_en < hoy
          const esHoy = !nota.listo && nota.recordar_en === hoy
          return (
            <div key={nota.id} style={{ background: COLORES[nota.color] || COLORES.amarillo, borderRadius: 7, padding: '5px 7px' }}>
              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginBottom: 2 }}>
                {nota.fijada && <span style={{ fontSize: 10 }}>📌</span>}
                {nota.privada && <span style={{ fontSize: 9.5, background: 'rgba(0,0,0,0.08)', borderRadius: 8, padding: '0 5px' }}>🔒{esGerencia && nota.empleado_nombre ? ` ${nota.empleado_nombre}` : ' mía'}</span>}
                {nota.recordar_en && (
                  <span style={{ fontSize: 9.5, fontWeight: 700, borderRadius: 8, padding: '0 5px', background: vencida ? '#FEE2E2' : esHoy ? '#FDE68A' : 'rgba(0,0,0,0.08)', color: vencida ? '#991B1B' : '#444' }}>
                    🔔 {vencida ? 'Vencida ' : esHoy ? 'Hoy ' : ''}{fmtDia(nota.recordar_en)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: '#222', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{nota.texto}</div>
              <div style={{ fontSize: 9.5, color: 'rgba(0,0,0,0.5)', margin: '2px 0 3px' }}>{nota.empleado_nombre || '—'} · {fmtFecha(nota.creado_en)}</div>
              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                {!nota.listo
                  ? <button onClick={() => cambiar(nota, { listo: true })} title="Listo" style={mini('#166534')}>✅</button>
                  : <button onClick={() => cambiar(nota, { listo: false })} title="Reactivar" style={mini('#555', true)}>↩️</button>}
                <button onClick={() => cambiar(nota, { fijada: !nota.fijada })} title={nota.fijada ? 'Soltar' : 'Fijar'} style={mini('#555', true)}>📌</button>
                <button onClick={() => setForm({ id: nota.id, texto: nota.texto, color: nota.color, privada: nota.privada, recordar_en: nota.recordar_en || '' })} title="Editar" style={mini('#555', true)}>✏️</button>
                {confirmando === nota.id ? (
                  <>
                    <button onClick={() => eliminar(nota)} style={mini('#991B1B')}>Eliminar</button>
                    <button onClick={() => setConfirmando(null)} style={mini('#555', true)}>No</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmando(nota.id)} title="Eliminar" style={mini('#991B1B', true)}>🗑️</button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// =====================================================
//  VENTANA FLOTANTE (botón 📝 + panel arrastrable)
//  lado: 'izquierda' | 'derecha' (mismo lado que la calculadora; este botón queda justo encima)
// =====================================================
export default function NotasFlotantes({ esGerencia = false, lado = 'izquierda' }) {
  const n = useNotasPlanta(esGerencia)
  const [abierta, setAbierta] = useState(false)
  const [minimizada, setMinimizada] = useState(false)
  const [grande, setGrande] = useState(false)
  const [pos, setPos] = useState(null)
  const panelRef = useRef(null)
  const drag = useRef(null)

  // Solo una ventana flotante abierta a la vez (calculadora o notas)
  useEffect(() => {
    const h = (e) => { if (e.detail !== 'notas') setAbierta(false) }
    window.addEventListener('flotante-abierto', h)
    return () => window.removeEventListener('flotante-abierto', h)
  }, [])
  const alternar = () => {
    const nueva = !abierta
    setAbierta(nueva); setMinimizada(false)
    if (nueva) {
      window.dispatchEvent(new CustomEvent('flotante-abierto', { detail: 'notas' }))
      n.cargar()
    }
  }

  // Al agrandar o achicar, si la ventana fue movida, se mantiene dentro de la pantalla
  useEffect(() => {
    if (!pos || !panelRef.current) return
    const w = panelRef.current.offsetWidth
    const h = panelRef.current.offsetHeight
    setPos((p) => p && ({
      left: Math.min(p.left, Math.max(0, window.innerWidth - w)),
      top: Math.min(p.top, Math.max(0, window.innerHeight - h)),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grande, minimizada])

  // ---------- Arrastrar ----------
  const onDown = (e) => {
    if (e.target.closest('button')) return
    const r = panelRef.current.getBoundingClientRect()
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e) => {
    if (!drag.current) return
    const w = panelRef.current.offsetWidth
    const h = panelRef.current.offsetHeight
    const x = Math.min(Math.max(0, e.clientX - drag.current.dx), Math.max(0, window.innerWidth - w))
    const y = Math.min(Math.max(0, e.clientY - drag.current.dy), Math.max(0, window.innerHeight - h))
    setPos({ left: x, top: y })
  }
  const onUp = () => { drag.current = null }

  const k = Math.min(grande ? AUMENTO : 1, (window.innerWidth - 12) / ANCHO_PANEL)
  const altoLista = Math.max(120, Math.min(300, Math.floor((window.innerHeight * 0.4) / k)))
  const ladoCss = lado === 'derecha' ? 'right' : 'left'
  const posStyle = pos ? { left: pos.left, top: pos.top } : { [ladoCss]: 16, bottom: 100 }

  return (
    <>
      <button
        onClick={alternar}
        aria-label={abierta ? 'Cerrar notas' : 'Abrir mis notas'}
        title="Mis notas"
        style={{
          position: 'fixed', [ladoCss]: SANGRIA, bottom: 16 + BOTON_CALCULADORA + 6, width: BOTON_FLOTANTE, height: BOTON_FLOTANTE,
          borderRadius: '50%', border: 'none', background: '#B45309', color: '#fff', fontSize: 13, cursor: 'pointer', padding: 0,
          boxShadow: '0 2px 6px rgba(0,0,0,0.3)', zIndex: 9998, opacity: 0.92,
        }}
      >
        {abierta ? '✕' : '📝'}
        {!abierta && n.porAvisar > 0 && (
          <span style={{
            position: 'absolute', top: -4, right: -4, minWidth: 15, height: 15, borderRadius: 8, background: ROJO, color: '#fff',
            fontSize: 9.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px',
          }}>{n.porAvisar}</span>
        )}
      </button>

      {abierta && (
        <div
          ref={panelRef}
          style={{
            position: 'fixed', ...posStyle, width: ANCHO_PANEL * k, background: FONDO, borderRadius: 10,
            boxShadow: '0 6px 20px rgba(0,0,0,0.35)', zIndex: 9999, overflow: 'hidden', fontFamily: 'inherit', border: '1px solid #d9d2c8',
          }}
        >
          <div style={{ zoom: k }}>
            <div
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              style={{
                background: '#B45309', color: '#fff', padding: '4px 8px', display: 'flex', alignItems: 'center',
                justifyContent: 'space-between', cursor: 'grab', touchAction: 'none', userSelect: 'none',
              }}
            >
              <strong style={{ fontSize: 11 }}>📝 Mis notas{n.porAvisar > 0 ? ` · 🔔 ${n.porAvisar}` : ''}</strong>
              <span style={{ display: 'flex', gap: 4 }}>
                <button onClick={() => setGrande(!grande)} aria-label={grande ? 'Achicar' : 'Agrandar'} title={grande ? 'Achicar' : 'Agrandar'} style={btnCab}>{grande ? 'A−' : 'A+'}</button>
                <button onClick={() => setMinimizada(!minimizada)} aria-label="Minimizar" style={btnCab}>{minimizada ? '▢' : '–'}</button>
                <button onClick={() => setAbierta(false)} aria-label="Cerrar" style={btnCab}>✕</button>
              </span>
            </div>

            {!minimizada && (
              <div style={{ padding: 6 }}>
                <ContenidoNotas n={n} altoLista={altoLista} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}