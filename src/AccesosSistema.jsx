import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { llamarFuncionAccesos } from './accesosApi'

const ROLES = [
  { value: 'produccion', label: 'Producción / Manufactura' },
  { value: 'bodega', label: 'Bodega / Inventario' },
  { value: 'compras', label: 'Compras' },
  { value: 'ventas', label: 'Ventas' },
  { value: 'admin', label: 'Administrador' },
]

// Debe coincidir con MODULOS_POR_ROL y SOLO_LECTURA_POR_ROL de App.jsx
const QUE_VE = {
  produccion: 'Manufactura y Calidad (pueden registrar) · Materia Prima y Producto Terminado (solo ver) · Reportes',
  bodega: 'Materia Prima y Producto Terminado · Reportes',
  compras: 'Compras y Proveedores · Reportes',
  ventas: 'Ventas, Clientes, Vendedores y CRM · Reportes',
  admin: 'Todo el sistema',
}

const rolLabel = (r) => ROLES.find(x => x.value === r)?.label || r

// Contraseña aleatoria sin caracteres que se confunden (0/O, 1/l/I)
const generarPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const arr = new Uint32Array(10)
  crypto.getRandomValues(arr)
  return Array.from(arr, n => chars[n % chars.length]).join('')
}

const formVacio = () => ({ nombre: '', email: '', password: '', rol: 'produccion' })

export default function AccesosSistema({ onCerrar, pedirClave }) {
  const [accesos, setAccesos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [form, setForm] = useState(formVacio())
  const [verPassword, setVerPassword] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [creado, setCreado] = useState(null) // credenciales recién creadas (se muestran una sola vez)

  useEffect(() => { cargar() }, [])

  const cargar = async () => {
    setCargando(true)
    const { data } = await supabase.from('accesos_sistema').select('*').order('creado_en', { ascending: false })
    setAccesos(data || [])
    setCargando(false)
  }

  const crear = async () => {
    const nombre = form.nombre.trim()
    const email = form.email.trim().toLowerCase()
    if (!nombre) { alert('Ponle un nombre al acceso (ej. Planta)'); return }
    if (!email) { alert('El correo es obligatorio'); return }
    if (form.password.length < 8) { alert('La contraseña debe tener mínimo 8 caracteres'); return }
    if (guardando) return

    setGuardando(true)
    const r = await llamarFuncionAccesos({ accion: 'crear', nombre, email, password: form.password, rol: form.rol })
    setGuardando(false)
    if (!r.ok) { alert('No se pudo crear el acceso: ' + r.error); return }

    setCreado({ nombre, email, password: form.password, rol: form.rol })
    setForm(formVacio())
    setMostrarForm(false)
    cargar()
  }

  const alternarActivo = (a) => {
    pedirClave(
      a.activo ? 'Desactivar acceso' : 'Activar acceso',
      a.nombre,
      async () => {
        const { error } = await supabase.from('accesos_sistema').update({ activo: !a.activo }).eq('id', a.id)
        if (error) { alert('Error: ' + error.message); return }
        cargar()
      }
    )
  }

  const cambiarPassword = (a) => {
    pedirClave('Cambiar contraseña', a.nombre, async () => {
      const nueva = window.prompt(`Nueva contraseña para ${a.email} (mínimo 8 caracteres):`)
      if (!nueva) return
      if (nueva.length < 8) { alert('La contraseña debe tener mínimo 8 caracteres'); return }
      const r = await llamarFuncionAccesos({ accion: 'cambiar_password', acceso_id: a.id, password: nueva })
      if (!r.ok) { alert('Error: ' + r.error); return }
      setCreado({ nombre: a.nombre, email: a.email, password: nueva, rol: a.rol, cambio: true })
    })
  }

  const eliminar = (a) => {
    pedirClave('Eliminar acceso', a.nombre, async () => {
      if (!window.confirm(`¿Eliminar el acceso "${a.nombre}" (${a.email})? El usuario ya no podrá ingresar.`)) return
      const r = await llamarFuncionAccesos({ accion: 'eliminar_acceso', acceso_id: a.id })
      if (!r.ok) { alert('Error: ' + r.error); return }
      cargar()
    })
  }

  const inp = { width: '100%', padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#F4F1ED', zIndex: 1000, overflowY: 'auto', padding: 24 }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 22, fontWeight: 700 }}>🔑 Accesos al sistema</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => { setMostrarForm(true); setCreado(null) }} style={{ background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              ＋ Nuevo acceso
            </button>
            <button onClick={onCerrar} style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 7, padding: '9px 18px', fontSize: 13, cursor: 'pointer' }}>Cerrar</button>
          </div>
        </div>
        <div style={{ fontSize: 13, color: '#5A4F47', marginBottom: 18 }}>
          Cuentas compartidas que no son una persona con ficha, como la de la planta. El acceso personal de cada empleado se crea desde su ficha (sección “Acceso al sistema”).
        </div>

        {creado && (
          <div style={{ background: '#E8F7EF', border: '1px solid #BFE5D0', borderRadius: 9, padding: '14px 16px', marginBottom: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1A9156', marginBottom: 8 }}>
              ✅ {creado.cambio ? 'Contraseña cambiada' : 'Acceso creado'}: {creado.nombre}
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              <div>Correo: <b>{creado.email}</b></div>
              <div>Contraseña: <b style={{ fontFamily: 'monospace' }}>{creado.password}</b></div>
              <div>Rol: {rolLabel(creado.rol)}</div>
            </div>
            <div style={{ fontSize: 11, color: '#5A4F47', marginTop: 8 }}>
              Anótala ahora: por seguridad no se vuelve a mostrar. Si se pierde, se cambia desde esta pantalla.
            </div>
            <button onClick={() => setCreado(null)} style={{ marginTop: 10, padding: '5px 14px', border: '1px solid #BFE5D0', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 12 }}>Entendido</button>
          </div>
        )}

        {mostrarForm && (
          <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 20, marginBottom: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Nuevo acceso</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>NOMBRE DEL ACCESO *</label>
                <input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Ej. Planta" style={inp} maxLength={60} />
              </div>
              <div>
                <label style={lbl}>ROL / PERMISOS *</label>
                <select value={form.rol} onChange={e => setForm({ ...form, rol: e.target.value })} style={inp}>
                  {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
              <div>
                <label style={lbl}>CORREO (para iniciar sesión) *</label>
                <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="planta@ejemplo.com" style={inp} />
              </div>
              <div>
                <label style={lbl}>CONTRASEÑA * (mínimo 8 caracteres)</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type={verPassword ? 'text' : 'password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} style={inp} />
                  <button type="button" onClick={() => setVerPassword(v => !v)} title="Mostrar u ocultar" style={{ flexShrink: 0, padding: '0 10px', border: '1px solid #DDD8CF', borderRadius: 7, background: '#fff', cursor: 'pointer' }}>{verPassword ? '🙈' : '👁️'}</button>
                  <button type="button" onClick={() => { setForm({ ...form, password: generarPassword() }); setVerPassword(true) }} title="Generar una contraseña" style={{ flexShrink: 0, padding: '0 10px', border: '1px solid #DDD8CF', borderRadius: 7, background: '#fff', cursor: 'pointer' }}>🎲</button>
                </div>
              </div>
            </div>
            <div style={{ background: '#E8F0FB', borderRadius: 7, padding: '8px 12px', fontSize: 12, color: '#1A5FA8', marginTop: 12 }}>
              Este rol ve: {QUE_VE[form.rol]}
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 14 }}>
              <button onClick={() => { setMostrarForm(false); setForm(formVacio()) }} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
              <button onClick={crear} disabled={guardando} style={{ padding: '8px 16px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                {guardando ? 'Creando...' : 'Crear acceso'}
              </button>
            </div>
          </div>
        )}

        {cargando ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
        ) : accesos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>🔑</div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Todavía no hay accesos compartidos</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>Crea el de la planta con “＋ Nuevo acceso”</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {accesos.map(a => (
              <div key={a.id} style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, opacity: a.activo ? 1 : 0.6 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{a.nombre}</div>
                  <div style={{ fontSize: 12, color: '#9A8E85' }}>{a.email} · {rolLabel(a.rol)}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ background: a.activo ? '#E8F7EF' : '#FCEAEA', color: a.activo ? '#1A9156' : '#B22222', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>
                    {a.activo ? 'Activo' : 'Desactivado'}
                  </span>
                  <button onClick={() => cambiarPassword(a)} style={{ background: '#E8F0FB', color: '#1A5FA8', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12 }}>🔐 Contraseña</button>
                  <button onClick={() => alternarActivo(a)} style={{ background: '#FEF3DC', color: '#C07D00', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12 }}>{a.activo ? '⏸ Desactivar' : '▶ Activar'}</button>
                  <button onClick={() => eliminar(a)} style={{ background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12 }}>🗑️</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
