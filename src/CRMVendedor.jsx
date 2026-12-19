import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from './supabase'
import CRMPlanilla from './CRMPlanilla'
import CRMCatalogo, { precioLista, nombreLista } from './CRMCatalogo'
import { BarrasVAzul } from './CRMGrafica'
import CRMMapaVentas from './CRMMapaVentas'
import CRMRutaDia from './CRMRutaDia'
import CRMPortafolio from './CRMPortafolio'
import {
  Estilos, Hd, Seg, Hoja, Tag, Kp, Barras, BarrasV, FechaRapida, SelectorPeriodo, periodoInicial, etiquetaPeriodo, enPeriodo,
  M, F, hoyISO, diaDe, sumaDias, inicioMes, mesAnterior, nombreMes, mesCorto,
  etiquetaDia, fechaCorta, soloDigitos, linkWhatsApp,
  ETAPAS, TIPOS_AGENDA, EST_PEDIDO, EST_COT, DEPARTAMENTOS, MUNICIPIOS,
  WA_EMPRESA, linkWhatsAppNum, compartirTexto,
} from './crmComun'

// =========================================================
// PORTAL DEL VENDEDOR (pensado para el celular)
// Inicio · Clientes y Prospectos · Pedidos y Cotizaciones · Cartera · Agenda · Reportes
// Lee y escribe en las tablas crm_* y lee ventas / clientes / productos del ERP.
// Fase 3: catálogo en cuadrícula + listas de precio autorizadas por vendedor (crm_precios_producto, con crm_precios_vendedor como respaldo).
// Portafolio / catálogo para distribuidores: se abre desde Pedidos (📘 Portafolio) o desde Inicio.
// =========================================================

const TABS = [
  ['inicio', 'Inicio', '🏠'], ['clientes', 'Clientes', '👥'], ['pedidos', 'Pedidos', '📦'],
  ['cartera', 'Cartera', '💰'], ['agenda', 'Agenda', '📅'], ['rep', 'Reportes', '📊'],
]

const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente sin nombre'
const suma = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0)
const primerNombre = n => (n || '').split(' ')[0]
const pactadaTxt = v => v.comision_tipo === 'porcentaje' ? `${v.comision_porcentaje || 0} %` : `${M(v.comision_valor_fijo)} / kg`
const porHora = (a, b) => String(a.hora || '').localeCompare(String(b.hora || ''))

// Tipos de aviso que el vendedor puede activar o silenciar. El tipo se deduce del texto del aviso;
// lo que no encaja en ninguno (crédito asignado, metas, clientes asignados…) siempre se muestra.
const TIPOS_AVISO = [
  ['pedidos', '📦 Pedidos', 'Nuevos pedidos, confirmaciones y cambios de estado'],
  ['cotizaciones', '🧾 Cotizaciones', 'Cotizaciones aceptadas por tus clientes'],
  ['pagos', '💳 Pagos y comisiones', 'Pagos reportados por clientes y liquidaciones'],
  ['cobros', '⚠️ Cartera y cobros', 'Cartera vencida y recordatorios de cobro'],
]
const tipoAviso = t => {
  const s = String(t || '').toLowerCase()
  if (/cotizaci/.test(s)) return 'cotizaciones'
  if (/pago|liquid|comisi/.test(s)) return 'pagos'
  if (/pedido/.test(s)) return 'pedidos'
  if (/cartera|cobr|vencid/.test(s)) return 'cobros'
  return 'otros'
}

// Trae filas de a lotes de 100 ids (evita URLs demasiado largas)
async function enLotes(tabla, columna, ids, columnas) {
  const res = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase.from(tabla).select(columnas).in(columna, ids.slice(i, i + 100))
    if (data) res.push(...data)
  }
  return res
}

export default function CRMVendedor({ vendedor, vistaPrueba = false, pc = false }) {
  const [tab, setTab] = useState('inicio')
  const [sub, setSub] = useState({ c: 'cli', p: 'ped', r: null })
  const [D, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [hoja, setHoja] = useState(null)
  const [fh, setFh] = useState({})                 // campos de la hoja abierta
  const [form, setForm] = useState(null)           // pedido / cotización en edición
  const [nc, setNc] = useState(null)               // cliente nuevo en edición
  const [diaSel, setDiaSel] = useState(null)
  const [mesVista, setMesVista] = useState(inicioMes(hoyISO()))
  const [periodoP, setPeriodoP] = useState(periodoInicial())   // período de la planilla de comisiones
  const [itemsPV, setItemsPV] = useState({})       // items de venta por venta_id (kg y metas por producto)
  const [ocupado, setOcupado] = useState(false)

  const toast = m => { setAviso(m); setTimeout(() => setAviso(''), 2800) }
  const setF = (k, v) => setFh(s => ({ ...s, [k]: v }))
  const abrir = (h, defaults = {}) => { setFh(defaults); setHoja(h) }
  const cerrar = () => setHoja(null)
  const ir = t => { setTab(t); setHoja(null); window.scrollTo(0, 0) }

  // ---------------------------------------------------------
  // Carga de datos
  // ---------------------------------------------------------
  const cargar = useCallback(async () => {
    const hoy = hoyISO(), mes = inicioMes(hoy), vid = vendedor.id
    const fallos = []
    const q = async (nombre, p) => {
      const r = await p
      if (r.error) { fallos.push(`${nombre}: ${r.error.message}`); return [] }
      return r.data || []
    }
    const [ventas, clientesProp, prospectos, agenda, cotizaciones, pedidos, gestiones, actividad, metas, metasProd, notifs, productos, liq, precios, preciosProd] = await Promise.all([
      q('ventas', supabase.from('ventas')
        .select('id,folio,cliente_id,cliente_nombre,total,estado,estado_pago,tipo,creado_en,fecha_vencimiento,comision_valor,comision_porcentaje')
        .eq('vendedor', vendedor.nombre).order('creado_en', { ascending: false }).limit(1000)),
      q('clientes', supabase.from('clientes').select('*').eq('vendedor_id', vid)),
      q('crm_prospectos', supabase.from('crm_prospectos').select('*').eq('vendedor_id', vid).order('creado_en', { ascending: false })),
      q('crm_agenda', supabase.from('crm_agenda').select('*').eq('vendedor_id', vid).gte('fecha', sumaDias(hoy, -60)).order('fecha')),
      q('crm_cotizaciones', supabase.from('crm_cotizaciones').select('*, crm_cotizacion_items(*)').eq('vendedor_id', vid).order('creado_en', { ascending: false }).limit(100)),
      q('vista_crm_pedidos', supabase.from('vista_crm_pedidos').select('*').eq('vendedor_id', vid).order('creado_en', { ascending: false }).limit(100)),
      q('crm_gestiones_cartera', supabase.from('crm_gestiones_cartera').select('*').eq('vendedor_id', vid).order('creado_en', { ascending: false }).limit(200)),
      q('crm_actividad', supabase.from('crm_actividad').select('*').eq('vendedor_id', vid).order('creado_en', { ascending: false }).limit(100)),
      q('crm_metas', supabase.from('crm_metas').select('*').eq('vendedor_id', vid).eq('periodo', mes)),
      q('crm_metas_producto', supabase.from('crm_metas_producto').select('*').eq('vendedor_id', vid).eq('periodo', mes)),
      q('crm_notificaciones', supabase.from('crm_notificaciones').select('*').eq('para', 'vendedor').eq('vendedor_id', vid).order('creado_en', { ascending: false }).limit(30)),
      // select('*') para traer foto_url, familia y todas las listas de precio (precio_kg, precio2…precio5)
      q('productos', supabase.from('productos').select('*').eq('tipo_inventario', 'producto_terminado').order('nombre')),
      q('crm_liquidacion_items', supabase.from('crm_liquidacion_items').select('venta_id').eq('vendedor_id', vid)),
      q('crm_precios_vendedor', supabase.from('crm_precios_vendedor').select('lista').eq('vendedor_id', String(vid))),
      q('crm_precios_producto', supabase.from('crm_precios_producto').select('producto_id,lista').eq('vendedor_id', String(vid)).limit(5000)),
    ])

    // Preferencias de avisos (sin fila o sin tabla = recibe todos)
    const rp = await supabase.from('crm_prefs_avisos').select('*').eq('vendedor_id', String(vid)).limit(1)
    const pr0 = (!rp.error && rp.data && rp.data[0]) || {}
    const prefs = {}
    TIPOS_AVISO.forEach(([k]) => { prefs[k] = pr0[k] !== false })

    // Clientes del vendedor: solo los que Gerencia o él mismo le asignaron (clientes.vendedor_id)
    const clientes = clientesProp

    // Listas de precio autorizadas por Gerencia; sin filas = solo la lista 1
    const permitidas = [...new Set(precios.map(r => Number(r.lista)))].filter(n => n >= 1 && n <= 5).sort((a, b) => a - b)
    // Precios autorizados por producto (crm_precios_producto). Sin filas = se usan las listas generales del vendedor.
    const permGlobal = permitidas.length ? permitidas : [1]
    const porProducto = preciosProd.length > 0
    const permProd = {}
    preciosProd.forEach(r => { (permProd[String(r.producto_id)] = permProd[String(r.producto_id)] || []).push(Number(r.lista)) })
    Object.values(permProd).forEach(a => a.sort((x, y) => x - y))
    const union = [...new Set(porProducto ? Object.values(permProd).flat() : permGlobal)].filter(n => n >= 1 && n <= 5).sort((a, b) => a - b)

    // Cartera: facturas a crédito sin pagar del todo, con su saldo en vivo (total - ingresos)
    const abiertas = ventas.filter(v => v.tipo === 'venta' && v.estado === 'credito' && v.estado_pago !== 'Pagada')
    const ing = await enLotes('ingresos', 'venta_id', abiertas.map(v => v.id), 'venta_id,monto')
    const pagado = {}
    ing.forEach(i => { pagado[i.venta_id] = (pagado[i.venta_id] || 0) + Number(i.monto || 0) })
    const saldoPorVenta = {}
    abiertas.forEach(v => { saldoPorVenta[v.id] = Math.max(0, Number(v.total || 0) - (pagado[v.id] || 0)) })

    setD({
      hoy, mes, ventas, clientes, prospectos, agenda, cotizaciones, pedidos, gestiones, actividad,
      meta: metas[0] || null, metasProd, notifs,
      productos: productos.filter(p => p.activo !== false),
      permitidas: union.length ? union : [1], permGlobal, porProducto, permProd,
      liquidadas: new Set(liq.map(l => l.venta_id)), prefs,
      abiertas, saldoPorVenta, fallos,
    })
  }, [vendedor.id, vendedor.nombre])

  useEffect(() => { setD(null); cargar() }, [cargar])

  // Items de las facturas (kg por factura y metas por producto), solo cuando se necesitan
  useEffect(() => {
    if (!D || tab !== 'rep' || !['ventas', 'pagos'].includes(sub.r)) return
    const ids = D.ventas
      .filter(v => v.tipo === 'venta' && v.estado !== 'anulado' &&
        (sub.r === 'pagos' ? enPeriodo(v.creado_en, periodoP) : diaDe(v.creado_en) >= D.mes))
      .map(v => v.id).filter(id => !(id in itemsPV))
    if (!ids.length) return
    let vivo = true
    enLotes('venta_items', 'venta_id', ids, 'venta_id,producto_id,cantidad').then(rows => {
      if (!vivo) return
      setItemsPV(prev => {
        const n = { ...prev }
        ids.forEach(id => { n[id] = [] })
        rows.forEach(r => { if (n[r.venta_id]) n[r.venta_id].push(r) })
        return n
      })
    })
    return () => { vivo = false }
  }, [D, tab, sub.r, periodoP, itemsPV])

  // ---------------------------------------------------------
  // Cálculos derivados
  // ---------------------------------------------------------
  const X = useMemo(() => {
    if (!D) return null
    const { hoy, mes, ventas, clientes, saldoPorVenta, abiertas } = D
    const factMes = ventas.filter(v => v.tipo === 'venta' && v.estado !== 'anulado' && diaDe(v.creado_en) >= mes)
    const vendido = suma(factMes, v => v.total)
    const metaVal = Number(D.meta?.meta_ventas) > 0 ? Number(D.meta.meta_ventas) : Number(vendedor.meta_mensual || 0)
    const info = {}
    clientes.forEach(c => { info[c.id] = { cart: 0, venc: 0, mes: 0, ult: null } })
    ventas.forEach(v => {
      const i = info[v.cliente_id]
      if (!i || v.tipo !== 'venta' || v.estado === 'anulado') return
      if (diaDe(v.creado_en) >= mes) i.mes += Number(v.total || 0)
      if (!i.ult || v.creado_en > i.ult) i.ult = v.creado_en
    })
    abiertas.forEach(v => {
      const i = info[v.cliente_id]; const s = saldoPorVenta[v.id] || 0
      if (!i) return
      i.cart += s
      if (v.fecha_vencimiento && String(v.fecha_vencimiento).slice(0, 10) < hoy && s > 0) i.venc += s
    })
    const cartTotal = suma(abiertas, v => saldoPorVenta[v.id])
    const nVenc = clientes.filter(c => info[c.id].venc > 0).length
    const porAprobar = D.pedidos.filter(p => p.estado_calculado === 'por_aprobar').length
    return { factMes, vendido, metaVal, info, cartTotal, nVenc, porAprobar }
  }, [D, vendedor.meta_mensual])

  // ---------------------------------------------------------
  // Utilidades de escritura
  // ---------------------------------------------------------
  const act = async (texto, ref = {}) => {
    await supabase.from('crm_actividad').insert({
      vendedor_id: vendedor.id, cliente_id: ref.cliente_id || null, prospecto_id: ref.prospecto_id || null,
      titulo: ref.titulo || null, texto,
    })
  }
  const notifGer = async texto => {
    await supabase.from('crm_notificaciones').insert({ para: 'gerencia', vendedor_id: vendedor.id, texto })
  }
  const fallo = (e, ctx) => { toast(`Error${ctx ? ' (' + ctx + ')' : ''}: ${e.message}`); setOcupado(false) }

  // ---------------------------------------------------------
  // Acciones
  // ---------------------------------------------------------
  const guardarProspecto = async () => {
    const nombre = (fh.nombre || '').trim()
    if (!nombre) return toast('El nombre del negocio es obligatorio')
    setOcupado(true)
    const manana = sumaDias(D.hoy, 1)
    const { data, error } = await supabase.from('crm_prospectos').insert({
      vendedor_id: vendedor.id, nombre, contacto: fh.contacto || null, telefono: fh.telefono || null,
      origen: fh.origen || 'Referido', etapa: 'nuevo', proxima_accion: manana,
    }).select().single()
    if (error) return fallo(error)
    await supabase.from('crm_agenda').insert({
      vendedor_id: vendedor.id, fecha: manana, hora: '09:00', tipo: 'llamada', prospecto_id: data.id, titulo: nombre,
    })
    await act('Prospecto creado', { prospecto_id: data.id, titulo: nombre })
    await cargar(); setOcupado(false); cerrar()
    setTab('clientes'); setSub(s => ({ ...s, c: 'pro' }))
    toast('Prospecto creado. Primera llamada agendada para mañana')
  }

  const avanzarEtapa = async p => {
    const i = ETAPAS.findIndex(e => e.id === p.etapa)
    const sig = ETAPAS[Math.min(ETAPAS.length - 1, i + 1)].id
    const { error } = await supabase.from('crm_prospectos').update({ etapa: sig, actualizado_en: new Date().toISOString() }).eq('id', p.id)
    if (error) return fallo(error)
    await act(`Avanzó a ${ETAPAS.find(e => e.id === sig).t}`, { prospecto_id: p.id, titulo: p.nombre })
    await cargar(); setHoja({ k: 'ficha', t: 'p', id: p.id })
  }

  const guardarSeguimiento = async p => {
    const fecha = fh.fecha || sumaDias(D.hoy, 1)
    setOcupado(true)
    await supabase.from('crm_prospectos').update({ proxima_accion: fecha, actualizado_en: new Date().toISOString() }).eq('id', p.id)
    await supabase.from('crm_agenda').insert({ vendedor_id: vendedor.id, fecha, hora: '10:00', tipo: 'seguimiento', prospecto_id: p.id, titulo: p.nombre })
    await act(fh.nota || 'Seguimiento', { prospecto_id: p.id, titulo: p.nombre })
    await cargar(); setOcupado(false); cerrar()
    toast('Seguimiento agendado para ' + etiquetaDia(fecha).toLowerCase())
  }

  const perderProspecto = async p => {
    const motivo = fh.motivo || 'Precio'
    setOcupado(true)
    const { error } = await supabase.from('crm_prospectos').update({ etapa: 'perdido', motivo_perdida: motivo, actualizado_en: new Date().toISOString() }).eq('id', p.id)
    if (error) return fallo(error)
    await act('Perdido: ' + motivo, { prospecto_id: p.id, titulo: p.nombre })
    await cargar(); setOcupado(false); cerrar(); toast('Motivo guardado')
  }

  const guardarNota = async ref => {
    if (!(fh.nota || '').trim()) return toast('Escribe la nota')
    await act(fh.nota.trim(), ref)
    await cargar(); cerrar(); toast('Nota guardada')
  }

  const llamar = async (tel, ref) => {
    act('Llamada realizada', ref)
    window.location.href = 'tel:' + soloDigitos(tel)
  }

  const abrirNuevoCliente = (pre = {}) => {
    setNc({
      empresa: pre.empresa || '', telefono: pre.telefono || '', encargado: pre.encargado || '',
      departamento: 'Antioquia', municipio: '', cedula_nit: '', cumpleanos: '', direccion: '',
      informacion_adicional: '', prospecto_id: pre.prospecto_id || null,
    })
    setHoja(null); setTab('ncli'); window.scrollTo(0, 0)
  }

  const guardarCliente = async () => {
    const g = k => (nc[k] || '').trim()
    if (!g('empresa')) return toast('El nombre / empresa es obligatorio')
    if (!g('telefono')) return toast('El teléfono es obligatorio')
    if (!g('departamento') || !g('municipio')) return toast('El departamento y el municipio son obligatorios')
    setOcupado(true)
    const { data, error } = await supabase.from('clientes').insert({
      tipo_cliente: 'registrado', nombre: g('empresa'), empresa: g('empresa'), telefono: g('telefono'), encargado: g('encargado') || null,
      departamento: g('departamento'), municipio: g('municipio'), cedula_nit: g('cedula_nit') || null,
      cumpleanos: g('cumpleanos') || null, direccion: g('direccion') || null,
      informacion_adicional: g('informacion_adicional') || null, vendedor_id: vendedor.id,
    }).select().single()
    if (error) return fallo(error, 'cliente')
    if (nc.prospecto_id) {
      await supabase.from('crm_prospectos').update({ etapa: 'ganado', cliente_id: data.id, actualizado_en: new Date().toISOString() }).eq('id', nc.prospecto_id)
      // las cotizaciones que le habían hecho como prospecto pasan a ser del cliente
      await supabase.from('crm_cotizaciones').update({ cliente_id: data.id }).eq('prospecto_id', nc.prospecto_id)
      await act('Prospecto ganado: ahora es cliente', { cliente_id: data.id, prospecto_id: nc.prospecto_id, titulo: g('empresa') })
    } else {
      await act('Cliente creado', { cliente_id: data.id, titulo: g('empresa') })
    }
    await notifGer(`Cliente nuevo de ${vendedor.nombre}: ${g('empresa')}. Falta asignarle el crédito`)
    await cargar(); setOcupado(false); setNc(null)
    setTab('clientes'); setSub(s => ({ ...s, c: 'cli' }))
    toast('Cliente guardado. Gerencia le asignará el crédito')
  }

  // ----- pedido / cotización -----
  const prod = id => D.productos.find(p => String(p.id) === String(id))
  // Listas de precio que Gerencia autorizó a este vendedor para un producto (sin regla: solo la lista 1)
  const permDe = id => D.porProducto ? (D.permProd[String(id)] || [1]) : D.permGlobal

  // Textos del pedido para WhatsApp: uno para el cliente y otro para la empresa
  const lineasPedido = items => items.map(i => `• ${i.nombre_producto}: ${i.cantidad} ${i.unidad || 'kg'}`).join('\n')
  const textoPedido = (c, numero, items, total, entrega) =>
    `Hola ${c.encargado || nomC(c)}, te confirmo tu pedido #${numero} de Ahumados M&Y:\n` +
    lineasPedido(items) + `\nTotal: ${M(total)}` + (entrega ? `\nEntrega: ${fechaCorta(entrega)}` : '') + '\n¡Gracias por tu compra!'
  const textoPedidoEmpresa = (c, numero, items, total, entrega, obs) =>
    `🧾 NUEVO PEDIDO #${numero}\nVendedor: ${vendedor.nombre}\nCliente: ${nomC(c)}${c.telefono ? ' · ' + c.telefono : ''}` +
    (c.direccion ? `\nDirección: ${c.direccion}` : '') + '\n' + lineasPedido(items) +
    `\nTotal: ${M(total)}` + (entrega ? `\nEntrega: ${fechaCorta(entrega)}` : '') + (obs ? `\nObservaciones: ${obs}` : '')

  // Botones para enviar el pedido: al cliente, a la empresa (2 números) o a un grupo (menú de compartir)
  const opcionesWA = (tel, tCliente, tEmpresa) => (
    <>
      {tel && <button className="pri full" onClick={() => window.open(linkWhatsApp(tel, tCliente), '_blank')}>📲 Enviar al cliente</button>}
      {WA_EMPRESA.map(([t, n]) => (
        <button key={n} className="full" onClick={() => window.open(linkWhatsAppNum(n, tEmpresa), '_blank')}>🏢 Enviar a la empresa · {t}</button>
      ))}
      <button className="full" onClick={async () => {
        const r = await compartirTexto(tEmpresa)
        if (r === 'copiado') toast('Pedido copiado: pégalo en el grupo de pedidos')
        else if (r === 'error') toast('No se pudo compartir')
      }}>👥 Enviar al grupo de pedidos</button>
    </>
  )

  const abrirForm = (k, quien) => {
    const primero = D.clientes[0]
    setForm({
      k, quien: quien || (primero ? { t: 'c', id: primero.id } : null),
      lineas: [], lista: D.permitidas[0] || 1,
      descuento: 0, entrega: sumaDias(D.hoy, 1), obs: '',
    })
    setHoja(null); setTab('form'); window.scrollTo(0, 0)
  }

  // Cada línea lleva su lista de precio; el precio sale del producto según esa lista
  const totForm = () => {
    const s = form.lineas.reduce((a, l) => a + precioLista(prod(l.producto_id), l.lista) * Number(l.cantidad || 0), 0)
    const d = form.k === 'cot' ? s * (Number(form.descuento) || 0) / 100 : 0
    return [s, d, s - d]
  }

  const enviarForm = async () => {
    const [s, d, t] = totForm()
    const lineas = form.lineas.filter(l => prod(l.producto_id) && Number(l.cantidad) > 0)
    if (!form.quien) return toast('Elige un cliente')
    if (!lineas.length) return toast('Agrega al menos un producto')
    // Solo se pueden usar las listas autorizadas por Gerencia y productos con precio en esa lista
    const noAutorizada = lineas.find(l => !permDe(l.producto_id).includes(Number(l.lista)))
    if (noAutorizada) return toast(`${nombreLista(noAutorizada.lista)} no está autorizada para ti en ${prod(noAutorizada.producto_id).nombre}. Cambia la lista de esa línea`)
    const sinPrecio = lineas.find(l => !(precioLista(prod(l.producto_id), l.lista) > 0))
    if (sinPrecio) return toast(`${prod(sinPrecio.producto_id).nombre} no tiene precio en ${nombreLista(sinPrecio.lista)}`)
    const esC = form.quien.t === 'c'
    const c = esC ? D.clientes.find(x => x.id === form.quien.id) : null
    const pr = !esC ? D.prospectos.find(x => x.id === form.quien.id) : null
    if (form.k === 'ped' && !c) return toast('Para tomar un pedido el cliente debe estar registrado')
    const nombre = c ? nomC(c) : pr?.nombre
    const items = lineas.map(l => {
      const p = prod(l.producto_id), cant = Number(l.cantidad), pu = precioLista(p, l.lista)
      return { producto_id: p.id, nombre_producto: p.nombre, cantidad: cant, unidad: p.unidad || 'kg', precio_unitario: pu, subtotal: pu * cant, lista_precio: Number(l.lista) || 1 }
    })
    setOcupado(true)

    if (form.k === 'cot') {
      const { data: cot, error } = await supabase.from('crm_cotizaciones').insert({
        vendedor_id: vendedor.id, cliente_id: c?.id || null, prospecto_id: pr?.id || null, cliente_nombre: nombre,
        estado: 'enviada', subtotal: s, descuento: d, iva: 0, total: t, vigencia_hasta: sumaDias(D.hoy, 8),
      }).select().single()
      if (error) return fallo(error, 'cotización')
      const { error: e2 } = await supabase.from('crm_cotizacion_items').insert(items.map(i => ({ ...i, cotizacion_id: cot.id })))
      if (e2) return fallo(e2, 'ítems')
      if (pr && ['nuevo', 'contactado'].includes(pr.etapa)) {
        await supabase.from('crm_prospectos').update({ etapa: 'cotizado', actualizado_en: new Date().toISOString() }).eq('id', pr.id)
      }
      await act(`Cotización #${cot.numero} enviada por ${M(t)}`, { cliente_id: c?.id, prospecto_id: pr?.id, titulo: nombre })
      await cargar(); setOcupado(false); setForm(null)
      setTab('pedidos'); setSub(x => ({ ...x, p: 'cot' }))
      const texto = `Hola ${c?.encargado || pr?.contacto || nombre}, te comparto la cotización #${cot.numero} de Ahumados M&Y:\n` +
        items.map(i => `• ${i.nombre_producto}: ${i.cantidad} ${i.unidad} — ${M(i.subtotal)}`).join('\n') +
        `\nTotal: ${M(t)}. Vigente hasta el ${fechaCorta(sumaDias(D.hoy, 8))}.`
      abrir({ k: 'cotOk', numero: cot.numero, url: linkWhatsApp(c?.telefono || pr?.telefono, texto) })
      return
    }

    // La forma de pago no la define el vendedor. Todo pedido nuevo espera la confirmación de Gerencia.
    const requiere = true
    // Modificar un pedido que aún no está confirmado
    if (form.editId) {
      const { data: upd, error: eu } = await supabase.from('crm_pedidos').update({
        cliente_id: c.id, cliente_nombre: nombre, total: t, fecha_entrega: form.entrega || null, observaciones: form.obs || null,
      }).eq('id', form.editId).is('aprobado_en', null).is('venta_id', null).select()
      if (eu) return fallo(eu, 'pedido')
      if (!upd.length) { setOcupado(false); setForm(null); await cargar(); setTab('pedidos'); return toast('Este pedido ya fue confirmado y no se puede modificar') }
      await supabase.from('crm_pedido_items').delete().eq('pedido_id', form.editId)
      const { error: ei } = await supabase.from('crm_pedido_items').insert(items.map(i => ({ ...i, pedido_id: form.editId })))
      if (ei) return fallo(ei, 'ítems')
      await notifGer(`${vendedor.nombre} modificó el pedido #${form.editNumero} de ${nombre} (${M(t)})`)
      await act(`Pedido #${form.editNumero} modificado (${M(t)})`, { cliente_id: c.id, titulo: nombre })
      await cargar(); setOcupado(false); setForm(null); setTab('pedidos'); setSub(x => ({ ...x, p: 'ped' }))
      return toast('Pedido modificado')
    }
    const { data: ped, error } = await supabase.from('crm_pedidos').insert({
      vendedor_id: vendedor.id, cliente_id: c.id, cliente_nombre: nombre, total: t,
      fecha_entrega: form.entrega || null, observaciones: form.obs || null, requiere_aprobacion: requiere,
    }).select().single()
    if (error) return fallo(error, 'pedido')
    const { error: e2 } = await supabase.from('crm_pedido_items').insert(items.map(i => ({ ...i, pedido_id: ped.id })))
    if (e2) return fallo(e2, 'ítems')
    await notifGer(`Nuevo pedido #${ped.numero} de ${nombre} por ${M(t)}: espera tu confirmación${X.info[c.id]?.venc > 0 ? ' (cliente con cartera vencida)' : ''}`)
    await act(`Pedido #${ped.numero} tomado por ${M(t)}`, { cliente_id: c.id, titulo: nombre })
    await cargar(); setOcupado(false); setForm(null)
    setTab('pedidos'); setSub(x => ({ ...x, p: 'ped' }))
    abrir({ k: 'pedOk', numero: ped.numero, tel: c.telefono, tCliente: textoPedido(c, ped.numero, items, t, form.entrega), tEmpresa: textoPedidoEmpresa(c, ped.numero, items, t, form.entrega, form.obs) })
  }

  const cotAPedido = async cot => {
    // Si la cotización se hizo cuando era prospecto y ya lo pasaste a cliente, se toma el cliente de ese prospecto
    let cid = cot.cliente_id
    if (!cid && cot.prospecto_id) {
      const pr = D.prospectos.find(x => x.id === cot.prospecto_id)
      if (pr?.cliente_id) {
        cid = pr.cliente_id
        await supabase.from('crm_cotizaciones').update({ cliente_id: cid }).eq('id', cot.id)
      }
    }
    if (!cid) return toast('Primero pasa el prospecto a cliente (🎉 Ganado) para convertirla en pedido')
    setOcupado(true)
    const { data: ped, error } = await supabase.from('crm_pedidos').insert({
      vendedor_id: vendedor.id, cliente_id: cid, cliente_nombre: cot.cliente_nombre, cotizacion_id: cot.id,
      total: cot.total, fecha_entrega: sumaDias(D.hoy, 1), requiere_aprobacion: true,
    }).select().single()
    if (error) return fallo(error, 'pedido')
    const items = (cot.crm_cotizacion_items || []).map(i => ({
      pedido_id: ped.id, producto_id: i.producto_id, nombre_producto: i.nombre_producto, cantidad: i.cantidad,
      unidad: i.unidad, precio_unitario: i.precio_unitario, subtotal: i.subtotal, lista_precio: i.lista_precio || 1,
    }))
    if (items.length) await supabase.from('crm_pedido_items').insert(items)
    await supabase.from('crm_cotizaciones').update({ estado: 'aceptada' }).eq('id', cot.id)
    await notifGer(`Nuevo pedido #${ped.numero} de ${cot.cliente_nombre} (desde cotización #${cot.numero}): espera tu confirmación`)
    await act(`Cotización #${cot.numero} convertida en pedido #${ped.numero}`, { cliente_id: cid, titulo: cot.cliente_nombre })
    await cargar(); setOcupado(false); setSub(x => ({ ...x, p: 'ped' }))
    toast('Cotización convertida en pedido')
  }

  const abrirEditarPedido = (p, items) => {
    const lineas = items.map(i => ({ producto_id: i.producto_id, cantidad: String(i.cantidad), lista: Number(i.lista_precio) || 1 }))
    setForm({
      k: 'ped', quien: { t: 'c', id: p.cliente_id }, editId: p.id, editNumero: p.numero,
      lineas, lista: lineas[0]?.lista || D.permitidas[0] || 1,
      descuento: 0, entrega: p.fecha_entrega || sumaDias(D.hoy, 1), obs: p.observaciones || '',
    })
    setHoja(null); setTab('form'); window.scrollTo(0, 0)
  }

  const eliminarPedido = async p => {
    setOcupado(true)
    const { data, error } = await supabase.from('crm_pedidos').delete().eq('id', p.id).is('aprobado_en', null).is('venta_id', null).select()
    if (error) return fallo(error)
    if (!data.length) { setOcupado(false); cerrar(); await cargar(); return toast('Este pedido ya fue confirmado y no se puede eliminar') }
    await notifGer(`${vendedor.nombre} eliminó el pedido #${p.numero} de ${p.cliente_nombre}`)
    await act(`Pedido #${p.numero} eliminado`, { cliente_id: p.cliente_id, titulo: p.cliente_nombre })
    await cargar(); setOcupado(false); cerrar(); toast('Pedido eliminado')
  }

  const verPedido = async p => {
    const { data } = await supabase.from('crm_pedido_items').select('*').eq('pedido_id', p.id)
    abrir({ k: 'pedDet', p, items: data || [] })
  }

  // ----- cartera -----
  const guardarGestion = async c => {
    const fecha = fh.fecha || sumaDias(D.hoy, 4)
    if (!(fh.resultado || '').trim()) return toast('Cuenta qué pasó en la gestión')
    setOcupado(true)
    const { error } = await supabase.from('crm_gestiones_cartera').insert({
      vendedor_id: vendedor.id, cliente_id: c.id, tipo: fh.tipo || 'llamada', resultado: fh.resultado.trim(), fecha_promesa: fecha,
    })
    if (error) return fallo(error)
    await supabase.from('crm_agenda').insert({ vendedor_id: vendedor.id, fecha, hora: '14:00', tipo: 'cobro', cliente_id: c.id, titulo: nomC(c) })
    await act('Gestión de cobro: ' + fh.resultado.trim(), { cliente_id: c.id, titulo: nomC(c) })
    await cargar(); setOcupado(false); cerrar()
    toast('Cobro agendado para ' + etiquetaDia(fecha).toLowerCase())
  }

  const recordarWhatsApp = c => {
    const texto = `Hola ${c.encargado || nomC(c)}, te escribo de Ahumados M&Y para recordarte el saldo pendiente de ${M(X.info[c.id]?.cart)}. ¡Gracias por tu pago!`
    window.open(linkWhatsApp(c.telefono, texto), '_blank')
    act('Recordatorio de pago por WhatsApp', { cliente_id: c.id, titulo: nomC(c) })
  }

  // ----- agenda -----
  const abrirEvento = (pre = {}) => {
    const w = pre.w || 'c'
    abrir({ k: 'evento' }, {
      tipo: pre.tipo || 'visita', w, quien: pre.quien || '', fecha: pre.fecha || sumaDias(D.hoy, 1), hora: '10:00',
    })
  }
  const guardarEvento = async () => {
    const esC = fh.w === 'c'
    const lista = esC ? D.clientes : D.prospectos
    const id = fh.quien || lista[0]?.id
    const o = lista.find(x => x.id === id)
    if (!o) return toast(esC ? 'No tienes clientes todavía' : 'No tienes prospectos todavía')
    setOcupado(true)
    const { error } = await supabase.from('crm_agenda').insert({
      vendedor_id: vendedor.id, fecha: fh.fecha, hora: fh.hora || '10:00', tipo: fh.tipo,
      cliente_id: esC ? o.id : null, prospecto_id: esC ? null : o.id, titulo: esC ? nomC(o) : o.nombre,
    })
    if (error) return fallo(error)
    await cargar(); setOcupado(false); cerrar(); setTab('agenda'); setDiaSel(null)
    toast('Agendado para ' + etiquetaDia(fh.fecha).toLowerCase())
  }
  const marcarHecho = async (ev, resultado = 'Hecho') => {
    await supabase.from('crm_agenda').update({ hecho: true, hecho_en: new Date().toISOString(), notas: resultado }).eq('id', ev.id)
    await act(`${TIPOS_AGENDA[ev.tipo]}: ${resultado}`, { cliente_id: ev.cliente_id, prospecto_id: ev.prospecto_id, titulo: ev.titulo })
    await cargar()
  }
  const guardarCheckin = async ev => {
    setOcupado(true)
    let pos = null
    try {
      pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 8000 }))
    } catch (e) { /* sin permiso o sin GPS: se guarda igual, sin ubicación */ }
    const ahora = new Date().toISOString()
    await supabase.from('crm_agenda').update({
      hecho: true, hecho_en: ahora, checkin_en: ahora, notas: fh.resultado || 'Pedido tomado',
      checkin_lat: pos ? pos.coords.latitude : null, checkin_lng: pos ? pos.coords.longitude : null,
    }).eq('id', ev.id)
    await act(`${TIPOS_AGENDA[ev.tipo]}: ${fh.resultado || 'Pedido tomado'}`, { cliente_id: ev.cliente_id, prospecto_id: ev.prospecto_id, titulo: ev.titulo })
    await cargar(); setOcupado(false); cerrar()
    toast(pos ? 'Visita guardada con tu ubicación' : 'Visita guardada (sin ubicación: no diste permiso al GPS)')
  }

  // ----- meta y avisos -----
  const guardarMeta = async () => {
    const valor = Number(fh.meta)
    if (!(valor > 0)) return toast('Escribe un valor mayor que cero')
    setOcupado(true)
    const { error } = await supabase.from('crm_metas').upsert({
      vendedor_id: vendedor.id, periodo: D.mes, meta_ventas: valor, definida_por: 'vendedor', actualizado_en: new Date().toISOString(),
    }, { onConflict: 'vendedor_id,periodo' })
    if (error) return fallo(error)
    await notifGer(`${vendedor.nombre} cambió su meta a ${M(valor)}`)
    await cargar(); setOcupado(false); cerrar(); toast('Meta actualizada')
  }
  const visibles = d => d.notifs.filter(n => d.prefs[tipoAviso(n.texto)] !== false)
  const guardarPref = async (k, v) => {
    const nuevo = { ...D.prefs, [k]: v }
    setD(d => ({ ...d, prefs: nuevo }))
    const { error } = await supabase.from('crm_prefs_avisos').upsert(
      { vendedor_id: String(vendedor.id), ...nuevo, actualizado_en: new Date().toISOString() }, { onConflict: 'vendedor_id' })
    if (error) { setD(d => ({ ...d, prefs: D.prefs })); toast(`No pude guardar: ${error.message}. ¿Ya corriste crm_fase5.sql?`) }
  }
  const abrirAvisos = async () => {
    abrir({ k: 'avisos' })
    const ids = visibles(D).filter(n => !n.leida).map(n => n.id)
    if (ids.length) {
      await supabase.from('crm_notificaciones').update({ leida: true }).in('id', ids)
      setD(d => ({ ...d, notifs: d.notifs.map(n => ids.includes(n.id) ? { ...n, leida: true } : n) }))
    }
  }

  // =========================================================
  // VISTAS
  // =========================================================
  if (!D || !X) return <div className="crm"><Estilos /><p className="mut" style={{ padding: 20 }}>Cargando tu portal…</p></div>

  const sinLeer = visibles(D).filter(n => !n.leida).length
  const fr = vendedor.tipo === 'freelance'

  const trk = estado => {
    const i = estado === 'por_aprobar' ? -1 : estado.startsWith('entregado') ? 2 : estado === 'despachado' ? 1 : 0
    const w = estado === 'entregado_pendiente'
    return (
      <div className="trk">
        {['Confirmado', 'Despachado', 'Entregado'].map((s, k) => (
          <div key={s} className={k <= i ? (k === 2 && w ? 'w' : 'd') : ''}><i />{s}</div>
        ))}
      </div>
    )
  }

  // ---------- INICIO ----------
  const vistaInicio = () => {
    const p = X.metaVal > 0 ? X.vendido / X.metaVal * 100 : 0
    const hoyEv = D.agenda.filter(e => e.fecha === D.hoy && !e.hecho).sort(porHora)
    const abiertas = D.cotizaciones.filter(c => c.estado === 'enviada').length
    return (
      <>
        <Hd t={`Hola, ${primerNombre(vendedor.nombre)} 👋`} />
        <div className="dos"><div>
        <div className="card">
          <div className="row"><span className="cap">🎯 Meta del mes</span><b>{X.metaVal > 0 ? M(X.metaVal) : 'Sin meta'}</b></div>
          {X.metaVal > 0 ? (
            <>
              <div className="big" style={{ marginTop: 6 }}>{F(p)}</div>
              <div className="bar"><i style={{ width: Math.min(100, p) + '%' }} /></div>
              <span className="ac">Te faltan {M(Math.max(0, X.metaVal - X.vendido))}</span> para llegar a tu meta
            </>
          ) : (
            <div className="mut" style={{ marginTop: 6 }}>{fr ? 'Define tu meta del mes para seguir tu avance.' : 'Gerencia aún no te asigna la meta de este mes.'}</div>
          )}
          <div className="mut" style={{ marginTop: 6 }}>{fr ? 'Tú defines esta meta y puedes cambiarla cuando quieras.' : 'Meta asignada por la empresa.'}</div>
          {fr && <button className="full" onClick={() => abrir({ k: 'meta' }, { meta: X.metaVal || '' })}>🎯 {X.metaVal > 0 ? 'Cambiar mi meta' : 'Definir mi meta'}</button>}
        </div>
        <div className="grid">
          <div className="card"><span className="cap">Vendido</span><b>{M(X.vendido)}</b></div>
          <div className="card"><span className="cap">Cartera clientes</span><b>{M(X.cartTotal)}</b></div>
          <div className="card"><span className="cap">Prospectos</span><b>{D.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa)).length}</b></div>
          <div className="card"><span className="cap">Cotizaciones abiertas</span><b>{abiertas}</b></div>
        </div>
        </div><div>
        <h2 style={{ marginTop: 0 }}>📌 Para hoy</h2>
        {X.nVenc > 0 && <div className="al bad">⚠️ <b>{X.nVenc} cliente{X.nVenc === 1 ? '' : 's'} con cartera vencida.</b> Cóbralos antes de tomar pedidos nuevos.</div>}
        {X.porAprobar > 0 && <div className="al">🕓 {X.porAprobar} pedido{X.porAprobar === 1 ? '' : 's'} esperando la confirmación de Gerencia.</div>}
        {hoyEv.map(e => (
          <div className="card row" key={e.id}><span><b>{e.hora}</b> · {e.titulo}</span><span className="tag">{TIPOS_AGENDA[e.tipo]}</span></div>
        ))}
        {!hoyEv.length && <p className="mut">No tienes pendientes en la agenda de hoy.</p>}
        <div className="acts">
          <button className="pri" onClick={() => abrirForm('ped')}>🛒 Nuevo pedido</button>
          <button className="pri" onClick={() => abrirForm('cot')}>🧾 Nueva cotización</button>
          <button onClick={() => abrir({ k: 'nuevoPro' }, { origen: 'Referido' })}>🌱 Nuevo prospecto</button>
          <button onClick={() => ir('agenda')}>📅 Ver agenda</button>
          <button onClick={() => ir('port')}>📘 Portafolio</button>
        </div>
        </div></div>
      </>
    )
  }

  // ---------- CLIENTES Y PROSPECTOS ----------
  const vistaClientes = () => {
    const pro = sub.c === 'pro'
    const activos = D.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa))
    return (
      <>
        <div className="row">
          <h1>👥 Clientes</h1>
          <button className="pri" onClick={() => pro ? abrir({ k: 'nuevoPro' }, { origen: 'Referido' }) : abrirNuevoCliente()}>➕ Nuevo</button>
        </div>
        <Seg value={sub.c} onChange={v => setSub(s => ({ ...s, c: v }))} opts={[['cli', '👥 Clientes'], ['pro', '🌱 Prospectos']]} />
        {pro ? (
          <>
            <div className="pipe">
              {ETAPAS.map(e => <div key={e.id}><b>{activos.filter(p => p.etapa === e.id).length}</b><span className="mut">{e.t}</span></div>)}
            </div>
            <div className="lista">
            {activos.map(p => (
              <div className="card" style={{ cursor: 'pointer' }} key={p.id} onClick={() => setHoja({ k: 'ficha', t: 'p', id: p.id })}>
                <div className="row"><b>{p.nombre}</b><span className="tag bl">{ETAPAS.find(e => e.id === p.etapa)?.t}</span></div>
                <div className="mut">{[p.contacto, p.origen].filter(Boolean).join(' · ')}{p.proxima_accion ? ' · seguimiento: ' : ''}{p.proxima_accion && <b>{etiquetaDia(p.proxima_accion)}</b>}</div>
              </div>
            ))}
            </div>
            {!activos.length && <p className="mut">Sin prospectos activos. Toca ➕ Nuevo para registrar el primero.</p>}
          </>
        ) : (
          <>
            <div className="lista">
            {D.clientes.map(c => {
              const i = X.info[c.id]
              return (
                <div className="card" style={{ cursor: 'pointer' }} key={c.id} onClick={() => setHoja({ k: 'ficha', t: 'c', id: c.id })}>
                  <div className="row"><b>{nomC(c)}</b>{i.venc > 0 ? <span className="tag bad">⚠️ Vencido</span> : <span className="tag ok">🟢 Al día</span>}</div>
                  <div className="mut">{[c.encargado, i.ult ? 'último pedido ' + fechaCorta(i.ult) : 'sin pedidos', 'mes ' + M(i.mes)].filter(Boolean).join(' · ')}</div>
                </div>
              )
            })}
            </div>
            {!D.clientes.length && <p className="mut">Todavía no tienes clientes. Toca ➕ Nuevo.</p>}
          </>
        )}
      </>
    )
  }

  const vistaNuevoCliente = () => {
    const s = (k, v) => setNc(x => ({ ...x, [k]: v }))
    return (
      <>
        <button onClick={() => { setNc(null); ir('clientes') }}>← Volver</button>
        <Hd t="👤 Nuevo cliente" />
        <datalist id="dl-mun">{MUNICIPIOS.map(m => <option key={m} value={m} />)}</datalist>
        <div className="card">
          <div className="cap" style={{ marginBottom: 6 }}>CAMPOS OBLIGATORIOS</div>
          <label>Empresa / nombre *</label>
          <input maxLength={100} value={nc.empresa} onChange={e => s('empresa', e.target.value)} placeholder="Ej. Restaurante El Asado" />
          <label>Teléfono *</label>
          <input inputMode="tel" value={nc.telefono} onChange={e => s('telefono', e.target.value)} placeholder="310 000 0000" />
          <label>Encargado</label>
          <input value={nc.encargado} onChange={e => s('encargado', e.target.value)} placeholder="Nombre de contacto" />
          <label>Departamento *</label>
          <select value={nc.departamento} onChange={e => s('departamento', e.target.value)}>
            {DEPARTAMENTOS.map(d => <option key={d}>{d}</option>)}
          </select>
          <label>Municipio *</label>
          <input list="dl-mun" value={nc.municipio} onChange={e => s('municipio', e.target.value)} placeholder="Ej. Medellín" />
        </div>
        <div className="card">
          <div className="cap" style={{ marginBottom: 6 }}>CAMPOS OPCIONALES</div>
          <label>Cédula / NIT</label>
          <input value={nc.cedula_nit} onChange={e => s('cedula_nit', e.target.value)} placeholder="Ej. 900123456-7" />
          <label>Cumpleaños</label>
          <input type="date" value={nc.cumpleanos} onChange={e => s('cumpleanos', e.target.value)} />
          <label>Dirección (en Medellín se escribe como Carrera 43A # 10-20)</label>
          <input value={nc.direccion} onChange={e => s('direccion', e.target.value)} placeholder="Ej. Carrera 43A # 10-20" />
          <label>Información adicional</label>
          <textarea rows={2} value={nc.informacion_adicional} onChange={e => s('informacion_adicional', e.target.value)} placeholder="Notas, preferencias, etc." />
        </div>
        {!fr && <div className="al">💳 El límite y los días de crédito los asigna Gerencia. El cliente queda a tu nombre.</div>}
        <button className="pri full" disabled={ocupado} onClick={guardarCliente}>💾 Guardar cliente</button>
      </>
    )
  }

  // ---------- PEDIDOS Y COTIZACIONES ----------
  const vistaPedidos = () => {
    const esPed = sub.p === 'ped'
    return (
      <>
        <div className="row">
          <h1>📦 Pedidos</h1>
          <span>
            <button onClick={() => ir('port')}>📘 Portafolio</button>{' '}
            <button className="pri" onClick={() => abrirForm(esPed ? 'ped' : 'cot')}>➕ Nuevo</button>
          </span>
        </div>
        <Seg value={sub.p} onChange={v => setSub(s => ({ ...s, p: v }))} opts={[['ped', '📦 Pedidos'], ['cot', '🧾 Cotizaciones']]} />
        {esPed ? (
          <>
            <div className="lista">
            {D.pedidos.map(p => {
              const e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
              return (
                <div className="card" key={p.id} style={{ cursor: 'pointer' }} onClick={() => verPedido(p)}>
                  <div className="row"><b>#{p.numero} · {p.cliente_nombre}</b><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
                  <div className="row mut"><span>{fechaCorta(p.creado_en)}</span><b style={{ color: 'var(--ink)' }}>{M(p.total)}</b></div>
                  {trk(p.estado_calculado)}
                </div>
              )
            })}
            </div>
            {!D.pedidos.length && <p className="mut">Aún no has tomado pedidos.</p>}
          </>
        ) : (
          <>
            <div className="lista">
            {D.cotizaciones.map(q => {
              const vencida = q.estado === 'enviada' && q.vigencia_hasta && q.vigencia_hasta < D.hoy
              const est = EST_COT[vencida ? 'vencida' : q.estado] || EST_COT.borrador
              return (
                <div className="card" key={q.id}>
                  <div className="row"><b>#{q.numero} · {q.cliente_nombre}</b><span className={'tag ' + est.c}>{est.t}</span></div>
                  <div className="row">
                    <b>{M(q.total)}</b>
                    {q.estado === 'enviada' && !vencida
                      ? <button disabled={ocupado} onClick={() => cotAPedido(q)}>🔄 Convertir en pedido</button>
                      : <span className="mut">{q.estado === 'aceptada' ? 'Ya es pedido' : 'Vigencia vencida'}</span>}
                  </div>
                </div>
              )
            })}
            </div>
            {!D.cotizaciones.length && <p className="mut">Aún no has hecho cotizaciones.</p>}
          </>
        )}
      </>
    )
  }

  const vistaForm = () => {
    const q = form.k === 'cot'
    const [s, d, t] = totForm()
    const c = form.quien?.t === 'c' ? D.clientes.find(x => x.id === form.quien.id) : null
    const i = c ? X.info[c.id] : null
    const opciones = q
      ? [...D.clientes.map(x => ({ v: 'c:' + x.id, t: nomC(x) })), ...D.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa)).map(x => ({ v: 'p:' + x.id, t: '🌱 ' + x.nombre }))]
      : D.clientes.map(x => ({ v: 'c:' + x.id, t: nomC(x) }))
    return (
      <>
        <button onClick={() => { setForm(null); ir(q ? 'pedidos' : 'inicio') }}>← Volver</button>
        <Hd t={q ? '🧾 Nueva cotización' : form.editId ? `✏️ Modificar pedido #${form.editNumero}` : '🛒 Nuevo pedido'} />
        <div className="dos"><div>
        <div className="card">
          <div className="cap" style={{ marginBottom: 6 }}>👥 {q ? 'Cliente o prospecto' : 'Cliente'}</div>
          <select aria-label="Cliente" value={form.quien ? form.quien.t + ':' + form.quien.id : ''}
            onChange={e => { const [t2, id] = e.target.value.split(':'); setForm(f => ({ ...f, quien: { t: t2, id: id } })) }}>
            {!opciones.length && <option value="">Aún no tienes clientes</option>}
            {opciones.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}
          </select>
          {c && <div className="mut">{[c.encargado, 'cartera ' + M(i.cart)].filter(Boolean).join(' · ')}</div>}
          {!c && form.quien && <div className="mut">Prospecto: pasa a cliente cuando acepte.</div>}
          {c && i.venc > 0 && !q && (
            <div className="al bad" style={{ marginTop: 8 }}><b>Cartera vencida de {M(i.venc)}.</b> Gerencia lo verá al confirmar el pedido.</div>
          )}
        </div>
        <div className="cap" style={{ margin: '10px 0 0' }}>🥓 Productos</div>
        <CRMCatalogo
          productos={D.productos}
          permitidas={D.permitidas}
          permDe={permDe}
          lineas={form.lineas}
          onLineas={ls => setForm(f => ({ ...f, lineas: ls }))}
          lista={form.lista}
          onLista={n => setForm(f => ({ ...f, lista: n, lineas: f.lineas.map(l => permDe(l.producto_id).includes(n) ? { ...l, lista: n } : l) }))}
        />
        </div><div>
        <div className="card">
          {q ? (
            <>
              <label>Descuento (%)</label>
              <input type="number" min="0" max="30" value={form.descuento} onChange={e => setForm(f => ({ ...f, descuento: Math.min(30, Number(e.target.value) || 0) }))} />
              <div className="mut">Vigencia de 8 días. Se envía por WhatsApp.</div>
            </>
          ) : (
            <>
              <label>Fecha de entrega</label>
              <FechaRapida value={form.entrega} onChange={v => setForm(f => ({ ...f, entrega: v }))} />
              <label>Observaciones</label>
              <textarea rows={2} value={form.obs} onChange={e => setForm(f => ({ ...f, obs: e.target.value }))} placeholder="Ej: entregar antes de las 11 a. m." />
            </>
          )}
        </div>
        <div className="card">
          <div className="row"><span>Subtotal</span><span>{M(s)}</span></div>
          {q && <div className="row"><span>Descuento</span><span>-{M(d)}</span></div>}
          <div className="row" style={{ marginTop: 6 }}><b>Total</b><b className="big" style={{ fontSize: 22 }}>{M(t)}</b></div>
        </div>
        <button className="pri full" disabled={ocupado} onClick={enviarForm}>{q ? '📲 Guardar y enviar' : form.editId ? '💾 Guardar cambios' : '🛒 Enviar pedido'}</button>
        </div></div>
      </>
    )
  }

  // ---------- CARTERA ----------
  const vistaCartera = () => {
    const conSaldo = D.clientes.filter(c => X.info[c.id].cart > 0).sort((a, b) => X.info[b.id].venc - X.info[a.id].venc)
    return (
      <>
        <Hd t="💰 Mi cartera" />
        <div className="card"><span className="cap">💰 Total pendiente</span><div className="big">{M(X.cartTotal)}</div></div>
        <div className="lista">
        {conSaldo.map(c => {
          const i = X.info[c.id]
          const g = D.gestiones.find(x => x.cliente_id === c.id)
          return (
            <div className="card" key={c.id}>
              <div className="row"><b>{nomC(c)}</b><b className="bad">{M(i.cart)}</b></div>
              {i.venc > 0 ? <span className="tag bad">⚠️ Vencida {M(i.venc)}</span> : <span className="tag warn">⏳ Por vencer</span>}
              {g && <p className="mut">Última gestión ({fechaCorta(g.creado_en)}): {g.resultado}{g.fecha_promesa ? ' · volver a cobrar ' + fechaCorta(g.fecha_promesa) : ''}</p>}
              <div className="acts">
                <button onClick={() => abrir({ k: 'gestion', id: c.id }, { tipo: 'llamada', resultado: '', fecha: sumaDias(D.hoy, 4) })}>📝 Registrar gestión</button>
                <button onClick={() => recordarWhatsApp(c)}>💬 Recordar por WhatsApp</button>
              </div>
            </div>
          )
        })}
        </div>
        {!conSaldo.length && <div className="card mut">🎉 Ninguno de tus clientes tiene saldo pendiente.</div>}
        <p className="mut">Registrar una gestión no modifica la cartera contable; deja constancia y agenda el próximo cobro. El pago real se registra en Cuentas por Cobrar.</p>
      </>
    )
  }

  // ---------- AGENDA ----------
  const vistaAgenda = () => {
    const [y, m] = mesVista.slice(0, 7).split('-').map(Number)
    const primer = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
    const dias = new Date(Date.UTC(y, m, 0)).getUTCDate()
    const conEv = new Set(D.agenda.map(e => e.fecha))
    const proximos = D.agenda.filter(e => diaSel ? e.fecha === diaSel : e.fecha >= D.hoy)
    const atrasados = diaSel ? [] : D.agenda.filter(e => e.fecha < D.hoy && !e.hecho)
    const fechas = [...new Set(proximos.map(e => e.fecha))].sort()
    const tarjeta = e => (
      <div className="card" key={e.id}>
        <div className="row">
          <span><b>{e.hora}</b> · {e.titulo}</span>
          {e.hecho
            ? <span className="tag ok">{e.notas || 'Hecho'}</span>
            : <button onClick={() => e.tipo === 'visita' ? abrir({ k: 'checkin', ev: e }, { resultado: 'Pedido tomado' }) : marcarHecho(e)}>{e.tipo === 'visita' ? '📍 Check-in' : '✔️ Hecho'}</button>}
        </div>
        <span className="tag">{TIPOS_AGENDA[e.tipo]}</span>
      </div>
    )
    return (
      <>
        <div className="row"><h1>📅 Agenda</h1><span><button onClick={() => abrir({ k: 'ruta' })}>🧭 Ruta de hoy</button> <button className="pri" onClick={() => abrirEvento()}>📅 Agendar</button></span></div>
        <div className="dos"><div>
        <div className="row" style={{ margin: '8px 0 4px' }}>
          <button className="lk" onClick={() => setMesVista(mesAnterior(mesVista))}>◀</button>
          <span className="cap">{nombreMes(mesVista)}</span>
          <button className="lk" onClick={() => setMesVista(sumaDias(mesVista.slice(0, 7) + '-28', 7).slice(0, 7) + '-01')}>▶</button>
        </div>
        <div className="cal">
          {['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((x, i) => <b key={i}>{x}</b>)}
          {Array.from({ length: dias }, (_, k) => {
            const d = k + 1, iso = `${mesVista.slice(0, 7)}-${String(d).padStart(2, '0')}`
            return (
              <button key={d} className={`${iso === diaSel ? 'on' : ''} ${iso === D.hoy ? 'hoy' : ''}`}
                style={d === 1 ? { gridColumn: primer + 1 } : undefined}
                onClick={() => setDiaSel(diaSel === iso ? null : iso)}>
                {d}{conEv.has(iso) ? <i /> : null}
              </button>
            )
          })}
        </div>
        </div><div>
        {diaSel && <button className="lk" onClick={() => setDiaSel(null)}>Ver todo lo próximo</button>}
        {atrasados.length > 0 && (
          <>
            <h2>⏰ Atrasados</h2>
            {atrasados.sort((a, b) => a.fecha.localeCompare(b.fecha)).map(e => <div key={e.id}><div className="mut">{etiquetaDia(e.fecha)}</div>{tarjeta(e)}</div>)}
          </>
        )}
        {fechas.map(f => (
          <div key={f}>
            <h2>{etiquetaDia(f)}</h2>
            {proximos.filter(e => e.fecha === f).sort(porHora).map(tarjeta)}
          </div>
        ))}
        {!fechas.length && !atrasados.length && <p className="mut">Sin eventos para este día.</p>}
        </div></div>
      </>
    )
  }

  // ---------- REPORTES ----------
  const vistaReportes = () => {
    const r = sub.r
    const volver = <button className="noprint" onClick={() => setSub(s => ({ ...s, r: null }))}>← Reportes</button>

    if (!r) {
      return (
        <>
          <Hd t="📊 Reportes" />
          <div className="g3">
            {[['ventas', '📈 Mis ventas', 'Evolución, meta, clientes, productos y metas por producto.'],
              ['pagos', '💳 Comisiones y pagos', 'Planilla con filtros por factura, cliente y estado.'],
              ['embudo', '🎯 Embudo y conversión', 'Prospectos por etapa y cotizaciones aceptadas.'],
              ['act', '🏃 Actividad comercial', 'Visitas, llamadas y cobros.']].map(x => (
              <div className="card sc" key={x[0]} onClick={() => setSub(s => ({ ...s, r: x[0] }))} style={{ cursor: 'pointer' }}>
                <b>{x[1]}</b><div className="mut">{x[2]}</div>
              </div>
            ))}
            <div className="card sc" onClick={() => setSub(s => ({ ...s, r: 'mapa' }))} style={{ cursor: 'pointer' }}><b>🗺️ Ventas por ubicación</b><div className="mut">Mapa por departamento, municipio, comuna y cliente.</div></div>
          </div>
        </>
      )
    }

    if (r === 'mapa') {
      return (
        <>
          {volver}
          <Hd t="🗺️ Ventas por ubicación" />
          <CRMMapaVentas vendedor={vendedor} />
        </>
      )
    }

    if (r === 'pagos') {
      const fact = D.ventas.filter(v => v.tipo === 'venta' && v.estado !== 'anulado' && enPeriodo(v.creado_en, periodoP))
      const facturas = fact.map(v => {
        const items = itemsPV[v.id]
        const saldo = D.saldoPorVenta[v.id] || 0
        const vencida = v.fecha_vencimiento && String(v.fecha_vencimiento).slice(0, 10) < D.hoy && saldo > 0
        return {
          id: v.id, fecha: v.creado_en, folio: v.folio, cliente: v.cliente_nombre || 'Mostrador', total: Number(v.total || 0),
          kg: items && items.length ? suma(items, i => i.cantidad) : null,
          comision: Number(v.comision_valor || 0), liquidada: D.liquidadas.has(v.id),
          cobro: v.estado === 'contado' || v.estado_pago === 'Pagada' ? 'Pagada' : vencida ? 'Vencida' : 'Pendiente',
        }
      })
      const metaPeriodo = periodoP.tipo === 'mes' ? X.metaVal : periodoP.tipo === 'mesAnt' ? Number(vendedor.meta_mensual || 0) : 0
      return (
        <>
          {volver}
          <SelectorPeriodo value={periodoP} onChange={setPeriodoP} />
          <CRMPlanilla
            vendedor={vendedor} facturas={facturas} periodo={etiquetaPeriodo(periodoP)}
            nPlanilla={`PC-${periodoP.desde.slice(0, 4)}${periodoP.desde.slice(5, 7)}-${(vendedor.nombre || 'V').replace(/\s/g, '').slice(0, 2).toUpperCase()}`}
            meta={metaPeriodo} vendido={suma(facturas, f => f.total)}
            pactada={pactadaTxt(vendedor)}
          />
        </>
      )
    }

    if (r === 'ventas') {
      const meses = []; let mm = inicioMes(D.hoy)
      for (let k = 0; k < 6; k++) { meses.unshift(mm); mm = mesAnterior(mm) }
      const porMes = meses.map(x => [mesCorto(x), suma(D.ventas.filter(v => v.tipo === 'venta' && v.estado !== 'anulado' && diaDe(v.creado_en).slice(0, 7) === x.slice(0, 7)), v => v.total)])
      const mejores = {}
      X.factMes.forEach(v => { const n = v.cliente_nombre || 'Mostrador'; mejores[n] = (mejores[n] || 0) + Number(v.total || 0) })
      const top = Object.entries(mejores).sort((a, b) => b[1] - a[1]).slice(0, 5)
      const vendProd = {}
      X.factMes.forEach(v => (itemsPV[v.id] || []).forEach(i => { vendProd[String(i.producto_id)] = (vendProd[String(i.producto_id)] || 0) + Number(i.cantidad || 0) }))
      const mp = D.metasProd.map(m => {
        const hecho = vendProd[String(m.producto_id)] || 0, meta = Number(m.meta_cantidad || 0)
        return [m.nombre_producto, meta > 0 ? hecho / meta * 100 : 0, `${Math.round(hecho * 10) / 10} de ${meta}`]
      })
      return (
        <>
          {volver}
          <Hd t="📈 Mis ventas" />
          <div className="grid">
            <Kp l="Ventas del mes" v={M(X.vendido)} c="var(--bl)" />
            <Kp l="Cumplimiento" v={X.metaVal > 0 ? F(X.vendido / X.metaVal * 100) : '—'} c="var(--ok)" />
            <Kp l="Ticket promedio" v={M(X.factMes.length ? X.vendido / X.factMes.length : 0)} c="var(--warn)" />
            <Kp l="Clientes activos" v={D.clientes.length} c="var(--ac)" />
          </div>
          <div className="card"><b>Ventas por mes</b><BarrasVAzul filas={porMes} /></div>
          <div className="card"><b>Mejores clientes del mes</b><Barras filas={top.map(([n, v]) => [n, v])} color="var(--ok)" /></div>
          <div className="card">
            <b>Metas por producto (unidades)</b>
            {mp.length ? <Barras filas={mp} color="var(--bl)" /> : <div className="mut">Gerencia aún no fija metas por producto.</div>}
          </div>
        </>
      )
    }

    if (r === 'embudo') {
      const activos = D.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa))
      const ganados = D.prospectos.filter(p => p.etapa === 'ganado' && diaDe(p.actualizado_en) >= D.mes).length
      const perdidos = D.prospectos.filter(p => p.etapa === 'perdido')
      const aceptadas = D.cotizaciones.filter(c => c.estado === 'aceptada').length
      const motivos = {}
      perdidos.forEach(p => { const k = p.motivo_perdida || 'Sin motivo'; motivos[k] = (motivos[k] || 0) + 1 })
      return (
        <>
          {volver}
          <Hd t="🎯 Embudo y conversión" />
          <div className="grid">
            <Kp l="Prospectos activos" v={activos.length} c="var(--bl)" />
            <Kp l="Ganados este mes" v={ganados} c="var(--ok)" />
            <Kp l="Perdidos" v={perdidos.length} c="var(--bad)" />
            <Kp l="Cotizaciones aceptadas" v={D.cotizaciones.length ? Math.round(aceptadas / D.cotizaciones.length * 100) + ' %' : '—'} c="var(--warn)" />
          </div>
          <div className="card"><b>Prospectos por etapa</b>
            <Barras filas={ETAPAS.map(e => { const n = activos.filter(p => p.etapa === e.id).length; return [e.t, n, String(n)] })} color="var(--bl)" />
          </div>
          <div className="card"><b>Motivos de pérdida</b>
            <Barras filas={Object.entries(motivos).map(([k, n]) => [k, n, String(n)])} color="var(--bad)" />
          </div>
        </>
      )
    }

    // actividad
    const hechos = t => D.agenda.filter(e => e.hecho && e.tipo === t && e.fecha >= D.mes).length
    return (
      <>
        {volver}
        <Hd t="🏃 Actividad comercial" />
        <div className="grid">
          <Kp l="Visitas hechas" v={hechos('visita')} c="var(--bl)" />
          <Kp l="Llamadas" v={hechos('llamada')} c="var(--ok)" />
          <Kp l="Cobros gestionados" v={hechos('cobro')} c="var(--warn)" />
          <Kp l="Seguimientos" v={hechos('seguimiento')} c="var(--ac)" />
        </div>
        <h2>🗒️ Últimos movimientos</h2>
        {D.actividad.slice(0, 8).map(a => (
          <div className="card mut" key={a.id}><b style={{ color: 'var(--ink)' }}>{a.titulo || 'General'}</b> · {a.texto}<br /><span style={{ fontSize: 12 }}>{fechaCorta(a.creado_en)}</span></div>
        ))}
        {!D.actividad.length && <p className="mut">Todavía no hay movimientos.</p>}
      </>
    )
  }

  // =========================================================
  // HOJAS (ventanas que suben desde abajo)
  // =========================================================
  const renderHoja = () => {
    if (!hoja) return null
    switch (hoja.k) {
      case 'avisos':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🔔 Avisos</h2>
            {visibles(D).map(n => <div className="al" key={n.id}>🔔 {n.texto}<div className="mut" style={{ fontSize: 12 }}>{fechaCorta(n.creado_en)}</div></div>)}
            {!visibles(D).length && <p className="mut">Sin avisos.</p>}
            <h2>⚙️ Qué avisos quiero recibir</h2>
            {TIPOS_AVISO.map(([k, t, d]) => (
              <label key={k} className="card row" style={{ cursor: 'pointer' }}>
                <span><b>{t}</b><br /><span className="mut">{d}</span></span>
                <input type="checkbox" style={{ width: 20, height: 20 }} checked={D.prefs[k] !== false} onChange={e => guardarPref(k, e.target.checked)} aria-label={t} />
              </label>
            ))}
            <p className="mut">Los avisos de metas, crédito y clientes asignados siempre te llegan.</p>
            <button className="full" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )

      case 'ruta':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🧭 Ruta de hoy</h2>
            <CRMRutaDia eventos={D.agenda.filter(e => e.fecha === D.hoy)} clientes={D.clientes} />
            <button className="full" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )

      case 'nuevoPro':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🌱 Nuevo prospecto</h2>
            <label>Negocio</label><input value={fh.nombre || ''} onChange={e => setF('nombre', e.target.value)} />
            <label>Contacto</label><input value={fh.contacto || ''} onChange={e => setF('contacto', e.target.value)} />
            <label>Teléfono</label><input inputMode="tel" value={fh.telefono || ''} onChange={e => setF('telefono', e.target.value)} />
            <label>Origen</label>
            <select value={fh.origen || 'Referido'} onChange={e => setF('origen', e.target.value)}>
              {['Referido', 'Visita en frío', 'Redes', 'Llamada'].map(o => <option key={o}>{o}</option>)}
            </select>
            <button className="pri full" disabled={ocupado} onClick={guardarProspecto}>💾 Guardar prospecto</button>
          </Hoja>
        )

      case 'ficha': {
        const esP = hoja.t === 'p'
        const o = esP ? D.prospectos.find(x => x.id === hoja.id) : D.clientes.find(x => x.id === hoja.id)
        if (!o) return null
        const n = esP ? o.nombre : nomC(o)
        const ref = esP ? { prospecto_id: o.id, titulo: n } : { cliente_id: o.id, titulo: n }
        const i = esP ? null : X.info[o.id]
        const hist = D.actividad.filter(a => esP ? a.prospecto_id === o.id : a.cliente_id === o.id).slice(0, 6)
        const nCot = D.cotizaciones.filter(c => esP ? c.prospecto_id === o.id : c.cliente_id === o.id).length
        const nPed = esP ? 0 : D.pedidos.filter(p => p.cliente_id === o.id).length
        const et = esP ? ETAPAS.findIndex(e => e.id === o.etapa) : 0
        const quien = { t: esP ? 'p' : 'c', id: o.id }
        return (
          <Hoja onClose={cerrar}>
            <div className="row">
              <h2 style={{ margin: 0 }}>{n}</h2>
              {esP ? <span className="tag bl">{ETAPAS[et]?.t}</span> : i.venc > 0 ? <span className="tag bad">⚠️ Vencido</span> : null}
            </div>
            <p className="mut">{[esP ? o.contacto : o.encargado, o.telefono, esP ? o.origen : o.direccion].filter(Boolean).join(' · ')}</p>
            {!esP && <p className="mut">💳 {Number(o.limite_credito) > 0 ? `Límite ${M(o.limite_credito)} · ${o.dias_credito || 0} días` : 'Crédito: lo asigna Gerencia'}</p>}
            <div className="grid">
              {esP ? (
                <>
                  <div className="card"><span className="cap">Próx. seguimiento</span><b>{o.proxima_accion ? etiquetaDia(o.proxima_accion) : '—'}</b></div>
                  <div className="card"><span className="cap">Cotizaciones</span><b>{nCot}</b></div>
                </>
              ) : (
                <>
                  <div className="card"><span className="cap">Cartera</span><b>{M(i.cart)}</b></div>
                  <div className="card"><span className="cap">Pedidos</span><b>{nPed}</b></div>
                </>
              )}
            </div>
            <div className="acts">
              <button onClick={() => llamar(o.telefono, ref)}>📞 Llamar</button>
              <button onClick={() => abrirEvento({ w: esP ? 'p' : 'c', quien: o.id })}>📅 Agendar</button>
              <button onClick={() => abrirForm('cot', quien)}>🧾 Cotizar</button>
              {esP
                ? <button onClick={() => abrir({ k: 'seguir', id: o.id }, { nota: '', fecha: sumaDias(D.hoy, 1) })}>🔁 Seguimiento</button>
                : <button onClick={() => abrirForm('ped', quien)}>🛒 Pedido</button>}
              <button onClick={() => abrir({ k: 'nota', ref, n }, { nota: '' })}>📝 Nota</button>
              {esP
                ? (et < ETAPAS.length - 1
                  ? <button onClick={() => avanzarEtapa(o)}>➡️ Avanzar etapa</button>
                  : <button className="pri" onClick={() => abrirNuevoCliente({ empresa: o.nombre, telefono: o.telefono || '', encargado: o.contacto || '', prospecto_id: o.id })}>🎉 Ganado: pasar a cliente</button>)
                : <button onClick={() => abrir({ k: 'gestion', id: o.id }, { tipo: 'llamada', resultado: '', fecha: sumaDias(D.hoy, 4) })}>💰 Gestión de cobro</button>}
            </div>
            <h2>🕘 Historial</h2>
            {hist.map(a => <div className="card mut" key={a.id}>🕘 {a.texto}<br /><span style={{ fontSize: 12 }}>{fechaCorta(a.creado_en)}</span></div>)}
            {!hist.length && <p className="mut">Sin actividad todavía.</p>}
            {esP && <button className="lk" onClick={() => abrir({ k: 'perder', id: o.id }, { motivo: 'Precio' })}>Marcar como perdido</button>}
          </Hoja>
        )
      }

      case 'nota':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>📝 Nota · {hoja.n}</h2>
            <textarea rows={3} value={fh.nota || ''} onChange={e => setF('nota', e.target.value)} placeholder="Ej: prefiere entregas antes de las 8" />
            <button className="pri full" onClick={() => guardarNota(hoja.ref)}>💾 Guardar nota</button>
          </Hoja>
        )

      case 'seguir': {
        const p = D.prospectos.find(x => x.id === hoja.id)
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🔁 Seguimiento · {p?.nombre}</h2>
            <textarea rows={3} value={fh.nota || ''} onChange={e => setF('nota', e.target.value)} placeholder="¿Qué pasó?" />
            <label>Próximo seguimiento</label>
            <FechaRapida value={fh.fecha || ''} onChange={v => setF('fecha', v)} />
            <button className="pri full" disabled={ocupado} onClick={() => guardarSeguimiento(p)}>💾 Guardar y agendar</button>
          </Hoja>
        )
      }

      case 'perder': {
        const p = D.prospectos.find(x => x.id === hoja.id)
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>¿Por qué se perdió {p?.nombre}?</h2>
            <select value={fh.motivo || 'Precio'} onChange={e => setF('motivo', e.target.value)}>
              {['Precio', 'Eligió otro proveedor', 'No responde', 'No le interesa'].map(m => <option key={m}>{m}</option>)}
            </select>
            <button className="pri full" disabled={ocupado} onClick={() => perderProspecto(p)}>💾 Guardar motivo</button>
          </Hoja>
        )
      }

      case 'gestion': {
        const c = D.clientes.find(x => x.id === hoja.id)
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>💰 Gestión de cobro · {c && nomC(c)}</h2>
            <label>Tipo de gestión</label>
            <select value={fh.tipo || 'llamada'} onChange={e => setF('tipo', e.target.value)}>
              <option value="llamada">📞 Llamada</option><option value="visita">📍 Visita</option>
              <option value="whatsapp">💬 WhatsApp</option><option value="otro">Otro</option>
            </select>
            <label>¿Qué pasó?</label>
            <textarea rows={3} value={fh.resultado || ''} onChange={e => setF('resultado', e.target.value)} placeholder="Ej: pagará el viernes" />
            <label>Volver a cobrar</label>
            <FechaRapida value={fh.fecha || ''} onChange={v => setF('fecha', v)} />
            <button className="pri full" disabled={ocupado} onClick={() => guardarGestion(c)}>💾 Guardar y agendar cobro</button>
          </Hoja>
        )
      }

      case 'evento': {
        const esC = fh.w === 'c'
        const lista = esC ? D.clientes : D.prospectos
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>📅 Agendar</h2>
            <label>Tipo</label>
            <select value={fh.tipo} onChange={e => setF('tipo', e.target.value)}>
              {Object.entries(TIPOS_AGENDA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
            <label>Con quién</label>
            <Seg value={fh.w} onChange={v => setFh(s => ({ ...s, w: v, quien: '' }))} opts={[['c', '👥 Cliente'], ['p', '🌱 Prospecto']]} />
            <select value={fh.quien || lista[0]?.id || ''} onChange={e => setF('quien', e.target.value)}>
              {!lista.length && <option value="">{esC ? 'Sin clientes' : 'Sin prospectos'}</option>}
              {lista.map(x => <option key={x.id} value={x.id}>{esC ? nomC(x) : x.nombre}</option>)}
            </select>
            <label>Fecha</label>
            <FechaRapida value={fh.fecha} onChange={v => setF('fecha', v)} />
            <label>Hora</label>
            <input type="time" value={fh.hora || '10:00'} onChange={e => setF('hora', e.target.value)} />
            <button className="pri full" disabled={ocupado} onClick={guardarEvento}>💾 Guardar en agenda</button>
          </Hoja>
        )
      }

      case 'checkin':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>📍 Check-in · {hoja.ev.titulo}</h2>
            <p className="mut">Se guardan la hora de llegada y tu ubicación (el celular te pedirá permiso).</p>
            <select value={fh.resultado || 'Pedido tomado'} onChange={e => setF('resultado', e.target.value)}>
              {['Pedido tomado', 'Cobro realizado', 'Sin venta', 'Cliente cerrado'].map(r => <option key={r}>{r}</option>)}
            </select>
            <button className="pri full" disabled={ocupado} onClick={() => guardarCheckin(hoja.ev)}>💾 Guardar visita</button>
          </Hoja>
        )

      case 'meta':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🎯 Mi meta del mes</h2>
            <p className="mut">Como vendedor freelance, tú decides cuánto quieres vender. Puedes cambiarla cuando quieras.</p>
            <input type="number" inputMode="numeric" value={fh.meta || ''} onChange={e => setF('meta', e.target.value)} />
            <button className="pri full" disabled={ocupado} onClick={guardarMeta}>💾 Guardar mi meta</button>
          </Hoja>
        )

      case 'pedOk':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🕓 Pedido #{hoja.numero} enviado</h2>
            <p className="mut">Quedó esperando la confirmación de Gerencia. Mientras tanto puedes modificarlo o eliminarlo desde Pedidos. Envíalo por WhatsApp:</p>
            {opcionesWA(hoja.tel, hoja.tCliente, hoja.tEmpresa)}
            <button className="lk" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )

      case 'elimPed':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🗑️ ¿Eliminar el pedido #{hoja.p.numero}?</h2>
            <p className="mut">{hoja.p.cliente_nombre} · {M(hoja.p.total)}. Esto no se puede deshacer.</p>
            <button className="pri full" disabled={ocupado} onClick={() => eliminarPedido(hoja.p)}>Sí, eliminar</button>
            <button className="full" onClick={cerrar}>No, volver</button>
          </Hoja>
        )

      case 'cotOk':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>✅ Cotización #{hoja.numero} guardada</h2>
            <p className="mut">Ya quedó registrada. Envíala al cliente por WhatsApp:</p>
            <button className="pri full" onClick={() => { window.open(hoja.url, '_blank'); cerrar() }}>📲 Abrir WhatsApp</button>
            <button className="full" onClick={cerrar}>Ahora no</button>
          </Hoja>
        )

      case 'pedDet': {
        const p = hoja.p, e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
        return (
          <Hoja onClose={cerrar}>
            <div className="row"><h2 style={{ margin: 0 }}>Pedido #{p.numero}</h2><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
            <p className="mut">{p.cliente_nombre} · {fechaCorta(p.creado_en)}{p.fecha_entrega ? ' · entrega ' + fechaCorta(p.fecha_entrega) : ''}</p>
            {trk(p.estado_calculado)}
            <div className="card" style={{ marginTop: 10 }}>
              {hoja.items.map(i => (
                <div className="row" key={i.id}>
                  <span>{i.nombre_producto} · {i.cantidad} {i.unidad}{Number(i.lista_precio) > 1 ? <span className="mut"> · {nombreLista(i.lista_precio)}</span> : null}</span>
                  <b>{M(i.subtotal)}</b>
                </div>
              ))}
              <div className="row" style={{ marginTop: 6 }}><b>Total</b><b>{M(p.total)}</b></div>
            </div>
            {p.observaciones && <p className="mut">📝 {p.observaciones}</p>}
            {p.venta_folio && <p className="mut">Documento en el ERP: {p.venta_folio}</p>}
            {p.estado_calculado === 'por_aprobar' && !p.venta_id ? (
              <div className="acts">
                <button onClick={() => abrirEditarPedido(p, hoja.items)}>✏️ Modificar</button>
                <button onClick={() => abrir({ k: 'elimPed', p })}>🗑️ Eliminar</button>
              </div>
            ) : (
              <p className="mut">Ya fue confirmado: para cambiarlo habla con Gerencia.</p>
            )}
            {(() => {
              const cl = D.clientes.find(x => x.id === p.cliente_id)
              if (!cl) return null
              return opcionesWA(cl.telefono, textoPedido(cl, p.numero, hoja.items, p.total, p.fecha_entrega), textoPedidoEmpresa(cl, p.numero, hoja.items, p.total, p.fecha_entrega, p.observaciones))
            })()}
            <button className="full" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )
      }

      default: return null
    }
  }

  // =========================================================
  let contenido
  if (tab === 'inicio') contenido = vistaInicio()
  else if (tab === 'clientes') contenido = vistaClientes()
  else if (tab === 'ncli') contenido = nc ? vistaNuevoCliente() : vistaClientes()
  else if (tab === 'pedidos') contenido = vistaPedidos()
  else if (tab === 'form') contenido = form ? vistaForm() : vistaPedidos()
  else if (tab === 'port') contenido = (
    <CRMPortafolio
      productos={D.productos} permitidas={D.permitidas} permDe={permDe}
      vendedor={vendedor} hoy={D.hoy} onVolver={() => ir('pedidos')}
    />
  )
  else if (tab === 'cartera') contenido = vistaCartera()
  else if (tab === 'agenda') contenido = vistaAgenda()
  else contenido = vistaReportes()

  const tabNav = tab === 'ncli' ? 'clientes' : (tab === 'form' || tab === 'port') ? 'pedidos' : tab

  const navEl = (
    <nav className="cnav noprint">
      {TABS.map(([id, nombre, icono]) => (
        <button key={id} className={tabNav === id ? 'on' : ''} onClick={() => { if (id === 'rep') setSub(s => ({ ...s, r: null })); ir(id) }}>
          {icono}<br />{nombre}
        </button>
      ))}
    </nav>
  )

  return (
    <div className={'crm' + (pc ? ' pc' : '')}>
      <Estilos />
      <div className="row noprint" style={{ marginBottom: 6 }}>
        <span className="mut">{fr ? 'Vendedor freelance' : 'Vendedor vinculado'}{vistaPrueba ? ' · vista de prueba' : ''}</span>
        <button onClick={abrirAvisos}>🔔 Avisos{sinLeer ? ` (${sinLeer})` : ''}</button>
      </div>

      {D.fallos.length > 0 && (
        <div className="al bad noprint">
          ⚠️ No pude leer: {D.fallos.map(f => f.split(':')[0]).join(', ')}. ¿Ya corriste <b>crm_fase1.sql</b>, <b>crm_fase2.sql</b> y <b>crm_fase3.sql</b> y <b>crm_fase3b.sql</b> en esta base?
          <div className="mut" style={{ fontSize: 11 }}>{D.fallos[0]}</div>
        </div>
      )}

      {pc && navEl}
      {contenido}
      {!pc && <div className="noprint" style={{ height: 96 }} />}
      {!pc && navEl}

      {renderHoja()}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </div>
  )
}