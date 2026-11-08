import { useState, useEffect, useRef } from 'react'
import { supabase } from './supabase'

// supabase-js no lanza excepción cuando algo falla: devuelve { error }.
const ok = (res) => { if (res.error) throw new Error(res.error.message); return res.data }
const fmt = (n) => (parseFloat(n) || 0).toLocaleString('es-CO', { maximumFractionDigits: 3 })
const fechaHora = (iso) => iso
  ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—'

const MOTIVOS = [
  'Conteo físico',
  'Error de registro',
  'Merma / pérdida',
  'Producto dañado o vencido',
  'Corrección por desfase del sistema',
  'Otro'
]

const grupoDe = (p) =>
  p.tipo_inventario === 'producto_terminado' ? 'PRODUCTO TERMINADO'
    : p.categoria_mp === 'insumos' ? 'INSUMOS'
    : p.categoria_mp === 'empaques' ? 'EMPAQUES'
    : 'MATERIA PRIMA'

// Módulo CONTROL DE INVENTARIOS (exclusivo de Gerencia). Hoy incluye el reajuste de inventario;
// después se le pueden sumar conteo físico u otras herramientas de control.
// Uso:  <ControlInventarios esGerencia={rol === 'admin'} onVolver={() => ...} />
// Si no se manda esGerencia, el componente consulta empleados.rol por su cuenta.
export default function ControlInventarios({ esGerencia, onVolver }) {
  const [autorizado, setAutorizado] = useState(typeof esGerencia === 'boolean' ? esGerencia : null)
  const [vista, setVista] = useState('nuevo')
  const [productos, setProductos] = useState([])
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [productoId, setProductoId] = useState('')
  const [lotes, setLotes] = useState([])
  const [verAgotados, setVerAgotados] = useState(false)
  const [loteId, setLoteId] = useState('')
  const [fisica, setFisica] = useState('')
  const [motivo, setMotivo] = useState('')
  const [obs, setObs] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [historial, setHistorial] = useState([])
  const [cargandoHist, setCargandoHist] = useState(false)
  const [errorHist, setErrorHist] = useState(false)
  const [filtroHist, setFiltroHist] = useState('')
  const guardandoRef = useRef(false)

  // ── Permiso: solo Gerencia (rol admin) ──
  useEffect(() => {
    if (typeof esGerencia === 'boolean') { setAutorizado(esGerencia); return }
    const comprobar = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        const { data } = await supabase.from('empleados').select('rol').eq('email', user?.email || '').maybeSingle()
        setAutorizado(data?.rol === 'admin')
      } catch { setAutorizado(false) }
    }
    comprobar()
  }, [esGerencia])

  const cargarProductos = async () => {
    const { data } = await supabase.from('productos')
      .select('id, codigo, nombre, unidad, stock_actual, tipo_inventario, categoria_mp, activo')
      .order('nombre')
    setProductos(data || [])
  }

  const cargarLotes = async (id) => {
    if (!id) { setLotes([]); return }
    const { data } = await supabase.from('lotes').select('*').eq('producto_id', id).order('fecha_ingreso', { ascending: true })
    setLotes(data || [])
  }

  const cargarHistorial = async () => {
    setCargandoHist(true)
    const { data, error } = await supabase.from('reajustes_inventario').select('*').order('creado_en', { ascending: false }).limit(500)
    setErrorHist(!!error)
    setHistorial(data || [])
    setCargandoHist(false)
  }

  useEffect(() => { if (autorizado) cargarProductos() }, [autorizado])
  useEffect(() => { setLoteId(''); setFisica(''); cargarLotes(productoId) }, [productoId])
  useEffect(() => { if (autorizado && vista === 'historial') cargarHistorial() }, [autorizado, vista])

  // ── Datos derivados ──
  const producto = productos.find(p => p.id === productoId) || null
  const lote = lotes.find(l => l.id === loteId) || null
  const registrada = lote ? (parseFloat(lote.cantidad_actual) || 0) : 0
  const fisicaN = fisica === '' ? null : parseFloat(fisica)
  const dif = (lote && fisicaN !== null && !isNaN(fisicaN)) ? parseFloat((fisicaN - registrada).toFixed(4)) : null
  const sumaLotes = lotes.reduce((s, l) => s + (parseFloat(l.cantidad_actual) || 0), 0)
  const stockProducto = parseFloat(producto?.stock_actual) || 0
  const hayDescuadre = !!producto && Math.abs(sumaLotes - stockProducto) > 0.001

  const q = busqueda.trim().toLowerCase()
  const filtrados = productos
    .filter(p => p.activo !== false)
    .filter(p => !q || (p.nombre || '').toLowerCase().includes(q) || (p.codigo || '').toLowerCase().includes(q))
  const etiqueta = (p) => (p.codigo ? `${p.codigo} — ` : '') + p.nombre
  const elegirProducto = (id) => { setProductoId(id); setAbierto(false); setBusqueda('') }
  const grupos = filtrados.reduce((acc, p) => { const g = grupoDe(p); (acc[g] = acc[g] || []).push(p); return acc }, {})
  const lotesVisibles = lotes.filter(l => verAgotados || (parseFloat(l.cantidad_actual) || 0) > 0 || l.id === loteId)

  const guardar = async () => {
    if (guardandoRef.current) return
    if (!lote) { alert('Selecciona el lote que vas a ajustar'); return }
    if (fisicaN === null || isNaN(fisicaN) || fisicaN < 0) { alert('Ingresa la cantidad física real (0 o más)'); return }
    if (dif === 0) { alert('La cantidad física es igual a la registrada: no hay nada que reajustar'); return }
    if (!motivo) { alert('Selecciona el motivo del reajuste'); return }
    if (motivo === 'Otro' && !obs.trim()) { alert('Si el motivo es "Otro", explícalo en las observaciones'); return }

    const resumen =
      `${producto.nombre}\nLote: ${lote.codigo_lote}\n` +
      `Registrado: ${fmt(registrada)} ${producto.unidad || ''}\nFísico: ${fmt(fisicaN)} ${producto.unidad || ''}\n` +
      `Diferencia: ${dif > 0 ? '+' : ''}${fmt(dif)} ${producto.unidad || ''}\nMovimiento: ${dif > 0 ? 'Ajuste positivo' : 'Ajuste negativo'}\nMotivo: ${motivo}\n\n` +
      'Este reajuste queda en el historial y NO se puede deshacer ni borrar. ¿Confirmar?'
    if (!window.confirm(resumen)) return

    guardandoRef.current = true
    setGuardando(true)
    try {
      const r = ok(await supabase.rpc('reajustar_inventario', {
        p_lote: lote.id,
        p_cantidad_fisica: fisicaN,
        p_motivo: motivo,
        p_observaciones: obs.trim() || null
      }))
      alert(`Reajuste ${r.folio} registrado (${r.tipo === 'AJUSTE_POSITIVO' ? 'ajuste positivo' : 'ajuste negativo'}).\n${fmt(r.anterior)} → ${fmt(r.nueva)} (${r.diferencia > 0 ? '+' : ''}${fmt(r.diferencia)})`)
      setFisica(''); setMotivo(''); setObs(''); setLoteId('')
      await Promise.all([cargarLotes(productoId), cargarProductos()])
    } catch (e) {
      alert(e.message.includes('SIN_PERMISO') ? 'Solo Gerencia puede reajustar el inventario.' : 'No se pudo reajustar: ' + e.message)
    } finally {
      guardandoRef.current = false
      setGuardando(false)
    }
  }

  const inp = { width: '100%', padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }
  const th = { padding: '9px 14px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500 }
  const tab = (id, label) => (
    <button key={id} onClick={() => setVista(id)} style={{ padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', borderRadius: 7, border: '1px solid #DDD8CF', background: vista === id ? '#B22222' : '#fff', color: vista === id ? '#fff' : '#1A1A1A' }}>{label}</button>
  )

  if (autorizado === null) return <div style={{ padding: 40, textAlign: 'center', color: '#9A8E85' }}>Cargando...</div>

  if (!autorizado) {
    return (
      <div style={{ textAlign: 'center', padding: 40, background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9 }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>🔒</div>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Control de Inventarios</div>
        <div style={{ fontSize: 13, color: '#9A8E85' }}>Esta herramienta es exclusiva del perfil de Gerencia.</div>
      </div>
    )
  }

  const hist = historial.filter(h => {
    const t = filtroHist.trim().toLowerCase()
    return !t || [h.folio, h.producto_nombre, h.producto_codigo, h.codigo_lote, h.motivo, h.usuario_email].some(v => (v || '').toLowerCase().includes(t))
  })

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        {onVolver && <button onClick={onVolver} style={{ background: '#F4F1ED', border: '1px solid #DDD8CF', borderRadius: 7, padding: '6px 12px', fontSize: 12, cursor: 'pointer' }}>← Volver</button>}
        <div style={{ fontSize: 20, fontWeight: 700 }}>🗂️ Control de Inventarios</div>
      </div>
      <div style={{ fontSize: 12, color: '#9A8E85', marginBottom: 16 }}>Reajuste de inventario: corrige diferencias entre el conteo físico y el sistema. Cada reajuste genera un movimiento de ajuste positivo o negativo, queda justificado y se registra de forma permanente.</div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {tab('nuevo', '➕ Reajuste de inventario')}
        {tab('historial', '📜 Historial de movimientos')}
      </div>

      {vista === 'nuevo' && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 22, maxWidth: 760 }}>
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 14 }}>
            <div style={{ marginBottom: 12, position: 'relative' }}>
              <label style={lbl}>PRODUCTO / MATERIA PRIMA * <span style={{ fontSize: 9 }}>(escribe para buscar)</span></label>
              <input
                value={abierto ? busqueda : (producto ? etiqueta(producto) : '')}
                onFocus={() => { setBusqueda(''); setAbierto(true) }}
                onClick={() => { if (!abierto) { setBusqueda(''); setAbierto(true) } }}
                onChange={e => { setBusqueda(e.target.value); setAbierto(true) }}
                onBlur={() => setAbierto(false)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setAbierto(false)
                  if (e.key === 'Enter' && filtrados.length > 0) { e.preventDefault(); elegirProducto(filtrados[0].id) }
                }}
                placeholder="Escribe el nombre o el código..."
                style={inp}
              />
              {abierto && (
                <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 2, background: '#fff', border: '1px solid #DDD8CF', borderRadius: 7, maxHeight: 260, overflowY: 'auto', zIndex: 20, boxShadow: '0 6px 18px rgba(0,0,0,0.12)' }}>
                  {filtrados.length === 0 && <div style={{ padding: '10px 12px', fontSize: 12, color: '#9A8E85' }}>Sin resultados</div>}
                  {Object.entries(grupos).map(([g, items]) => (
                    <div key={g}>
                      <div style={{ padding: '6px 12px', fontSize: 9.5, letterSpacing: '0.08em', color: '#9A8E85', background: '#F4F1ED', fontWeight: 600 }}>{g}</div>
                      {items.map(p => (
                        <div key={p.id} onMouseDown={e => { e.preventDefault(); elegirProducto(p.id) }}
                          style={{ padding: '8px 12px', fontSize: 13, cursor: 'pointer', background: p.id === productoId ? '#FEF3DC' : '#fff' }}>
                          {etiqueta(p)}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {producto && (
              <>
                {hayDescuadre && (
                  <div style={{ background: '#FFF8EC', border: '1px solid #F0DFB8', borderRadius: 7, padding: '8px 12px', fontSize: 12, color: '#5A4F47', marginBottom: 12 }}>
                    ⚠️ El stock del producto ({fmt(stockProducto)} {producto.unidad}) no coincide con la suma de sus lotes ({fmt(sumaLotes)} {producto.unidad}). Ajusta el lote que esté mal y el stock se corrige con él.
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ ...lbl, marginBottom: 0 }}>LOTE A AJUSTAR *</label>
                  <label style={{ fontSize: 11, color: '#9A8E85', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <input type="checkbox" checked={verAgotados} onChange={e => setVerAgotados(e.target.checked)} /> incluir lotes agotados
                  </label>
                </div>
                <select value={loteId} onChange={e => { setLoteId(e.target.value); setFisica('') }} style={inp}>
                  <option value="">{lotesVisibles.length ? 'Selecciona el lote...' : 'Este producto no tiene lotes con saldo'}</option>
                  {lotesVisibles.map(l => <option key={l.id} value={l.id}>{l.codigo_lote} — Registrado: {fmt(l.cantidad_actual)} {producto.unidad}</option>)}
                </select>
              </>
            )}
          </div>

          {lote && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div><label style={lbl}>CANTIDAD REGISTRADA</label>
                  <div style={{ ...inp, background: '#fff', fontWeight: 700 }}>{fmt(registrada)} {producto.unidad}</div>
                </div>
                <div><label style={lbl}>CANTIDAD FÍSICA REAL *</label>
                  <input type="number" min="0" step="any" value={fisica} onChange={e => setFisica(e.target.value)} placeholder="0" style={inp} />
                </div>
                <div><label style={lbl}>DIFERENCIA</label>
                  <div style={{ ...inp, background: '#fff', fontWeight: 700, color: dif === null ? '#9A8E85' : dif === 0 ? '#9A8E85' : dif > 0 ? '#1A9156' : '#B22222' }}>
                    {dif === null ? '—' : `${dif > 0 ? '+' : ''}${fmt(dif)} ${producto.unidad}`}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, marginBottom: 16 }}>
                <div><label style={lbl}>MOTIVO *</label>
                  <select value={motivo} onChange={e => setMotivo(e.target.value)} style={inp}>
                    <option value="">Selecciona...</option>
                    {MOTIVOS.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div><label style={lbl}>OBSERVACIONES {motivo === 'Otro' ? '*' : <span style={{ fontSize: 9 }}>(opcional)</span>}</label>
                  <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Detalle del ajuste" style={inp} />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button onClick={guardar} disabled={guardando || dif === null || dif === 0 || !motivo} style={{ padding: '9px 18px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600, opacity: (guardando || dif === null || dif === 0 || !motivo) ? 0.5 : 1 }}>
                  {guardando ? 'Guardando...' : '✔ Confirmar reajuste'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {vista === 'historial' && (
        <div>
          <div style={{ marginBottom: 12, maxWidth: 360 }}>
            <input value={filtroHist} onChange={e => setFiltroHist(e.target.value)} placeholder="Buscar por folio, producto, lote, motivo o usuario" style={inp} />
          </div>
          {errorHist ? (
            <div style={{ background: '#FCEAEA', borderRadius: 8, padding: 12, fontSize: 12, color: '#B22222' }}>⚠️ No se pudo leer el historial. Ejecuta primero el script <b>reajuste_inventario.sql</b> en Supabase.</div>
          ) : cargandoHist ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
          ) : hist.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📜</div>
              <div style={{ fontWeight: 600 }}>{historial.length === 0 ? 'Aún no hay reajustes registrados' : 'Sin resultados'}</div>
            </div>
          ) : (
            <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1080, whiteSpace: 'nowrap' }}>
                <thead><tr style={{ background: '#F4F1ED' }}>
                  {['Folio', 'Fecha y hora', 'Tipo', 'Producto', 'Lote', 'Anterior', 'Nueva', 'Diferencia', 'Motivo', 'Usuario', 'Observaciones'].map(h => <th key={h} style={th}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {hist.map(h => {
                    const d = parseFloat(h.diferencia) || 0
                    return (
                      <tr key={h.id} style={{ borderBottom: '1px solid #DDD8CF' }}>
                        <td style={{ padding: '10px 14px', fontSize: 12, fontFamily: 'monospace', fontWeight: 600, color: '#B22222' }}>{h.folio}</td>
                        <td style={{ padding: '10px 14px', fontSize: 11, color: '#9A8E85' }}>{fechaHora(h.creado_en)}</td>
                        <td style={{ padding: '10px 14px', fontSize: 11 }}>
                          <span style={{ background: d > 0 ? '#E8F7EF' : '#FCEAEA', color: d > 0 ? '#1A9156' : '#B22222', padding: '2px 8px', borderRadius: 20, fontWeight: 600 }}>{d > 0 ? 'Ajuste positivo' : 'Ajuste negativo'}</span>
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 13, fontWeight: 600 }}>{h.producto_nombre}</td>
                        <td style={{ padding: '10px 14px', fontSize: 11, fontFamily: 'monospace', color: '#1A5FA8', fontWeight: 600 }}>{h.codigo_lote}</td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>{fmt(h.cantidad_anterior)} {h.unidad}</td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>{fmt(h.cantidad_nueva)} {h.unidad}</td>
                        <td style={{ padding: '10px 14px', fontSize: 12, fontWeight: 700, color: d > 0 ? '#1A9156' : '#B22222' }}>{d > 0 ? '+' : ''}{fmt(d)} {h.unidad}</td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>{h.motivo}</td>
                        <td style={{ padding: '10px 14px', fontSize: 11, color: '#5A4F47' }}>{h.usuario_email}</td>
                        <td style={{ padding: '10px 14px', fontSize: 11, color: '#9A8E85' }}>{h.observaciones || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 11, color: '#9A8E85', marginTop: 8 }}>Registros permanentes: no se pueden editar ni eliminar. Se muestran los últimos 500.</div>
        </div>
      )}
    </div>
  )
}