import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import ModalEliminar from './ModalEliminar'
import CRMPlantillaPrecios from './CRMPlantillaPrecios'
import CrearAccesoUsuario from './CrearAccesoUsuario'

const CLAVE_EDICION = '1234'

export default function Vendedores() {
  const [vendedores, setVendedores] = useState([])
  const [loading, setLoading] = useState(true)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [editando, setEditando] = useState(null)
  const [vendedorAEliminar, setVendedorAEliminar] = useState(null)
  const [vendedorPrecios, setVendedorPrecios] = useState(null) // vendedor al que se le asignan listas de precio
  const [nPrecios, setNPrecios] = useState({})                 // vendedor_id -> cuántas reglas de precio por producto tiene

  // Pedir clave antes de editar (mismo patrón que en Ventas)
  const [pidiendoClave, setPidiendoClave] = useState(null) // vendedor que se quiere editar, pendiente de clave
  const [claveInput, setClaveInput] = useState('')
  const [claveError, setClaveError] = useState('')

  const [nuevo, setNuevo] = useState({
    nombre: '', telefono: '',
    comision_tipo: 'porcentaje',
    comision_porcentaje: '',
    comision_valor_fijo: '',
    tipo: 'vinculado',
    usuario_email: '',
    meta_mensual: ''
  })

  useEffect(() => { cargar() }, [])

  const cargar = async () => {
    setLoading(true)
    const [{ data }, { data: precios }] = await Promise.all([
      supabase.from('vendedores').select('*').order('nombre'),
      supabase.from('crm_precios_producto').select('vendedor_id').limit(20000),
    ])
    setVendedores(data || [])
    const m = {}
    ;(precios || []).forEach(r => { m[String(r.vendedor_id)] = (m[String(r.vendedor_id)] || 0) + 1 })
    setNPrecios(m)
    setLoading(false)
  }

  const abrirEditar = (v) => {
    setEditando(v)
    setNuevo({
      nombre: v.nombre,
      telefono: v.telefono || '',
      comision_tipo: v.comision_tipo || 'porcentaje',
      comision_porcentaje: v.comision_porcentaje || '',
      comision_valor_fijo: v.comision_valor_fijo || '',
      tipo: v.tipo || 'vinculado',
      usuario_email: v.usuario_email || '',
      meta_mensual: v.meta_mensual || ''
    })
    setMostrarForm(true)
  }

  const cerrarForm = () => {
    setMostrarForm(false)
    setEditando(null)
    setNuevo({ nombre: '', telefono: '', comision_tipo: 'porcentaje', comision_porcentaje: '', comision_valor_fijo: '', tipo: 'vinculado', usuario_email: '', meta_mensual: '' })
  }

  // ── Pedir clave para editar ──
  const solicitarEdicion = (v) => {
    setPidiendoClave(v)
    setClaveInput('')
    setClaveError('')
  }

  const confirmarClaveYEditar = () => {
    if (claveInput !== CLAVE_EDICION) {
      setClaveError('Contraseña incorrecta')
      return
    }
    const v = pidiendoClave
    setPidiendoClave(null)
    abrirEditar(v)
  }

  const guardar = async () => {
    if (!nuevo.nombre) { alert('El nombre es obligatorio'); return }

    const datos = {
      nombre: nuevo.nombre,
      telefono: nuevo.telefono,
      comision_tipo: nuevo.comision_tipo,
      comision_porcentaje: parseFloat(nuevo.comision_porcentaje) || 0,
      comision_valor_fijo: parseFloat(nuevo.comision_valor_fijo) || 0,
      tipo: nuevo.tipo,
      usuario_email: nuevo.usuario_email.trim().toLowerCase() || null,
      meta_mensual: parseFloat(nuevo.meta_mensual) || 0,
    }

    // Mensaje claro si el correo ya lo tiene otro vendedor
    const msgError = (error) =>
      error.message.includes('vendedores_usuario_email_uq')
        ? 'Ese correo de acceso ya está asignado a otro vendedor'
        : 'Error: ' + error.message

    if (editando) {
      const { error } = await supabase.from('vendedores').update(datos).eq('id', editando.id)
      if (error) { alert(msgError(error)); return }
    } else {
      const { error } = await supabase.from('vendedores').insert([datos])
      if (error) { alert(msgError(error)); return }
    }

    cerrarForm()
    cargar()
  }

  // ── Eliminar (con modal de contraseña + auditoría, igual que en Ventas) ──
  const eliminar = async () => {
    const v = vendedorAEliminar
    const { error } = await supabase.from('vendedores').delete().eq('id', v.id)
    if (error) { alert('Error: ' + error.message); return }
    setVendedorAEliminar(null)
    cargar()
  }

  const toggleActivo = async (v) => {
    await supabase.from('vendedores').update({ activo: !v.activo }).eq('id', v.id)
    cargar()
  }

  const inp = { width: '100%', padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  return (
    <div>
      {/* Modal: pedir clave para editar */}
      {pidiendoClave && (
        <div onClick={() => setPidiendoClave(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 26, width: 380, maxWidth: '95vw', boxShadow: '0 8px 28px rgba(0,0,0,0.15)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 42, height: 42, background: '#E8F0FB', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>✏️</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>Editar vendedor</div>
                <div style={{ fontSize: 12, color: '#9A8E85' }}>{pidiendoClave.nombre}</div>
              </div>
            </div>
            <label style={{ fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 5 }}>🔐 CONTRASEÑA DE AUTORIZACIÓN</label>
            <input
              type="password"
              value={claveInput}
              onChange={e => { setClaveInput(e.target.value); setClaveError('') }}
              onKeyDown={e => e.key === 'Enter' && confirmarClaveYEditar()}
              placeholder="Ingresa la contraseña"
              style={{ width: '100%', padding: '9px 12px', border: `1px solid ${claveError ? '#B22222' : '#DDD8CF'}`, borderRadius: 7, fontSize: 13, background: '#F4F1ED', outline: 'none', boxSizing: 'border-box' }}
            />
            {claveError && <div style={{ fontSize: 12, color: '#B22222', marginTop: 5 }}>⚠️ {claveError}</div>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
              <button onClick={() => setPidiendoClave(null)} style={{ padding: '8px 18px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
              <button onClick={confirmarClaveYEditar} style={{ padding: '8px 18px', background: '#1A5FA8', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>Continuar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal eliminar — mismo componente y auditoría que en Ventas */}
      {vendedorAEliminar && (
        <ModalEliminar
          item={vendedorAEliminar}
          tabla="vendedores"
          descripcion={`${vendedorAEliminar.nombre}${vendedorAEliminar.telefono ? ' — ' + vendedorAEliminar.telefono : ''}`}
          onConfirm={eliminar}
          onCancel={() => setVendedorAEliminar(null)}
        />
      )}

      {/* Modal: listas de precio autorizadas para el CRM */}
      {vendedorPrecios && (
        <div onClick={() => { setVendedorPrecios(null); cargar() }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1001, overflowY: 'auto', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} className="crm" style={{ background: '#fff', borderRadius: 12, padding: 16, width: 760, maxWidth: '100%', minHeight: 0 }}>
            <CRMPlantillaPrecios vendedores={vendedores.filter(x => x.activo !== false)} vendedorInicial={vendedorPrecios.id} />
            <button className="full" onClick={() => { setVendedorPrecios(null); cargar() }}>Cerrar</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>🧑‍💼 Vendedores</div>
          <div style={{ fontSize: 13, color: '#5A4F47', marginTop: 4 }}>
            {loading ? '...' : `${vendedores.length} vendedores registrados`}
          </div>
        </div>
        <button onClick={() => setMostrarForm(true)} style={{ background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
          ＋ Nuevo vendedor
        </button>
      </div>

      {mostrarForm && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>
            {editando ? `Editando: ${editando.nombre}` : 'Nuevo vendedor'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
            <div>
              <label style={lbl}>NOMBRE *</label>
              <input value={nuevo.nombre} onChange={e => setNuevo({...nuevo, nombre: e.target.value})} placeholder="Nombre completo" style={inp} />
            </div>
            <div>
              <label style={lbl}>TELÉFONO</label>
              <input value={nuevo.telefono} onChange={e => setNuevo({...nuevo, telefono: e.target.value})} placeholder="310 000 0000" style={inp} />
            </div>
            <div>
              <label style={lbl}>TIPO COMISIÓN</label>
              <select value={nuevo.comision_tipo} onChange={e => setNuevo({...nuevo, comision_tipo: e.target.value})} style={inp}>
                <option value="porcentaje">Porcentaje (%)</option>
                <option value="pesos">Valor fijo ($)</option>
              </select>
            </div>
            <div>
              <label style={lbl}>{nuevo.comision_tipo === 'porcentaje' ? 'COMISIÓN %' : 'COMISIÓN $'}</label>
              <input
                type="number"
                value={nuevo.comision_tipo === 'porcentaje' ? nuevo.comision_porcentaje : nuevo.comision_valor_fijo}
                onChange={e => nuevo.comision_tipo === 'porcentaje'
                  ? setNuevo({...nuevo, comision_porcentaje: e.target.value})
                  : setNuevo({...nuevo, comision_valor_fijo: e.target.value})
                }
                placeholder="0"
                style={inp}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr', gap: 12, marginBottom: 16 }}>
            <div>
              <label style={lbl}>TIPO DE VENDEDOR</label>
              <select value={nuevo.tipo} onChange={e => setNuevo({...nuevo, tipo: e.target.value})} style={inp}>
                <option value="vinculado">Vinculado (empleado con contrato)</option>
                <option value="freelance">Freelance (solo comisión)</option>
              </select>
            </div>
            <div>
              <label style={lbl}>🔑 CORREO DE ACCESO AL CRM (opcional)</label>
              <input type="email" value={nuevo.usuario_email} onChange={e => setNuevo({...nuevo, usuario_email: e.target.value})} placeholder="correo con el que entra al sistema" style={inp} />
            </div>
            <div>
              <label style={lbl}>META MENSUAL ($)</label>
              <input type="number" value={nuevo.meta_mensual} onChange={e => setNuevo({...nuevo, meta_mensual: e.target.value})} placeholder="0" style={inp} />
            </div>
          </div>
          <div style={{ fontSize: 11, color: '#9A8E85', marginBottom: 16, marginTop: -6 }}>
            Escribe su correo y, abajo, una contraseña para crear su acceso aquí mismo. Si es freelance, él mismo podrá ajustar su meta desde el CRM. Los precios que puede usar en cada producto se asignan con el botón 💲 Precios de la tabla.
          </div>
          {nuevo.usuario_email.trim() && <CrearAccesoUsuario email={nuevo.usuario_email} />}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={cerrarForm} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
            <button onClick={guardar} style={{ padding: '8px 16px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {editando ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
      ) : vendedores.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🧑‍💼</div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>No hay vendedores registrados</div>
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table style={{ width: '100%', minWidth: 1180, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F4F1ED' }}>
                  {['Nombre','Tipo','Teléfono','Tipo comisión','Comisión','Meta mensual','Precios CRM','Acceso CRM','Estado','Acciones'].map(h => (
                    <th key={h} style={{ padding: '9px 16px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vendedores.map(v => (
                  <tr key={v.id} style={{ borderBottom: '1px solid #DDD8CF' }}>
                    <td style={{ padding: '11px 16px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{v.nombre}</td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ background: v.tipo === 'freelance' ? '#FEF3DC' : '#F1ECE4', color: v.tipo === 'freelance' ? '#C07D00' : '#5A4F47', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500 }}>
                        {v.tipo === 'freelance' ? 'Freelance' : 'Vinculado'}
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', fontSize: 13, whiteSpace: 'nowrap' }}>{v.telefono || '—'}</td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <span style={{ background: v.comision_tipo === 'porcentaje' ? '#E8F0FB' : '#E8F7EF', color: v.comision_tipo === 'porcentaje' ? '#1A5FA8' : '#1A9156', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500 }}>
                        {v.comision_tipo === 'porcentaje' ? 'Porcentaje' : 'Valor fijo'}
                      </span>
                    </td>
                    <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {v.comision_tipo === 'porcentaje'
                        ? `${v.comision_porcentaje}%`
                        : `$${v.comision_valor_fijo?.toLocaleString()}`
                      }
                    </td>
                    <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      {v.meta_mensual ? `$${Number(v.meta_mensual).toLocaleString('es-CO')}` : '—'}
                    </td>
                    <td style={{ padding: '11px 16px', fontSize: 12, whiteSpace: 'nowrap' }}>
                      {nPrecios[String(v.id)] ? `${nPrecios[String(v.id)]} reglas por producto` : <span style={{ color: '#9A8E85' }}>Por defecto (Precio 1)</span>}
                    </td>
                    <td style={{ padding: '11px 16px', fontSize: 12, whiteSpace: 'nowrap', color: v.usuario_email ? '#1A9156' : '#9A8E85' }}>
                      {v.usuario_email ? `🔑 ${v.usuario_email}` : 'Sin acceso'}
                    </td>
                    <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                      <button onClick={() => toggleActivo(v)} style={{ background: v.activo ? '#E8F7EF' : '#FCEAEA', color: v.activo ? '#1A9156' : '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                        {v.activo ? '✓ Activo' : '✗ Inactivo'}
                      </button>
                    </td>
                    <td style={{ padding: '8px 16px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => setVendedorPrecios(v)} style={{ background: '#F6EFE0', color: '#8A5A00', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }}>
                          💲 Precios
                        </button>
                        <button onClick={() => solicitarEdicion(v)} style={{ background: '#FEF3DC', color: '#C07D00', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                          ✏️ Editar
                        </button>
                        <button onClick={() => setVendedorAEliminar(v)} style={{ background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}