import { Component, useState, useEffect } from 'react'
import { supabase } from './supabase'
import CRMVendedor from './CRMVendedor'
import CRMGerencia from './CRMGerencia'
import CRMCliente from './CRMCliente'
import CRMPlantillaCliente from './CRMPlantillaCliente'
import CRMMapaVentas from './CRMMapaVentas'
import CRMPlantillaPrecios from './CRMPlantillaPrecios'
import { Estilos, Seg, useEsMovil } from './crmComun'

// =========================================================
// CRM VENTAS — entrada del módulo
//
//  • Un vendedor con acceso (rol 'vendedor', o un empleado que además es
//    vendedor) entra directo a SU portal.
//  • El administrador puede "ver como" cualquier perfil para probar y revisar
//    el diseño sin crear accesos: Vendedor (elige cuál), Gerencia o Cliente.
//  • En la vista de Gerencia hay una plantilla para autorizar las listas de
//    precio (1 a 5) que puede usar cada vendedor.
//
//  Ojo: en la vista de prueba como vendedor, lo que se guarde (pedidos,
//  prospectos, agenda…) queda registrado a nombre de ese vendedor.
// =========================================================

function CRMVentasInterno({ rol, vendedor, user }) {
  // El admin siempre puede cambiar de perfil; un vendedor con acceso solo ve su portal
  const puedeVerTodo = rol === 'admin' || (!vendedor && rol !== 'vendedor')

  const esMovil = useEsMovil()
  const [vistaForzada, setVistaForzada] = useState(null) // 'pc' | 'movil' (solo en la vista de prueba)
  const pc = vistaForzada ? vistaForzada === 'pc' : !esMovil

  const [modo, setModo] = useState('vendedor')
  const [vendedores, setVendedores] = useState([])
  const [vendedorId, setVendedorId] = useState(vendedor?.id || '')
  const [cargando, setCargando] = useState(puedeVerTodo)
  const [verPrecios, setVerPrecios] = useState(false)
  const [verListas, setVerListas] = useState(false)
  const [verMapa, setVerMapa] = useState(false)
  const [clientes, setClientes] = useState(null)
  const [clienteId, setClienteId] = useState('')
  const [busqC, setBusqC] = useState('')

  useEffect(() => {
    if (!puedeVerTodo) return
    const cargar = async () => {
      const { data } = await supabase.from('vendedores').select('*').order('nombre')
      const activos = (data || []).filter(v => v.activo !== false)
      setVendedores(activos)
      setVendedorId(id => id || activos[0]?.id || '')
      setCargando(false)
    }
    cargar()
  }, [puedeVerTodo])

  // Clientes para la vista de prueba del portal del cliente (se cargan solo cuando se necesitan)
  useEffect(() => {
    if (modo !== 'cliente' || clientes) return
    supabase.from('clientes').select('*').order('empresa').limit(3000).then(({ data }) => setClientes(data || []))
  }, [modo, clientes])

  // ----- vendedor con acceso real: directo a su portal -----
  if (!puedeVerTodo) {
    if (!vendedor) {
      return (
        <div className="crm"><Estilos />
          <div className="card">Tu usuario todavía no está asociado a un vendedor. Pídele a Gerencia que registre tu correo en el módulo Vendedores.</div>
        </div>
      )
    }
    return <CRMVendedor vendedor={vendedor} pc={!esMovil} />
  }

  const elegido = vendedores.find(v => v.id === vendedorId)

  return (
    <div>
      <div className={'crm' + (pc ? ' pc' : '')} style={{ marginBottom: 8, background: 'transparent', padding: 0, minHeight: 0 }}>
        <Estilos />
        <div className="vista-prueba noprint">
          <div className="cap" style={{ marginBottom: 6 }}>👀 Vista de prueba · así lo ve cada perfil</div>
          <Seg value={modo} onChange={setModo} opts={[['gerencia', '👔 Gerencia'], ['vendedor', '🧑‍💼 Vendedor'], ['cliente', '🛍️ Cliente']]} />
          <Seg value={pc ? 'pc' : 'movil'} onChange={setVistaForzada} opts={[['movil', '📱 Celular'], ['pc', '🖥️ PC']]} />
          {modo === 'vendedor' && (
            <>
              <select value={vendedorId} onChange={e => setVendedorId(e.target.value)} aria-label="Vendedor a probar">
                {vendedores.map(v => <option key={v.id} value={v.id}>{v.nombre} · {v.tipo === 'freelance' ? 'Freelance' : 'Vinculado'}</option>)}
              </select>
              <div className="mut" style={{ fontSize: 12 }}>⚠️ Lo que guardes aquí (pedidos, prospectos, agenda…) queda a nombre de este vendedor.</div>
            </>
          )}
        </div>
      </div>

      {modo === 'vendedor' && (
        cargando ? <div className="crm"><p className="mut">Cargando…</p></div>
          : elegido ? <CRMVendedor key={elegido.id} vendedor={elegido} vistaPrueba pc={pc} />
          : (
            <div className="crm"><div className="card">Aún no hay vendedores activos. Crea uno en el módulo <b>Vendedores</b> para probar su portal.</div></div>
          )
      )}

      {modo === 'gerencia' && (
        <>
          <div className={'crm' + (pc ? ' pc' : '')} style={{ minHeight: 0, paddingBottom: 0 }}>
            <button className="full" onClick={() => setVerPrecios(v => !v)}>
              💲 Plantilla de precios por vendedor {verPrecios ? '▲' : '▼'}
            </button>
            {verPrecios && <CRMPlantillaPrecios vendedores={vendedores} />}
            <button className="full" onClick={() => setVerListas(v => !v)}>
              🏷️ Precios por producto de un cliente {verListas ? '▲' : '▼'}
            </button>
            {verListas && <CRMPlantillaCliente />}
            <button className="full" onClick={() => setVerMapa(v => !v)}>
              🗺️ Mapa de ventas por ubicación {verMapa ? '▲' : '▼'}
            </button>
            {verMapa && <div className="card"><b>🗺️ Ventas por ubicación</b><CRMMapaVentas gerencia /></div>}
          </div>
          <CRMGerencia key={pc ? 'pc' : 'movil'} user={user} pc={pc} />
        </>
      )}

      {modo === 'cliente' && (() => {
        const t = busqC.trim().toLowerCase()
        const nom = c => c.empresa || c.encargado || c.nombre || 'Cliente sin nombre'
        const lista = (clientes || []).filter(c => !t || nom(c).toLowerCase().includes(t) || String(c.telefono || '').includes(t)).slice(0, 300)
        const elegidoC = (clientes || []).find(c => String(c.id) === String(clienteId))
        return (
          <>
            <div className={'crm' + (pc ? ' pc' : '')} style={{ minHeight: 0, paddingBottom: 0 }}>
              <div className="card">
                <div className="cap" style={{ marginBottom: 6 }}>🛍️ Cliente a probar</div>
                <input value={busqC} onChange={e => setBusqC(e.target.value)} placeholder="🔎 Buscar cliente por nombre o teléfono" aria-label="Buscar cliente" />
                <select value={clienteId} onChange={e => setClienteId(e.target.value)} aria-label="Cliente a probar">
                  <option value="">{clientes ? '— Elige un cliente —' : 'Cargando clientes…'}</option>
                  {lista.map(c => <option key={c.id} value={c.id}>{nom(c)}</option>)}
                </select>
                <div className="mut" style={{ fontSize: 12 }}>⚠️ Los pedidos que hagas aquí quedan registrados a nombre de este cliente y avisan a su vendedor y a Gerencia.</div>
              </div>
            </div>
            {elegidoC && <CRMCliente key={elegidoC.id} cliente={elegidoC} vistaPrueba pc={pc} />}
          </>
        )
      })()}
    </div>
  )
}

// Si algo falla al dibujar el CRM, muestra el error en pantalla en lugar de dejarla en blanco
class ErrorCRM extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(e) { console.error('CRM Ventas:', e) }
  render() {
    if (this.state.error) {
      const e = this.state.error
      return (
        <div className="crm">
          <Estilos />
          <div className="al bad">⚠️ El CRM tuvo un error al mostrarse: <b>{String((e && e.message) || e)}</b></div>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, maxHeight: 180, overflow: 'auto' }}>{String((e && e.stack) || '').split('\n').slice(0, 8).join('\n')}</pre>
          <button onClick={() => this.setState({ error: null })}>Reintentar</button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function CRMVentas(props) {
  return <ErrorCRM><CRMVentasInterno {...props} /></ErrorCRM>
}