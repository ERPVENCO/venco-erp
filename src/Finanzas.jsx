import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import ModalEliminar from './ModalEliminar'
import CuentasPorPagar from './CuentasPorPagar'
import CuentasPorCobrar from './CuentasPorCobrar'
import { Saldos, Extracto } from './CuentasSaldos' // NUEVO (1/4)
import Balance from './CajaBalance' // NUEVO: Balance con saldos iniciales y transferencias (misma fuente que Saldos y Extracto)
import PagoMultiple, { pagoVacio, errorDePago, columnasEgreso } from './PagoMultiple' // NUEVO: forma de pago con varios métodos

const CUENTAS = { '1': 'Bancolombia Yohe', '2': 'Bancolombia Manu', '3': 'Nequi Yohe' }
const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const primerDiaMes = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0] }
// NUEVO: registra en la tabla auditoria, igual que Ventas y Compras. Si falla, no interrumpe la operación.
const auditar = async (accion, tabla, descripcion, datosAnteriores = null) => {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('auditoria').insert([{
      tabla, accion, descripcion, datos_anteriores: datosAnteriores,
      usuario_email: user?.email || 'desconocido', fecha: new Date().toISOString()
    }])
  } catch (e) {
    console.error('Auditoría:', e)
  }
}

export default function Finanzas() {
  const [seccion, setSeccion] = useState('menu')

  return (
    <div>
      <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>💰 Finanzas</div>

      {seccion === 'menu' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <div onClick={() => setSeccion('caja')}
            style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 10, padding: 24, cursor: 'pointer', borderLeft: '4px solid #B22222' }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.10)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>🧾</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Caja</div>
            <div style={{ fontSize: 12, color: '#9A8E85' }}>Ingresos, egresos, gastos y balance</div>
          </div>
          <div onClick={() => setSeccion('cxc')}
            style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 10, padding: 24, cursor: 'pointer', borderLeft: '4px solid #B22222' }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.10)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>📥</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Cuentas por Cobrar</div>
            <div style={{ fontSize: 12, color: '#9A8E85' }}>Saldos pendientes de clientes</div>
          </div>
          <div onClick={() => setSeccion('cxp')}
            style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 10, padding: 24, cursor: 'pointer', borderLeft: '4px solid #B22222' }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.10)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>📤</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Cuentas por Pagar</div>
            <div style={{ fontSize: 12, color: '#9A8E85' }}>Saldos pendientes a proveedores</div>
          </div>
        </div>
      )}

      {seccion === 'caja' && <Caja onVolver={() => setSeccion('menu')} />}
      {seccion === 'cxc' && <CuentasPorCobrar onVolver={() => setSeccion('menu')} />}
      {seccion === 'cxp' && <CuentasPorPagar onVolver={() => setSeccion('menu')} />}
    </div>
  )
}

function Proximamente({ titulo, onVolver }) {
  return (
    <div>
      <button onClick={onVolver} style={{ background: '#F4F1ED', border: '1px solid #DDD8CF', borderRadius: 7, padding: '7px 14px', fontSize: 12, cursor: 'pointer', marginBottom: 18 }}>← Volver</button>
      <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🚧</div>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{titulo} — próximamente</div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// CAJA (Ingresos / Egresos / Balance)
// ─────────────────────────────────────────────
function Caja({ onVolver }) {
  const [vista, setVista] = useState('ingresos')
  const [desde, setDesde] = useState(primerDiaMes())
  const [hasta, setHasta] = useState(hoyISO())

  const inp = { padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <button onClick={onVolver} style={{ background: '#F4F1ED', border: '1px solid #DDD8CF', borderRadius: 7, padding: '7px 14px', fontSize: 12, cursor: 'pointer' }}>← Volver</button>
        <div style={{ fontSize: 16, fontWeight: 700 }}>🧾 Caja</div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {[
          { id: 'ingresos', label: '📥 Ingresos' },
          { id: 'egresos', label: '📤 Egresos y Gastos' },
          { id: 'balance', label: '⚖️ Balance' },
          { id: 'saldos', label: '🏦 Cuentas y saldos' }, // NUEVO (2/4)
          { id: 'extracto', label: '📒 Extracto' }, // NUEVO (2/4)
        ].map(t => (
          <button key={t.id} onClick={() => setVista(t.id)} style={{
            padding: '8px 18px', borderRadius: 20, fontSize: 13, fontWeight: 600,
            cursor: 'pointer', border: 'none',
            background: vista === t.id ? '#B22222' : '#fff',
            color: vista === t.id ? '#fff' : '#5A4F47',
            boxShadow: '0 1px 3px rgba(0,0,0,0.08)'
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* NUEVO (3/4): el saldo actual no depende de fechas, así que se oculta el filtro en esa pestaña */}
      {vista !== 'saldos' && (
        <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 18, display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
          <div><label style={lbl}>DESDE</label><input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={inp} /></div>
          <div><label style={lbl}>HASTA</label><input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={inp} /></div>
        </div>
      )}

      <style>{`
  div:has(> table) { overflow-x: auto !important; -webkit-overflow-scrolling: touch; }
  div:has(> table) > table { min-width: 780px; white-space: nowrap; }
`}</style>
{vista === 'ingresos' && <Ingresos desde={desde} hasta={hasta} />}
      {vista === 'egresos' && <Egresos desde={desde} hasta={hasta} />}
      {vista === 'balance' && <Balance desde={desde} hasta={hasta} />}
      {vista === 'saldos' && <Saldos />}{/* NUEVO (4/4) */}
      {vista === 'extracto' && <Extracto desde={desde} hasta={hasta} />}{/* NUEVO (4/4) */}
    </div>
  )
}

// ─────────────────────────────────────────────
// INGRESOS (autopoblado desde Ventas)
// ─────────────────────────────────────────────
function Ingresos({ desde, hasta }) {
  const [ingresos, setIngresos] = useState([])
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [filtroCliente, setFiltroCliente] = useState('')
  const [filtroPago, setFiltroPago] = useState('')

  // NUEVO: ingresos manuales (aportes, préstamos recibidos, intereses, etc.)
  const TIPOS_INGRESO = ['Aporte de socio', 'Préstamo recibido', 'Intereses', 'Devolución', 'Otro ingreso']
  const ingresoVacio = { fecha: hoyISO(), tipo: 'Aporte de socio', detalle: '', forma_pago: 'efectivo', cuenta: '', monto: '' }
  const [mostrarFormIngreso, setMostrarFormIngreso] = useState(false)
  const [formIngreso, setFormIngreso] = useState(ingresoVacio)
  const [guardandoIngreso, setGuardandoIngreso] = useState(false)
  const [ingresoAEliminar, setIngresoAEliminar] = useState(null)

  useEffect(() => { cargar(); cargarClientes() }, [desde, hasta])

  const cargar = async () => {
    setLoading(true)
    const { data: ing, error } = await supabase
      .from('ingresos').select('*')
      .gte('fecha', desde).lte('fecha', hasta + 'T23:59:59')
      .order('fecha', { ascending: false })

    if (error) { console.error(error); setIngresos([]); setLoading(false); return }

    const ventaIds = [...new Set((ing || []).map(i => i.venta_id).filter(Boolean))]
    let ventasMap = {}
    if (ventaIds.length > 0) {
      const { data: ventas } = await supabase.from('ventas').select('id, folio, cliente_nombre, tipo_cuenta').in('id', ventaIds)
      ventasMap = Object.fromEntries((ventas || []).map(v => [v.id, v]))
    }

    setIngresos((ing || []).map(i => ({ ...i, venta: ventasMap[i.venta_id] })))
    setLoading(false)
  }

  const cargarClientes = async () => {
    const { data } = await supabase.from('clientes').select('id, empresa').order('empresa')
    setClientes(data || [])
  }

  // NUEVO: guardar ingreso manual (no ligado a una venta)
  const guardarIngreso = async () => {
    const monto = parseFloat(formIngreso.monto) || 0
    if (monto <= 0) { alert('Ingresa el monto'); return }
    if (!formIngreso.detalle.trim()) { alert('Ingresa el detalle (de quién viene o por qué)'); return }
    if (formIngreso.forma_pago === 'transferencia' && !formIngreso.cuenta) { alert('Elige a qué cuenta entró la transferencia'); return }
    setGuardandoIngreso(true)
    const { error } = await supabase.from('ingresos').insert([{
      venta_id: null,
      concepto: `${formIngreso.tipo}: ${formIngreso.detalle.trim()}`,
      metodo_pago: formIngreso.forma_pago,
      tipo_cuenta: formIngreso.forma_pago === 'transferencia' ? formIngreso.cuenta : null,
      monto,
      fecha: formIngreso.fecha + 'T12:00:00'
    }])
    setGuardandoIngreso(false)
    if (error) { alert('Error: ' + error.message); return }
    await auditar('INGRESO MANUAL', 'ingresos', `${formIngreso.tipo}: ${formIngreso.detalle.trim()} — $${monto.toLocaleString('es-CO')} (${formIngreso.forma_pago})`)
    setMostrarFormIngreso(false)
    setFormIngreso(ingresoVacio)
    cargar()
  }

  const eliminarIngreso = async () => {
    await supabase.from('ingresos').delete().eq('id', ingresoAEliminar.id)
    setIngresoAEliminar(null)
    cargar()
  }

  const filtrados = ingresos.filter(i => {
    if (filtroCliente && i.venta?.cliente_nombre !== filtroCliente) return false
    if (filtroPago && i.metodo_pago !== filtroPago) return false
    return true
  })

  const total = filtrados.reduce((s, i) => s + (i.monto || 0), 0)

  const inp = { padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  const inpForm = { ...inp, width: '100%', boxSizing: 'border-box' }

  return (
    <div>
      {ingresoAEliminar && (
        <ModalEliminar item={ingresoAEliminar} tabla="ingresos"
          descripcion={`${ingresoAEliminar.concepto} — $${ingresoAEliminar.monto?.toLocaleString('es-CO')}`}
          onConfirm={eliminarIngreso} onCancel={() => setIngresoAEliminar(null)} />
      )}

      <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div>
          <label style={lbl}>CLIENTE</label>
          <select value={filtroCliente} onChange={e => setFiltroCliente(e.target.value)} style={inp}>
            <option value="">Todos</option>
            {clientes.map(c => <option key={c.id} value={c.empresa}>{c.empresa}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>FORMA DE PAGO</label>
          <select value={filtroPago} onChange={e => setFiltroPago(e.target.value)} style={inp}>
            <option value="">Todas</option>
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
          </select>
        </div>
        <div style={{ marginLeft: 'auto', alignSelf: 'end' }}>
          <button onClick={() => setMostrarFormIngreso(true)} style={{ background: '#1A9156', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            ＋ Nuevo Ingreso
          </button>
        </div>
      </div>

      {/* NUEVO: formulario de ingreso manual */}
      {mostrarFormIngreso && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Nuevo Ingreso (no ligado a una venta)</div>
          <div style={{ fontSize: 12, color: '#9A8E85', marginBottom: 14 }}>Para aportes de socios, préstamos recibidos, intereses u otros ingresos. Las ventas y los abonos de clientes se registran solos desde Ventas y Cuentas por Cobrar.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div><label style={lbl}>FECHA</label><input type="date" value={formIngreso.fecha} onChange={e => setFormIngreso({ ...formIngreso, fecha: e.target.value })} style={inpForm} /></div>
            <div>
              <label style={lbl}>TIPO DE INGRESO</label>
              <select value={formIngreso.tipo} onChange={e => setFormIngreso({ ...formIngreso, tipo: e.target.value })} style={inpForm}>
                {TIPOS_INGRESO.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1' }}><label style={lbl}>DETALLE</label><input value={formIngreso.detalle} onChange={e => setFormIngreso({ ...formIngreso, detalle: e.target.value })} placeholder="Ej. Aporte de Manu para capital de trabajo" style={inpForm} /></div>
            <div>
              <label style={lbl}>FORMA DE PAGO</label>
              <select value={formIngreso.forma_pago} onChange={e => setFormIngreso({ ...formIngreso, forma_pago: e.target.value, cuenta: '' })} style={inpForm}>
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
              </select>
            </div>
            <div><label style={lbl}>MONTO</label><input type="number" value={formIngreso.monto} onChange={e => setFormIngreso({ ...formIngreso, monto: e.target.value })} placeholder="0" style={inpForm} /></div>
            {formIngreso.forma_pago === 'transferencia' && (
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>ENTRÓ A LA CUENTA</label>
                <select value={formIngreso.cuenta} onChange={e => setFormIngreso({ ...formIngreso, cuenta: e.target.value })} style={inpForm}>
                  <option value="">Selecciona...</option>
                  {Object.entries(CUENTAS).map(([k, v]) => <option key={k} value={k}>{k} — {v.toUpperCase()}</option>)}
                </select>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={() => { setMostrarFormIngreso(false); setFormIngreso(ingresoVacio) }} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
            <button onClick={guardarIngreso} disabled={guardandoIngreso} style={{ padding: '8px 16px', background: '#1A9156', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {guardandoIngreso ? 'Guardando...' : 'Guardar ingreso'}
            </button>
          </div>
        </div>
      )}

      <div style={{ background: '#E8F7EF', borderRadius: 9, padding: 16, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: '#1A9156', fontWeight: 600 }}>{loading ? '...' : `${filtrados.length} ingresos`}</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#1A9156' }}>${total.toLocaleString('es-CO')}</div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
      ) : filtrados.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
          No hay ingresos en este rango de fechas
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F4F1ED' }}>
                {['N°', 'Fecha', 'Detalle', 'Cliente', 'Forma de pago', 'Tipo de cuenta', 'N° Factura', 'Valor', ''].map(h => (
                  <th key={h} style={{ padding: '9px 16px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtrados.map((i, idx) => (
                <tr key={i.id} style={{ borderBottom: '1px solid #DDD8CF' }}>
                  <td style={{ padding: '10px 16px', fontSize: 12, color: '#9A8E85' }}>{idx + 1}</td>
                  <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace', color: '#9A8E85' }}>{new Date(i.fecha).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13 }}>{i.concepto || 'Venta'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>{i.venta?.cliente_nombre || '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13 }}>{i.metodo_pago || '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13 }}>{(i.tipo_cuenta || i.venta?.tipo_cuenta) ? ((i.tipo_cuenta || i.venta.tipo_cuenta) === 'efectivo' ? 'Efectivo' : CUENTAS[i.tipo_cuenta || i.venta.tipo_cuenta]) : '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace', fontWeight: 600, color: '#B22222' }}>{i.venta?.folio || '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13, fontFamily: 'monospace', fontWeight: 600, color: '#1A9156' }}>${(i.monto || 0).toLocaleString('es-CO')}</td>
                  <td style={{ padding: '8px 16px' }}>
                    {!i.venta_id && (
                      <button onClick={() => setIngresoAEliminar(i)} style={{ background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>🗑️</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────
// Selector de categoría (a nivel de módulo — si se define dentro de Egresos,
// React lo vuelve a montar en cada tecla y el input pierde el foco)
// ─────────────────────────────────────────────
function CategoriaSelector({ categorias, value, onChange, onCategoriaCreada, inp, lbl }) {
  const [mostrarNueva, setMostrarNueva] = useState(false)
  const [nuevoNombre, setNuevoNombre] = useState('')
  const [guardando, setGuardando] = useState(false)

  const crearCategoria = async () => {
    if (!nuevoNombre.trim()) return
    setGuardando(true)
    const { data, error } = await supabase
      .from('categorias_finanzas')
      .insert([{ nombre: nuevoNombre.trim() }])
      .select()
    setGuardando(false)
    if (error) { alert('Error: ' + error.message); return }
    onCategoriaCreada(data[0])
    onChange(data[0].id)
    setNuevoNombre('')
    setMostrarNueva(false)
  }

  return (
    <div>
      <label style={lbl}>CATEGORÍA</label>
      <select value={value} onChange={e => onChange(e.target.value)} style={inp}>
        <option value="">Selecciona...</option>
        {categorias.map(c => (
          <option key={c.id} value={c.id}>{c.nombre}</option>
        ))}
      </select>
      {!mostrarNueva ? (
        <button type="button" onClick={() => setMostrarNueva(true)} style={{ marginTop: 4, background: 'none', border: 'none', color: '#1A5FA8', fontSize: 11, cursor: 'pointer', padding: 0 }}>＋ Nueva categoría</button>
      ) : (
        <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
          <input value={nuevoNombre} onChange={e => setNuevoNombre(e.target.value)} placeholder="Nombre de categoría" style={{ ...inp, fontSize: 12, padding: '6px 9px' }} />
          <button type="button" onClick={crearCategoria} disabled={guardando} style={{ background: '#1A9156', color: '#fff', border: 'none', borderRadius: 6, padding: '0 10px', fontSize: 12, cursor: 'pointer' }}>
            {guardando ? '...' : 'OK'}
          </button>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────
// EGRESOS Y GASTOS (autopoblado desde Compras + registro manual de Egresos y Gastos)
// ─────────────────────────────────────────────
function Egresos({ desde, hasta }) {
  const [egresos, setEgresos] = useState([])
  const [proveedores, setProveedores] = useState([])
  const [categorias, setCategorias] = useState([])
  const [loading, setLoading] = useState(true)
  const [filtroProveedor, setFiltroProveedor] = useState('')
  const [filtroPago, setFiltroPago] = useState('')
  const [mostrarFormEgreso, setMostrarFormEgreso] = useState(false)
  const [mostrarFormGasto, setMostrarFormGasto] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [egresoAEliminar, setEgresoAEliminar] = useState(null)
  const [avisoCredito, setAvisoCredito] = useState('')

  const egresoVacio = { fecha: hoyISO(), recibe: '', categoria_id: '', valor_total: '', pago: pagoVacio(), factura_proveedor: '', compra_id: '' }
  const [facturasPendientes, setFacturasPendientes] = useState([])
  const gastoVacio = { fecha: hoyISO(), detalle: '', categoria_id: '', estado: 'contado', valor_total: '', pago: pagoVacio(), factura_soporte: '', acreedor: '' }

  const [formEgreso, setFormEgreso] = useState(egresoVacio)
  const [formGasto, setFormGasto] = useState(gastoVacio)

  const mantenimientoVacio = { equipo: '', tipo_mantenimiento: 'Preventivo', realizado_por: '', observaciones: '', proxima_fecha_programada: '', completado: false }
  const [mantenimiento, setMantenimiento] = useState(mantenimientoVacio)
  const [mostrarModalMantenimiento, setMostrarModalMantenimiento] = useState(false)

  useEffect(() => { cargar(); cargarProveedores(); cargarCategorias(); cargarFacturasPendientes() }, [desde, hasta])

  const cargarFacturasPendientes = async () => {
    const { data } = await supabase
      .from('vista_cuentas_por_pagar')
      .select('*')
      .neq('estado_pago', 'Pagada')
      .order('fecha_compra', { ascending: false })
    setFacturasPendientes(data || [])
  }

  const seleccionarFacturaEgreso = (compraId) => {
    const factura = facturasPendientes.find(f => f.compra_id === compraId)
    if (!factura) {
      setFormEgreso(f => ({ ...f, compra_id: '' }))
      return
    }
    setFormEgreso(f => ({
      ...f,
      compra_id: compraId,
      recibe: f.recibe || factura.proveedor_nombre,
      factura_proveedor: f.factura_proveedor || factura.folio,
      valor_total: f.valor_total || String(factura.saldo),
    }))
  }

  const cargar = async () => {
    setLoading(true)
    const { data: egr, error } = await supabase
      .from('egresos').select('*')
      .gte('fecha', desde).lte('fecha', hasta + 'T23:59:59')
      .order('fecha', { ascending: false })

    if (error) { console.error(error); setEgresos([]); setLoading(false); return }

    const compraIds = [...new Set((egr || []).map(e => e.compra_id).filter(Boolean))]
    let comprasMap = {}
    if (compraIds.length > 0) {
      const { data: compras } = await supabase.from('compras').select('id, folio, proveedor_nombre').in('id', compraIds)
      comprasMap = Object.fromEntries((compras || []).map(c => [c.id, c]))
    }

    setEgresos((egr || []).map(e => ({ ...e, compra: comprasMap[e.compra_id] })))
    setLoading(false)
  }

  const cargarProveedores = async () => {
    const { data } = await supabase.from('proveedores').select('id, empresa').order('empresa') // CORREGIDO: la columna es empresa
    setProveedores(data || [])
  }

  const cargarCategorias = async () => {
    const { data } = await supabase.from('categorias_finanzas').select('*').order('nombre')
    setCategorias(data || [])
  }

  const guardarEgreso = async () => {
    if (!formEgreso.recibe) { alert('Ingresa quién recibe el pago'); return }
    const errPago = errorDePago(formEgreso.pago, formEgreso.valor_total)
    if (errPago) { alert(errPago); return }
    const total = parseFloat(formEgreso.valor_total)
    // Si el egreso paga una factura, no puede superar lo que falta por pagar de ella
    if (formEgreso.compra_id) {
      const fac = facturasPendientes.find(f => f.compra_id === formEgreso.compra_id)
      if (fac && total > Number(fac.saldo) + 0.005) {
        alert(`El pago (${total.toLocaleString('es-CO')}) supera el saldo de la factura ${fac.folio} (${Number(fac.saldo).toLocaleString('es-CO')})`)
        return
      }
    }
    setGuardando(true)
    const categoria = categorias.find(c => c.id === formEgreso.categoria_id)
    const { error } = await supabase.from('egresos').insert([{
      compra_id: formEgreso.compra_id || null,
      tipo_registro: 'egreso',
      concepto: `Egreso a ${formEgreso.recibe}`,
      recibe: formEgreso.recibe,
      categoria_id: formEgreso.categoria_id || null,
      categoria_nombre: categoria?.nombre || null,
      valor_total: total,
      monto: total,
      ...columnasEgreso(formEgreso.pago, total),
      factura_proveedor: formEgreso.factura_proveedor || null,
      fecha: formEgreso.fecha
    }])
    if (error) { alert('Error: ' + error.message); setGuardando(false); return }
    setMostrarFormEgreso(false)
    setFormEgreso(egresoVacio)
    setGuardando(false)
    cargar()
    cargarFacturasPendientes()
  }

  const esCategoriaMantenimiento = (id) => {
    const cat = categorias.find(c => c.id === id)
    return !!cat && cat.nombre.trim().toLowerCase() === 'mantenimiento'
  }

  const seleccionarCategoriaGasto = (id) => {
    setFormGasto(f => ({ ...f, categoria_id: id }))
    if (esCategoriaMantenimiento(id)) {
      setMantenimiento(mantenimientoVacio)
      setMostrarModalMantenimiento(true)
    }
  }

  // Un gasto a crédito NO descuenta ninguna cuenta: queda como deuda en Cuentas por Pagar (folio GAS-xxxx)
  // y la plata sale solo cuando se paga con un abono.
  const guardarGastoCredito = async () => {
    const total = parseFloat(formGasto.valor_total) || 0
    if (total <= 0) { alert('Ingresa el valor total'); return }
    const acreedor = formGasto.acreedor.trim()
    if (!acreedor) { alert('Indica a quién se le debe'); return }
    if (esCategoriaMantenimiento(formGasto.categoria_id) && !mantenimiento.completado) {
      alert('Completa los datos de mantenimiento (equipo, tipo, realizado por) antes de guardar')
      setMostrarModalMantenimiento(true)
      return
    }
    setGuardando(true)
    const categoria = categorias.find(c => c.id === formGasto.categoria_id)
    // Si el acreedor es uno de tus proveedores, se enlaza con él; si no, queda solo el nombre
    const prov = proveedores.find(p => (p.empresa || '').trim().toLowerCase() === acreedor.toLowerCase())
    const { data: { user } } = await supabase.auth.getUser()
    const { data, error } = await supabase.rpc('registrar_gasto_credito', {
      p_fecha: formGasto.fecha,
      p_detalle: formGasto.detalle,
      p_categoria_id: formGasto.categoria_id || null,
      p_categoria_nombre: categoria?.nombre || null,
      p_acreedor: acreedor,
      p_proveedor_id: prov?.id || null,
      p_total: total,
      p_soporte: formGasto.factura_soporte || null,
      p_usuario: user?.email || null
    })
    if (error) { alert('Error: ' + error.message); setGuardando(false); return }

    if (esCategoriaMantenimiento(formGasto.categoria_id)) {
      const { error: errMant } = await supabase.from('mantenimientos').insert([{
        egreso_id: null,
        fecha: formGasto.fecha,
        equipo: mantenimiento.equipo,
        tipo_mantenimiento: mantenimiento.tipo_mantenimiento,
        costo: total,
        realizado_por: mantenimiento.realizado_por || null,
        observaciones: mantenimiento.observaciones || null,
        proxima_fecha_programada: mantenimiento.proxima_fecha_programada || null
      }])
      if (errMant) { alert('El gasto se guardó, pero hubo un error registrando el mantenimiento: ' + errMant.message) }
    }

    await auditar('GASTO A CRÉDITO', 'compras', `${data?.folio} — ${formGasto.detalle} — a ${acreedor} — $${total.toLocaleString('es-CO')}`)
    setAvisoCredito(`✅ Gasto a crédito registrado como ${data?.folio}. No descontó ninguna cuenta: queda en Cuentas por Pagar hasta que lo pagues.`)
    setMostrarFormGasto(false)
    setFormGasto(gastoVacio)
    setMantenimiento(mantenimientoVacio)
    setGuardando(false)
  }

  const guardarGasto = async () => {
    if (!formGasto.detalle) { alert('Ingresa el detalle del gasto'); return }
    if (formGasto.estado === 'credito') { await guardarGastoCredito(); return }
    const errPago = errorDePago(formGasto.pago, formGasto.valor_total)
    if (errPago) { alert(errPago); return }
    if (esCategoriaMantenimiento(formGasto.categoria_id) && !mantenimiento.completado) {
      alert('Completa los datos de mantenimiento (equipo, tipo, realizado por) antes de guardar')
      setMostrarModalMantenimiento(true)
      return
    }
    setGuardando(true)
    const categoria = categorias.find(c => c.id === formGasto.categoria_id)
    const total = parseFloat(formGasto.valor_total)
    const { data, error } = await supabase.from('egresos').insert([{
      compra_id: null,
      tipo_registro: 'gasto',
      concepto: formGasto.detalle,
      detalle: formGasto.detalle,
      categoria_id: formGasto.categoria_id || null,
      categoria_nombre: categoria?.nombre || null,
      estado: formGasto.estado,
      valor_total: total,
      monto: total,
      ...columnasEgreso(formGasto.pago, total),
      factura_soporte: formGasto.factura_soporte || null,
      fecha: formGasto.fecha
    }]).select()
    if (error) { alert('Error: ' + error.message); setGuardando(false); return }

    if (esCategoriaMantenimiento(formGasto.categoria_id)) {
      const { error: errMant } = await supabase.from('mantenimientos').insert([{
        egreso_id: data?.[0]?.id || null,
        fecha: formGasto.fecha,
        equipo: mantenimiento.equipo,
        tipo_mantenimiento: mantenimiento.tipo_mantenimiento,
        costo: parseFloat(formGasto.valor_total) || 0,
        realizado_por: mantenimiento.realizado_por || null,
        observaciones: mantenimiento.observaciones || null,
        proxima_fecha_programada: mantenimiento.proxima_fecha_programada || null
      }])
      if (errMant) { alert('El gasto se guardó, pero hubo un error registrando el mantenimiento: ' + errMant.message) }
    }

    setMostrarFormGasto(false)
    setFormGasto(gastoVacio)
    setMantenimiento(mantenimientoVacio)
    setGuardando(false)
    cargar()
  }

  const eliminarEgreso = async () => {
    await supabase.from('egresos').delete().eq('id', egresoAEliminar.id)
    setEgresoAEliminar(null)
    cargar()
  }

  const filtrados = egresos.filter(e => {
    const proveedor = e.compra?.proveedor_nombre
    if (filtroProveedor && proveedor !== filtroProveedor) return false
    if (filtroPago && e.metodo_pago !== filtroPago) return false
    return true
  })

  const total = filtrados.reduce((s, e) => s + (e.monto || 0), 0)

  const inp = { padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, background: '#F4F1ED', width: '100%', boxSizing: 'border-box' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  const badgeTipo = (t) => {
    if (t === 'gasto') return { bg: '#FEF3DC', color: '#C07D00', label: 'Gasto' }
    if (t === 'egreso') return { bg: '#E8F0FB', color: '#1A5FA8', label: 'Egreso' }
    if (t === 'abono_cxp') return { bg: '#F3E8FB', color: '#7A1FA2', label: 'Abono CxP' }
    return { bg: '#F4F1ED', color: '#5A4F47', label: 'Compra' }
  }

  const onCategoriaCreada = (nueva) => {
    setCategorias(prev => [...prev, nueva].sort((a, b) => a.nombre.localeCompare(b.nombre)))
  }

  return (
    <div>
      {egresoAEliminar && (
        <ModalEliminar item={egresoAEliminar} tabla="egresos"
          descripcion={`${egresoAEliminar.concepto} — $${egresoAEliminar.monto?.toLocaleString('es-CO')}`}
          onConfirm={eliminarEgreso} onCancel={() => setEgresoAEliminar(null)} />
      )}

      {mostrarModalMantenimiento && (
        <div onClick={() => setMostrarModalMantenimiento(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1002 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 26, width: 460, maxWidth: '95vw', boxShadow: '0 8px 28px rgba(0,0,0,0.15)', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 42, height: 42, background: '#FEF3DC', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>🔧</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>Datos de mantenimiento</div>
                <div style={{ fontSize: 12, color: '#9A8E85' }}>Plantilla exigida por INVIMA — alimenta el módulo de Calidad</div>
              </div>
            </div>

            <div style={{ background: '#F4F1ED', borderRadius: 7, padding: 10, marginBottom: 14, fontSize: 12, color: '#5A4F47' }}>
              Fecha: <b>{formGasto.fecha || '—'}</b> &nbsp;·&nbsp; Costo: <b>${(parseFloat(formGasto.valor_total) || 0).toLocaleString('es-CO')}</b>
              <div style={{ fontSize: 11, color: '#9A8E85', marginTop: 2 }}>(vienen del formulario de Gasto — no se repiten aquí)</div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>EQUIPO</label>
              <input value={mantenimiento.equipo} onChange={e => setMantenimiento({...mantenimiento, equipo: e.target.value, completado: false})} placeholder="Ej. Cuarto frío 1, Horno ahumador..." style={inp} autoFocus />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>TIPO DE MANTENIMIENTO</label>
              <select value={mantenimiento.tipo_mantenimiento} onChange={e => setMantenimiento({...mantenimiento, tipo_mantenimiento: e.target.value, completado: false})} style={inp}>
                <option value="Preventivo">Preventivo</option>
                <option value="Correctivo">Correctivo</option>
                <option value="Predictivo">Predictivo</option>
                <option value="Calibración">Calibración</option>
                <option value="Otro">Otro</option>
              </select>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>REALIZADO POR</label>
              <input value={mantenimiento.realizado_por} onChange={e => setMantenimiento({...mantenimiento, realizado_por: e.target.value, completado: false})} placeholder="Nombre del técnico o proveedor" style={inp} />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={lbl}>OBSERVACIONES</label>
              <input value={mantenimiento.observaciones} onChange={e => setMantenimiento({...mantenimiento, observaciones: e.target.value, completado: false})} placeholder="Detalle de lo realizado, repuestos, hallazgos..." style={inp} />
            </div>

            <div style={{ marginBottom: 4 }}>
              <label style={lbl}>PRÓXIMA FECHA PROGRAMADA</label>
              <input type="date" value={mantenimiento.proxima_fecha_programada} onChange={e => setMantenimiento({...mantenimiento, proxima_fecha_programada: e.target.value, completado: false})} style={inp} />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
              <button onClick={() => setMostrarModalMantenimiento(false)} style={{ padding: '8px 18px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cerrar</button>
              <button
                onClick={() => {
                  if (!mantenimiento.equipo.trim() || !mantenimiento.realizado_por.trim()) {
                    alert('Completa al menos Equipo y Realizado por')
                    return
                  }
                  setMantenimiento(m => ({ ...m, completado: true }))
                  setMostrarModalMantenimiento(false)
                }}
                style={{ padding: '8px 18px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
              >
                Guardar datos
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', marginBottom: 14, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <label style={lbl}>PROVEEDOR</label>
            <select value={filtroProveedor} onChange={e => setFiltroProveedor(e.target.value)} style={inp}>
              <option value="">Todos</option>
              {proveedores.map(p => <option key={p.id} value={p.empresa}>{p.empresa}</option>)}
            </select>
          </div>
          <div>
            <label style={lbl}>FORMA DE PAGO</label>
            <select value={filtroPago} onChange={e => setFiltroPago(e.target.value)} style={inp}>
              <option value="">Todas</option>
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="ambos">Ambos</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setMostrarFormEgreso(true)} style={{ background: '#1A5FA8', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            ＋ Nuevo Egreso
          </button>
          <button onClick={() => setMostrarFormGasto(true)} style={{ background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            ＋ Nuevo Gasto
          </button>
        </div>
      </div>

      {avisoCredito && (
        <div style={{ background: '#E8F7EF', color: '#1A9156', padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13, fontWeight: 600 }}>
          {avisoCredito}
        </div>
      )}

      {/* Formulario de Egreso (pago a proveedor) */}
      {mostrarFormEgreso && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Nuevo Egreso (pago a proveedor)</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={lbl}>FACTURA A PAGAR (opcional — si la eliges, marca la compra como pagada al saldar el total)</label>
              <select value={formEgreso.compra_id} onChange={e => seleccionarFacturaEgreso(e.target.value)} style={inp}>
                <option value="">Ninguna (egreso general, no ligado a una compra)</option>
                {facturasPendientes.map(f => (
                  <option key={f.compra_id} value={f.compra_id}>
                    {f.folio} — {f.proveedor_nombre} — saldo ${Number(f.saldo).toLocaleString('es-CO')}
                  </option>
                ))}
              </select>
            </div>
            <div><label style={lbl}>FECHA</label><input type="date" value={formEgreso.fecha} onChange={e => setFormEgreso({...formEgreso, fecha: e.target.value})} style={inp} /></div>
            <div><label style={lbl}>RECIBE</label><input value={formEgreso.recibe} onChange={e => setFormEgreso({...formEgreso, recibe: e.target.value})} placeholder="Nombre de quien recibe" style={inp} /></div>
            <CategoriaSelector categorias={categorias} value={formEgreso.categoria_id} onChange={v => setFormEgreso({...formEgreso, categoria_id: v})} onCategoriaCreada={onCategoriaCreada} inp={inp} lbl={lbl} />
            <div><label style={lbl}>FACTURA N° DEL PROVEEDOR</label><input value={formEgreso.factura_proveedor} onChange={e => setFormEgreso({...formEgreso, factura_proveedor: e.target.value})} placeholder="N° de factura" style={inp} /></div>
            <div><label style={lbl}>VALOR TOTAL</label><input type="number" value={formEgreso.valor_total} onChange={e => setFormEgreso({...formEgreso, valor_total: e.target.value})} placeholder="0" style={inp} /></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <PagoMultiple total={formEgreso.valor_total} value={formEgreso.pago} onChange={p => setFormEgreso(f => ({ ...f, pago: p }))} inp={inp} lbl={lbl} verbo="Salió de la cuenta" mayus />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={() => { setMostrarFormEgreso(false); setFormEgreso(egresoVacio) }} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
            <button onClick={guardarEgreso} disabled={guardando} style={{ padding: '8px 16px', background: '#1A5FA8', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {guardando ? 'Guardando...' : 'Guardar egreso'}
            </button>
          </div>
        </div>
      )}

      {/* Formulario de Gasto (operativo) */}
      {mostrarFormGasto && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Nuevo Gasto (operativo: nómina, arriendo, servicios, etc.)</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div><label style={lbl}>FECHA</label><input type="date" value={formGasto.fecha} onChange={e => setFormGasto({...formGasto, fecha: e.target.value})} style={inp} /></div>
            <div><label style={lbl}>DETALLE</label><input value={formGasto.detalle} onChange={e => setFormGasto({...formGasto, detalle: e.target.value})} placeholder="Ej. Pago nómina quincena julio" style={inp} /></div>
            <CategoriaSelector categorias={categorias} value={formGasto.categoria_id} onChange={seleccionarCategoriaGasto} onCategoriaCreada={onCategoriaCreada} inp={inp} lbl={lbl} />
            <div><label style={lbl}>ESTADO</label>
              <select value={formGasto.estado} onChange={e => setFormGasto({...formGasto, estado: e.target.value})} style={inp}>
                <option value="contado">Contado</option>
                <option value="credito">Crédito</option>
              </select>
            </div>
            {esCategoriaMantenimiento(formGasto.categoria_id) && (
              <div style={{ gridColumn: '1 / -1', background: mantenimiento.completado ? '#E8F7EF' : '#FEF3DC', borderRadius: 7, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: mantenimiento.completado ? '#1A9156' : '#C07D00', fontWeight: 600 }}>
                  {mantenimiento.completado ? `🔧 Mantenimiento: ${mantenimiento.equipo} (${mantenimiento.tipo_mantenimiento})${mantenimiento.proxima_fecha_programada ? ` — próximo: ${mantenimiento.proxima_fecha_programada}` : ''}` : '🔧 Faltan los datos de mantenimiento (plantilla INVIMA)'}
                </span>
                <button type="button" onClick={() => setMostrarModalMantenimiento(true)} style={{ background: 'none', border: '1px solid currentColor', borderRadius: 6, padding: '4px 10px', fontSize: 11, cursor: 'pointer', color: 'inherit' }}>
                  {mantenimiento.completado ? 'Editar datos' : 'Completar datos'}
                </button>
              </div>
            )}
            <div style={{ gridColumn: '1 / -1' }}><label style={lbl}>FACTURA SOPORTE DE PAGO</label><input value={formGasto.factura_soporte} onChange={e => setFormGasto({...formGasto, factura_soporte: e.target.value})} placeholder="N° de factura o soporte" style={inp} /></div>
            <div><label style={lbl}>VALOR TOTAL</label><input type="number" value={formGasto.valor_total} onChange={e => setFormGasto({...formGasto, valor_total: e.target.value})} placeholder="0" style={inp} /></div>
            {formGasto.estado === 'credito' ? (
              <div style={{ gridColumn: '1 / -1', background: '#FEF3DC', borderRadius: 7, padding: 12 }}>
                <label style={lbl}>A QUIÉN SE LE DEBE (ACREEDOR)</label>
                <input list="lista-acreedores" value={formGasto.acreedor} onChange={e => setFormGasto({...formGasto, acreedor: e.target.value})} placeholder="Nombre de la persona o empresa" style={inp} />
                <datalist id="lista-acreedores">
                  {proveedores.map(p => <option key={p.id} value={p.empresa} />)}
                </datalist>
                <div style={{ fontSize: 12, color: '#C07D00', marginTop: 8, lineHeight: 1.45 }}>
                  Un gasto a crédito <b>no descuenta ninguna cuenta ahora</b>. Queda como deuda en Cuentas por Pagar (folio GAS-) y la plata sale solo cuando lo pagues con un abono, en efectivo, transferencia o ambos. Puedes escribir un nombre nuevo o elegir uno de tus proveedores.
                </div>
              </div>
            ) : (
              <div style={{ gridColumn: '1 / -1' }}>
                <PagoMultiple total={formGasto.valor_total} value={formGasto.pago} onChange={p => setFormGasto(f => ({ ...f, pago: p }))} inp={inp} lbl={lbl} verbo="Salió de la cuenta" mayus />
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={() => { setMostrarFormGasto(false); setFormGasto(gastoVacio); setMantenimiento(mantenimientoVacio) }} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
            <button onClick={guardarGasto} disabled={guardando} style={{ padding: '8px 16px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {guardando ? 'Guardando...' : formGasto.estado === 'credito' ? 'Guardar gasto a crédito' : 'Guardar gasto'}
            </button>
          </div>
        </div>
      )}

      <div style={{ background: '#FCEAEA', borderRadius: 9, padding: 16, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: '#B22222', fontWeight: 600 }}>{loading ? '...' : `${filtrados.length} egresos`}</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#B22222' }}>${total.toLocaleString('es-CO')}</div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
      ) : filtrados.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
          No hay egresos en este rango de fechas
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F4F1ED' }}>
                {['N°', 'Fecha', 'Tipo', 'Detalle / Recibe', 'Categoría', 'Forma de pago', 'N° Compra/Factura', 'Valor', ''].map(h => (
                  <th key={h} style={{ padding: '9px 16px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtrados.map((e, idx) => {
                const badge = e.nomina_pago_id ? { bg: '#E8F7EF', color: '#1A9156', label: 'Nómina' } : badgeTipo(e.tipo_registro)
                return (
                  <tr key={e.id} style={{ borderBottom: '1px solid #DDD8CF' }}>
                    <td style={{ padding: '10px 16px', fontSize: 12, color: '#9A8E85' }}>{idx + 1}</td>
                    <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace', color: '#9A8E85' }}>{new Date(e.fecha).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</td>
                    <td style={{ padding: '10px 16px' }}>
                      <span style={{ background: badge.bg, color: badge.color, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>{badge.label}</span>
                    </td>
                    <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>{e.recibe || e.detalle || e.compra?.proveedor_nombre || e.concepto}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{e.categoria_nombre || '—'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13 }}>{e.metodo_pago || '—'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace', fontWeight: 600, color: '#B22222' }}>{e.compra?.folio || e.factura_proveedor || e.factura_soporte || '—'}</td>
                    <td style={{ padding: '10px 16px', fontSize: 13, fontFamily: 'monospace', fontWeight: 600, color: '#B22222' }}>${(e.monto || 0).toLocaleString('es-CO')}</td>
                    <td style={{ padding: '8px 16px' }}>
                      {!e.compra_id && !e.nomina_pago_id && (
                        <button onClick={() => setEgresoAEliminar(e)} style={{ background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>🗑️</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 11, color: '#9A8E85', marginTop: 8 }}>
        Nota: los egresos con etiqueta "Compra" vienen automáticos de Compras y solo se pueden eliminar revirtiendo la compra allá, para no descuadrar el inventario. Los "Abono CxP" vienen del módulo Cuentas por Pagar. Los de "Nómina" vienen de Empleados → Nómina y se eliminan desde allí. Los gastos a crédito no aparecen aquí hasta que se pagan: mientras tanto están en Cuentas por Pagar (folio GAS-).
      </div>
    </div>
  )
}

// El Balance ahora vive en CajaBalance.jsx (importado arriba) y calcula los saldos con saldosCaja.js,
// la misma fuente que "Cuentas y saldos" y "Extracto".