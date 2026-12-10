import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from './supabase'
import CRMPlanilla from './CRMPlanilla'
import {
  Estilos, Hd, Seg, Hoja, Kp, Barras, BarrasV, SelectorPeriodo,
  M, F, hoyISO, diaDe, sumaDias, inicioMes, nombreMes, mesCorto, fechaCorta,
  periodoInicial, etiquetaPeriodo, enPeriodo,
  EST_PEDIDO,
} from './crmComun'

// =========================================================
// VISTA DE GERENCIA
// Panel del equipo · Equipo (tipo, metas) · Pedidos (aprobar y enlazar con Ventas)
// · Pagos (planilla y liquidación de comisiones) · crédito de clientes nuevos.
// =========================================================

const TABS = [['panel', 'Panel', '📈'], ['equipo', 'Equipo', '👥'], ['clientes', 'Clientes', '🏷️'], ['pedidos', 'Pedidos', '📦'], ['pagos', 'Pagos', '💳'], ['reportes', 'Reportes', '📊']]
const CUENTAS = [['efectivo', 'Efectivo'], ['1', 'Bancolombia Yohe'], ['2', 'Bancolombia Manu'], ['3', 'Nequi Yohe']]

const suma = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0)
const pactadaTxt = v => v.comision_tipo === 'porcentaje' ? `${v.comision_porcentaje || 0} %` : `${M(v.comision_valor_fijo)} / kg`
const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente sin nombre'

async function enLotes(tabla, columna, ids, columnas) {
  const res = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase.from(tabla).select(columnas).in(columna, ids.slice(i, i + 100))
    if (data) res.push(...data)
  }
  return res
}

export default function CRMGerencia({ user, pc = true }) {
  const [tab, setTab] = useState('panel')
  const [subP, setSubP] = useState('aprobar')
  const [D, setD] = useState(null)
  const [hoja, setHoja] = useState(null)
  const [fh, setFh] = useState({})
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [vsel, setVsel] = useState('')                       // vendedor elegido en Pagos
  const [periodoP, setPeriodoP] = useState(periodoInicial())   // período de la planilla de comisiones
  const [rep, setRep] = useState(null)                         // reporte abierto
  const [periodoR, setPeriodoR] = useState(periodoInicial())   // período de los reportes
  const [RD, setRD] = useState(null)                           // datos del reporte
  const [PL, setPL] = useState(null)                         // datos de la planilla
  const [tick, setTick] = useState(0)
  const [busq, setBusq] = useState('')
  const [fv, setFv] = useState('todos')                      // filtro de la pestaña Clientes

  const toast = m => { setAviso(m); setTimeout(() => setAviso(''), 3000) }
  const setF = (k, v) => setFh(s => ({ ...s, [k]: v }))
  const abrir = (h, defaults = {}) => { setFh(defaults); setHoja(h) }
  const cerrar = () => setHoja(null)
  const ir = t => { setTab(t); setHoja(null); window.scrollTo(0, 0) }
  const fallo = (e, ctx) => { toast(`Error${ctx ? ' (' + ctx + ')' : ''}: ${e.message}`); setOcupado(false) }

  // ---------------------------------------------------------
  // Carga general
  // ---------------------------------------------------------
  const cargar = useCallback(async () => {
    const hoy = hoyISO(), mes = inicioMes(hoy)
    const fallos = []
    const q = async (nombre, p) => {
      const r = await p
      if (r.error) { fallos.push(`${nombre}: ${r.error.message}`); return [] }
      return r.data || []
    }
    const [vendedores, ventasMes, abiertas, pedidos, prospectos, cotizaciones, actividad, metas, notifs, clientes, productos] = await Promise.all([
      q('vendedores', supabase.from('vendedores').select('*').order('nombre')),
      q('ventas', supabase.from('ventas').select('id,total,vendedor,creado_en')
        .eq('tipo', 'venta').neq('estado', 'anulado').gte('creado_en', `${mes}T00:00:00-05:00`)),
      q('cartera', supabase.from('ventas').select('id,cliente_id,cliente_nombre,total,fecha_vencimiento,vendedor')
        .eq('tipo', 'venta').eq('estado', 'credito').not('vendedor', 'is', null).or('estado_pago.is.null,estado_pago.neq.Pagada')),
      q('vista_crm_pedidos', supabase.from('vista_crm_pedidos').select('*').order('creado_en', { ascending: false }).limit(200)),
      q('crm_prospectos', supabase.from('crm_prospectos').select('id,etapa')),
      q('crm_cotizaciones', supabase.from('crm_cotizaciones').select('id,estado')),
      q('crm_actividad', supabase.from('crm_actividad').select('*').order('creado_en', { ascending: false }).limit(8)),
      q('crm_metas', supabase.from('crm_metas').select('*').eq('periodo', mes)),
      q('crm_notificaciones', supabase.from('crm_notificaciones').select('*').eq('para', 'gerencia').order('creado_en', { ascending: false }).limit(30)),
      q('clientes', supabase.from('clientes').select('id,empresa,nombre,encargado,telefono,municipio,limite_credito,dias_credito,vendedor_id').order('empresa').limit(3000)),
      q('productos', supabase.from('productos').select('id,nombre,unidad,activo').eq('tipo_inventario', 'producto_terminado').order('nombre')),
    ])
    // Saldo en vivo de cada factura a crédito abierta
    const ing = await enLotes('ingresos', 'venta_id', abiertas.map(v => v.id), 'venta_id,monto')
    const pagado = {}
    ing.forEach(i => { pagado[i.venta_id] = (pagado[i.venta_id] || 0) + Number(i.monto || 0) })
    const cartera = abiertas
      .map(v => ({ ...v, saldo: Math.max(0, Number(v.total || 0) - (pagado[v.id] || 0)) }))
      .filter(v => v.saldo > 0)

    setD({
      hoy, mes, vendedores: vendedores.filter(v => v.activo !== false), todosVendedores: vendedores,
      ventasMes, cartera, pedidos, prospectos, cotizaciones, actividad, metas, notifs, clientes,
      productos: productos.filter(p => p.activo !== false), fallos,
    })
  }, [])

  useEffect(() => { cargar() }, [cargar])

  // vendedor por defecto en Pagos
  useEffect(() => { if (D && !vsel && D.vendedores[0]) setVsel(D.vendedores[0].id) }, [D, vsel])

  // ---------------------------------------------------------
  // Planilla de comisiones del vendedor elegido (por período)
  // ---------------------------------------------------------
  const clavePeriodo = periodoP.tipo + periodoP.desde + periodoP.hasta
  useEffect(() => {
    if (!D || tab !== 'pagos' || !vsel) return
    const v = D.todosVendedores.find(x => x.id === vsel)
    if (!v) return
    let vivo = true
    ;(async () => {
      const { data: ventas } = await supabase.from('ventas')
        .select('id,folio,cliente_nombre,total,estado,estado_pago,creado_en,fecha_vencimiento,comision_valor')
        .eq('vendedor', v.nombre).eq('tipo', 'venta').neq('estado', 'anulado')
        .gte('creado_en', `${periodoP.desde}T00:00:00-05:00`).lt('creado_en', `${sumaDias(periodoP.hasta, 1)}T00:00:00-05:00`)
        .order('creado_en', { ascending: false }).limit(3000)
      const ids = (ventas || []).map(x => x.id)
      const metaMes = ['mes', 'mesAnt'].includes(periodoP.tipo)
      const [ing, items, liq, meta] = await Promise.all([
        enLotes('ingresos', 'venta_id', (ventas || []).filter(x => x.estado === 'credito' && x.estado_pago !== 'Pagada').map(x => x.id), 'venta_id,monto'),
        enLotes('venta_items', 'venta_id', ids, 'venta_id,cantidad'),
        supabase.from('crm_liquidacion_items').select('venta_id').eq('vendedor_id', v.id),
        metaMes ? supabase.from('crm_metas').select('meta_ventas').eq('vendedor_id', v.id).eq('periodo', periodoP.desde) : Promise.resolve({ data: [] }),
      ])
      if (!vivo) return
      const pagado = {}; ing.forEach(i => { pagado[i.venta_id] = (pagado[i.venta_id] || 0) + Number(i.monto || 0) })
      const kg = {}; items.forEach(i => { kg[i.venta_id] = (kg[i.venta_id] || 0) + Number(i.cantidad || 0) })
      const liquidadas = new Set((liq.data || []).map(l => l.venta_id))
      const hoy = hoyISO()
      const facturas = (ventas || []).map(x => {
        const saldo = x.estado === 'credito' && x.estado_pago !== 'Pagada' ? Math.max(0, Number(x.total || 0) - (pagado[x.id] || 0)) : 0
        const vencida = x.fecha_vencimiento && String(x.fecha_vencimiento).slice(0, 10) < hoy && saldo > 0
        return {
          id: x.id, fecha: x.creado_en, folio: x.folio, cliente: x.cliente_nombre || 'Mostrador', total: Number(x.total || 0),
          kg: kg[x.id] != null ? kg[x.id] : null, comision: Number(x.comision_valor || 0), liquidada: liquidadas.has(x.id),
          cobro: x.estado === 'contado' || x.estado_pago === 'Pagada' ? 'Pagada' : vencida ? 'Vencida' : 'Pendiente',
        }
      })
      const metaFila = (meta.data || [])[0]
      const metaVal = !metaMes ? 0 : Number(metaFila?.meta_ventas) > 0 ? Number(metaFila.meta_ventas) : Number(v.meta_mensual || 0)
      setPL({ facturas, meta: metaVal, vsel: v.id, clave: clavePeriodo })
    })()
    return () => { vivo = false }
  }, [D, tab, vsel, clavePeriodo, tick])

  // ---------------------------------------------------------
  // Datos de los reportes (según el reporte y el período elegidos)
  // ---------------------------------------------------------
  useEffect(() => {
    if (!D || tab !== 'reportes' || !rep || ['cartera', 'mapa'].includes(rep)) return
    let vivo = true
    setRD(null)
    ;(async () => {
      const desde = `${periodoR.desde}T00:00:00-05:00`
      const hasta = `${sumaDias(periodoR.hasta, 1)}T00:00:00-05:00`
      const out = {}
      if (rep === 'ventas' || rep === 'comis') {
        const { data } = await supabase.from('ventas')
          .select('id,cliente_nombre,total,estado,estado_pago,vendedor,comision_valor,creado_en')
          .eq('tipo', 'venta').neq('estado', 'anulado').gte('creado_en', desde).lt('creado_en', hasta).limit(5000)
        out.ventas = data || []
        const ids = out.ventas.map(v => v.id)
        if (rep === 'ventas') out.items = await enLotes('venta_items', 'venta_id', ids, 'venta_id,nombre_producto,cantidad,subtotal')
        if (rep === 'comis') out.liq = await enLotes('crm_liquidacion_items', 'venta_id', ids, 'venta_id')
      }
      if (rep === 'embudo') {
        const [pr, co] = await Promise.all([
          supabase.from('crm_prospectos').select('id,vendedor_id,etapa,motivo_perdida,actualizado_en'),
          supabase.from('crm_cotizaciones').select('id,vendedor_id,estado,creado_en').gte('creado_en', desde).lt('creado_en', hasta),
        ])
        out.prospectos = pr.data || []; out.cotizaciones = co.data || []
      }
      if (rep === 'actividad') {
        const [ag, ac] = await Promise.all([
          supabase.from('crm_agenda').select('id,vendedor_id,tipo,checkin_en,fecha').eq('hecho', true).gte('fecha', periodoR.desde).lte('fecha', periodoR.hasta),
          supabase.from('crm_actividad').select('id,vendedor_id,titulo,texto,creado_en').gte('creado_en', desde).lt('creado_en', hasta).order('creado_en', { ascending: false }).limit(12),
        ])
        out.agenda = ag.data || []; out.actividad = ac.data || []
      }
      if (vivo) setRD(out)
    })()
    return () => { vivo = false }
  }, [!!D, tab, rep, periodoR])

  // ---------------------------------------------------------
  // Cálculos
  // ---------------------------------------------------------
  const X = useMemo(() => {
    if (!D) return null
    const metaDe = v => {
      const m = D.metas.find(x => x.vendedor_id === v.id)
      return Number(m?.meta_ventas) > 0 ? Number(m.meta_ventas) : Number(v.meta_mensual || 0)
    }
    const equipo = D.vendedores.map(v => {
      const vend = suma(D.ventasMes.filter(x => x.vendedor === v.nombre), x => x.total)
      const meta = metaDe(v)
      return { v, vend, meta, pct: meta > 0 ? vend / meta * 100 : 0, nClientes: D.clientes.filter(c => c.vendedor_id === v.id).length }
    })
    const totVend = suma(equipo, e => e.vend), totMeta = suma(equipo, e => e.meta)
    const cartTotal = suma(D.cartera, v => v.saldo)
    // clientes con cartera vencida
    const venc = {}
    D.cartera.forEach(v => {
      if (v.fecha_vencimiento && String(v.fecha_vencimiento).slice(0, 10) < D.hoy) {
        const k = v.cliente_nombre || 'Cliente'; venc[k] = (venc[k] || 0) + v.saldo
      }
    })
    const porAprobar = D.pedidos.filter(p => p.estado_calculado === 'por_aprobar')
    const sinCredito = D.clientes.filter(c => c.vendedor_id && !(Number(c.limite_credito) > 0))
    const activos = D.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa)).length
    const aceptadas = D.cotizaciones.filter(c => c.estado === 'aceptada').length
    return { equipo, totVend, totMeta, cartTotal, venc, porAprobar, sinCredito, activos, aceptadas, metaDe }
  }, [D])

  // Cartera vencida de un cliente (para advertir al confirmar sus pedidos)
  const vencCli = cid => suma(D.cartera.filter(v => v.cliente_id === cid && v.fecha_vencimiento && String(v.fecha_vencimiento).slice(0, 10) < D.hoy), v => v.saldo)
  const nomVend = id => D?.todosVendedores.find(v => v.id === id)?.nombre || 'Vendedor'
  const avisarVendedor = async (vendedor_id, texto) => {
    await supabase.from('crm_notificaciones').insert({ para: 'vendedor', vendedor_id, texto })
  }
  const act = async (vendedor_id, texto, cliente_id, titulo) => {
    await supabase.from('crm_actividad').insert({ vendedor_id, cliente_id: cliente_id || null, titulo: titulo || null, texto })
  }

  // ---------------------------------------------------------
  // Acciones
  // ---------------------------------------------------------
  const cambiarTipo = async (v, tipo) => {
    const { error } = await supabase.from('vendedores').update({ tipo }).eq('id', v.id)
    if (error) return fallo(error)
    await cargar(); toast(`${v.nombre} ahora es ${tipo === 'freelance' ? 'freelance' : 'vinculado'}`)
  }

  const guardarMeta = async v => {
    const valor = Number(fh.meta)
    if (!(valor > 0)) return toast('Escribe un valor mayor que cero')
    setOcupado(true)
    const { error } = await supabase.from('crm_metas').upsert({
      vendedor_id: v.id, periodo: D.mes, meta_ventas: valor, definida_por: 'gerencia', actualizado_en: new Date().toISOString(),
    }, { onConflict: 'vendedor_id,periodo' })
    if (error) return fallo(error)
    await avisarVendedor(v.id, `Gerencia fijó tu meta del mes en ${M(valor)}`)
    await cargar(); setOcupado(false); cerrar(); toast('Meta guardada')
  }

  const guardarMetasProducto = async v => {
    setOcupado(true)
    const filas = D.productos
      .map(p => ({ p, n: Number(fh['mp_' + p.id]) }))
      .filter(x => x.n > 0)
      .map(x => ({ vendedor_id: v.id, periodo: D.mes, producto_id: x.p.id, nombre_producto: x.p.nombre, meta_cantidad: x.n, unidad: x.p.unidad || 'kg' }))
    const { error: e1 } = await supabase.from('crm_metas_producto').delete().eq('vendedor_id', v.id).eq('periodo', D.mes)
    if (e1) return fallo(e1)
    if (filas.length) {
      const { error } = await supabase.from('crm_metas_producto').insert(filas)
      if (error) return fallo(error)
    }
    await avisarVendedor(v.id, 'Gerencia actualizó tus metas por producto')
    await cargar(); setOcupado(false); cerrar(); toast('Metas por producto guardadas')
  }

  const abrirMetasProducto = async v => {
    const { data } = await supabase.from('crm_metas_producto').select('producto_id,meta_cantidad').eq('vendedor_id', v.id).eq('periodo', D.mes)
    const ini = {}
    ;(data || []).forEach(m => { ini['mp_' + m.producto_id] = m.meta_cantidad })
    abrir({ k: 'metasProd', v }, ini)
  }

  const guardarCredito = async c => {
    const lim = Number(fh.limite), dias = Number(fh.dias)
    if (!(lim > 0)) return toast('Escribe el límite de crédito')
    setOcupado(true)
    const { error } = await supabase.from('clientes').update({ limite_credito: lim, dias_credito: dias || 0 }).eq('id', c.id)
    if (error) return fallo(error)
    await avisarVendedor(c.vendedor_id, `Gerencia asignó crédito a ${nomC(c)}: ${M(lim)} a ${dias || 0} días`)
    await act(c.vendedor_id, `Crédito asignado: ${M(lim)} a ${dias || 0} días`, c.id, nomC(c))
    await cargar(); setOcupado(false); cerrar(); toast('Crédito asignado a ' + nomC(c))
  }

  // Asignar, reasignar o quitar el vendedor de un cliente (las ventas viejas conservan su vendedor y su comisión)
  const asignarCliente = async c => {
    const nuevo = fh.vend || null
    if (nuevo === (c.vendedor_id || null)) return cerrar()
    setOcupado(true)
    const { error } = await supabase.from('clientes').update({ vendedor_id: nuevo }).eq('id', c.id)
    if (error) return fallo(error)
    if (c.vendedor_id) await avisarVendedor(c.vendedor_id, `Gerencia te quitó el cliente ${nomC(c)}`)
    if (nuevo) {
      await avisarVendedor(nuevo, `Gerencia te asignó el cliente ${nomC(c)}`)
      await act(nuevo, 'Cliente asignado por Gerencia', c.id, nomC(c))
    }
    await cargar(); setOcupado(false); cerrar()
    toast(nuevo ? `${nomC(c)} ahora es de ${nomVend(nuevo)}` : `${nomC(c)} quedó sin vendedor`)
  }

  // Asigna los clientes sin vendedor al vendedor de su última venta
  const autoAsignar = async () => {
    const sin = D.clientes.filter(c => !c.vendedor_id)
    if (!sin.length) return toast('Todos los clientes ya tienen vendedor')
    setOcupado(true)
    const ultimo = {}
    for (let i = 0; i < sin.length; i += 25) {
      const { data } = await supabase.from('ventas').select('cliente_id,vendedor,creado_en')
        .in('cliente_id', sin.slice(i, i + 25).map(c => c.id)).not('vendedor', 'is', null)
        .order('creado_en', { ascending: false }).limit(1000)
      ;(data || []).forEach(f => { if (!ultimo[f.cliente_id]) ultimo[f.cliente_id] = f.vendedor })
    }
    const porNombre = {}
    D.todosVendedores.forEach(v => { porNombre[(v.nombre || '').trim().toLowerCase()] = v.id })
    const pares = Object.entries(ultimo).map(([cid, nom]) => [cid, porNombre[String(nom).trim().toLowerCase()]]).filter(([, vid]) => vid)
    for (let i = 0; i < pares.length; i += 10) {
      await Promise.all(pares.slice(i, i + 10).map(([cid, vid]) => supabase.from('clientes').update({ vendedor_id: vid }).eq('id', cid)))
    }
    await cargar(); setOcupado(false); cerrar()
    toast(pares.length ? `${pares.length} cliente${pares.length === 1 ? '' : 's'} asignado${pares.length === 1 ? '' : 's'} según su última venta` : 'Ningún cliente sin vendedor tiene ventas con vendedor')
  }

  const aprobar = async p => {
    const { error } = await supabase.from('crm_pedidos').update({ aprobado_en: new Date().toISOString(), aprobado_por: user?.email || 'gerencia' }).eq('id', p.id)
    if (error) return fallo(error)
    await avisarVendedor(p.vendedor_id, `Tu pedido #${p.numero} de ${p.cliente_nombre} fue confirmado`)
    await act(p.vendedor_id, `Pedido #${p.numero} confirmado por Gerencia`, p.cliente_id, p.cliente_nombre)
    await cargar(); toast('Pedido confirmado')
  }

  const rechazar = async p => {
    const { error } = await supabase.from('crm_pedidos').update({ cancelado: true }).eq('id', p.id)
    if (error) return fallo(error)
    await avisarVendedor(p.vendedor_id, `Tu pedido #${p.numero} de ${p.cliente_nombre} fue rechazado`)
    await act(p.vendedor_id, `Pedido #${p.numero} rechazado por Gerencia`, p.cliente_id, p.cliente_nombre)
    await cargar(); cerrar(); toast('Pedido rechazado')
  }

  // Enlazar un pedido con la remisión / factura que se hizo en Ventas
  const abrirEnlace = async p => {
    const { data } = await supabase.from('ventas').select('id,folio,tipo,estado,total,creado_en')
      .eq('cliente_id', p.cliente_id).order('creado_en', { ascending: false }).limit(15)
    const usadas = new Set(D.pedidos.map(x => x.venta_id).filter(Boolean))
    abrir({ k: 'enlace', p, ventas: (data || []).filter(v => v.estado !== 'anulado' && (!usadas.has(v.id) || v.id === p.venta_id)) })
  }
  const enlazar = async (p, venta) => {
    setOcupado(true)
    const { error } = await supabase.from('crm_pedidos').update({ venta_id: venta ? venta.id : null }).eq('id', p.id)
    if (error) return fallo(error)
    if (venta) {
      await avisarVendedor(p.vendedor_id, `Tu pedido #${p.numero} de ${p.cliente_nombre} avanzó (${venta.tipo === 'remision' ? 'remisión' : 'factura'} ${venta.folio})`)
      await act(p.vendedor_id, `Pedido #${p.numero} enlazado con ${venta.folio}`, p.cliente_id, p.cliente_nombre)
    }
    await cargar(); setOcupado(false); cerrar()
    toast(venta ? 'Pedido enlazado: su estado se actualiza solo' : 'Pedido desvinculado')
  }

  // Liquidar comisiones pendientes de un vendedor
  const liquidar = async () => {
    const { vend, total } = hoja
    const filas = hoja.filas.filter(f => f.cobro === 'Pagada')   // solo comisiones de facturas ya cobradas
    if (!filas.length) return toast('No hay comisiones cobradas por liquidar')
    setOcupado(true)
    let egresoId = null
    const cuenta = fh.cuenta || 'efectivo'
    if (vend.tipo === 'freelance') {
      // Freelance: la comisión sale como gasto en Finanzas (Caja → Egresos y Gastos)
      const gasto = {
        tipo_registro: 'gasto', concepto: `Comisiones de ventas — ${vend.nombre} — ${etiquetaPeriodo(periodoP)}`,
        categoria_nombre: 'Comisiones de ventas', metodo_pago: cuenta === 'efectivo' ? 'efectivo' : 'transferencia',
        valor_total: total, monto: total, tipo_cuenta: cuenta, fecha: new Date().toISOString(),
        ...(cuenta === 'efectivo' ? { monto_efectivo: total } : { monto_transferencia_1: total, tipo_cuenta_1: cuenta }),
      }
      const { data, error } = await supabase.from('egresos').insert(gasto).select().single()
      if (error) return fallo(error, 'gasto en Finanzas')
      egresoId = data?.id || null
    }
    const { data: liq, error } = await supabase.from('crm_liquidaciones').insert({
      vendedor_id: vend.id, periodo: `${periodoP.desde.slice(0, 7)}-01`, total,
      forma_pago: vend.tipo === 'freelance' ? 'gasto_finanzas' : 'nomina',
      cuenta: vend.tipo === 'freelance' ? cuenta : null, egreso_id: egresoId, creado_por: user?.email || null,
    }).select().single()
    if (error) return fallo(error, 'liquidación')
    const { error: e2 } = await supabase.from('crm_liquidacion_items').insert(
      filas.map(f => ({ liquidacion_id: liq.id, vendedor_id: vend.id, venta_id: f.id, valor: f.comision }))
    )
    if (e2) return fallo(e2, 'facturas liquidadas')
    await avisarVendedor(vend.id, `Gerencia liquidó ${M(total)} de tus comisiones`)
    setOcupado(false); cerrar(); setTick(t => t + 1)
    toast(vend.tipo === 'freelance' ? `Liquidado ${M(total)}. Gasto creado en Finanzas` : `Liquidado ${M(total)}. Falta pagarlo desde Bonos / Pagos de ${vend.nombre}`)
  }

  const abrirAvisos = async () => {
    abrir({ k: 'avisos', lista: D.notifs })
    const ids = D.notifs.filter(n => !n.leida).map(n => n.id)
    if (ids.length) {
      await supabase.from('crm_notificaciones').update({ leida: true }).in('id', ids)
      setD(d => ({ ...d, notifs: d.notifs.map(n => ({ ...n, leida: true })) }))
    }
  }

  // =========================================================
  // VISTAS
  // =========================================================
  if (!D || !X) return <div className={'crm' + (pc ? ' pc' : '')}><Estilos /><p className="mut" style={{ padding: 20 }}>Cargando panel…</p></div>

  const sinLeer = D.notifs.filter(n => !n.leida).length

  const trk = estado => {
    const i = estado === 'por_aprobar' ? -1 : estado.startsWith('entregado') ? 2 : estado === 'despachado' ? 1 : 0
    const w = estado === 'entregado_pendiente'
    return (
      <div className="trk">
        {['Confirmado', 'Despachado', 'Entregado'].map((s, k) => <div key={s} className={k <= i ? (k === 2 && w ? 'w' : 'd') : ''}><i />{s}</div>)}
      </div>
    )
  }

  const vistaPanel = () => (
    <>
      <Hd t="📈 Panel de gerencia" />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
        <Kp l="Ventas del equipo" v={M(X.totVend)} c="var(--bl)" />
        <Kp l="Cumplimiento" v={X.totMeta > 0 ? F(X.totVend / X.totMeta * 100) : '—'} c="var(--ok)" />
        <Kp l="Cartera total" v={M(X.cartTotal)} c="var(--warn)" />
        <Kp l="Pedidos por confirmar" v={X.porAprobar.length} c="var(--bad)" />
        <Kp l="Prospectos activos" v={X.activos} c="var(--bl)" />
        <Kp l="Cotizaciones aceptadas" v={`${X.aceptadas} de ${D.cotizaciones.length}`} c="var(--ok)" />
      </div>
      <div className="dos">
        <div className="card">
          <b>Ventas por vendedor</b>
          <Barras color="var(--bl)" filas={X.equipo.map(e => [e.v.nombre, e.vend, `${M(e.vend)}${e.meta > 0 ? ' · ' + F(e.pct) : ''}`])} />
          {!X.equipo.length && <div className="mut">Aún no hay vendedores activos.</div>}
        </div>
        <div className="card">
          <b>Alertas</b>
          {Object.entries(X.venc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, v]) => (
            <div className="al bad" style={{ marginTop: 6 }} key={n}>⚠️ {n}: cartera vencida de {M(v)}</div>
          ))}
          {X.porAprobar.length > 0 && <div className="al" style={{ marginTop: 6 }}>🕓 {X.porAprobar.length} pedido{X.porAprobar.length === 1 ? '' : 's'} espera{X.porAprobar.length === 1 ? '' : 'n'} tu confirmación. <button className="lk" onClick={() => { setSubP('aprobar'); ir('pedidos') }}>Verlos</button></div>}
          {!Object.keys(X.venc).length && !X.porAprobar.length && <div className="mut" style={{ marginTop: 6 }}>🎉 Sin alertas por ahora.</div>}
        </div>
      </div>
      {X.sinCredito.length > 0 && (
        <div className="card">
          <b>💳 Clientes de vendedores sin crédito asignado</b>
          {X.sinCredito.slice(0, 8).map(c => (
            <div className="row" style={{ marginTop: 8 }} key={c.id}>
              <span>{nomC(c)}<br /><span className="mut">{c.telefono || 'Sin teléfono'} · de {nomVend(c.vendedor_id)}</span></span>
              <button onClick={() => abrir({ k: 'credito', c }, { limite: '', dias: '30' })}>💳 Asignar crédito</button>
            </div>
          ))}
          {X.sinCredito.length > 8 && <div className="mut" style={{ marginTop: 8 }}>y {X.sinCredito.length - 8} más…</div>}
        </div>
      )}
      <div className="card">
        <b>Actividad reciente del equipo</b>
        {D.actividad.map(a => (
          <div className="mut" style={{ marginTop: 6 }} key={a.id}><b style={{ color: 'var(--ink)' }}>{a.titulo || nomVend(a.vendedor_id)}</b> · {a.texto}</div>
        ))}
        {!D.actividad.length && <div className="mut" style={{ marginTop: 6 }}>Sin actividad todavía.</div>}
      </div>
    </>
  )

  const vistaEquipo = () => (
    <>
      <Hd t="👥 Equipo de ventas" />
      <p className="mut">Aquí defines el tipo de vendedor y sus metas. El vendedor no ve estas opciones. Si es freelance, él mismo elige y cambia su meta.</p>
      <div className="g3">
        {X.equipo.map(({ v, meta, pct, nClientes }) => (
          <div className="card" key={v.id}>
            <div className="row"><b>{v.nombre}</b><span className={'tag ' + (pct >= 100 ? 'ok' : 'warn')}>{meta > 0 ? F(pct) : 'Sin meta'}</span></div>
            <div className="mut">{nClientes} cliente{nClientes === 1 ? '' : 's'} · meta {meta > 0 ? M(meta) : '—'}</div>
            <label style={{ display: 'block', marginTop: 8 }}>Vinculación</label>
            <select value={v.tipo || 'vinculado'} onChange={e => cambiarTipo(v, e.target.value)}>
              <option value="vinculado">Vinculado</option><option value="freelance">Freelance</option>
            </select>
            <div className="mut">Pago: {v.tipo === 'freelance' ? 'Gasto en Finanzas' : 'Nómina · Bonos / Pagos'} · comisión {pactadaTxt(v)} (se configura en Vendedores)</div>
            {v.tipo === 'freelance'
              ? <div className="mut" style={{ marginTop: 8 }}>Meta fijada por el vendedor.</div>
              : <button className="full" onClick={() => abrir({ k: 'meta', v }, { meta: meta || '' })}>🎯 Cambiar meta</button>}
            <button className="full" onClick={() => abrirMetasProducto(v)}>🥓 Metas por producto</button>
          </div>
        ))}
      </div>
      {!X.equipo.length && <div className="card mut">Aún no hay vendedores activos. Créalos en el módulo Vendedores.</div>}
    </>
  )

  const vistaClientes = () => {
    const t = busq.trim().toLowerCase()
    const sinV = D.clientes.filter(c => !c.vendedor_id).length
    const lista = D.clientes.filter(c =>
      (fv === 'todos' || (fv === 'sin' ? !c.vendedor_id : c.vendedor_id === fv)) &&
      (!t || nomC(c).toLowerCase().includes(t) || String(c.telefono || '').includes(t))
    )
    return (
      <>
        <Hd t="🏷️ Clientes y vendedores" />
        <p className="mut">Cada cliente pertenece a un vendedor. Aquí lo asignas, lo cambias o lo dejas sin vendedor. Las ventas ya hechas conservan su vendedor y su comisión.</p>
        <div className="card noprint">
          <input value={busq} onChange={e => setBusq(e.target.value)} placeholder="🔎 Buscar por nombre o teléfono" aria-label="Buscar cliente" />
          <select value={fv} onChange={e => setFv(e.target.value)} aria-label="Filtrar por vendedor">
            <option value="todos">Todos los clientes ({D.clientes.length})</option>
            <option value="sin">Sin vendedor ({sinV})</option>
            {D.vendedores.map(v => <option key={v.id} value={v.id}>De {v.nombre}</option>)}
          </select>
          {sinV > 0 && <button className="full" disabled={ocupado} onClick={() => abrir({ k: 'auto' })}>🪄 Asignar los {sinV} sin vendedor según su última venta</button>}
        </div>
        <div className="lista">
          {lista.slice(0, 60).map(c => (
            <div className="card" key={c.id}>
              <div className="row"><b>{nomC(c)}</b>{c.vendedor_id ? <span className="tag bl">{nomVend(c.vendedor_id)}</span> : <span className="tag warn">Sin vendedor</span>}</div>
              <div className="mut">{[c.municipio, c.telefono].filter(Boolean).join(' · ') || '—'}</div>
              <button className="full" onClick={() => abrir({ k: 'vendCli', c }, { vend: c.vendedor_id || '' })}>🔁 {c.vendedor_id ? 'Cambiar o quitar vendedor' : 'Asignar vendedor'}</button>
            </div>
          ))}
        </div>
        {!lista.length && <div className="card mut">No hay clientes con ese filtro.</div>}
        {lista.length > 60 && <p className="mut">Mostrando 60 de {lista.length}. Usa el buscador para acotar.</p>}
      </>
    )
  }

  const vistaPedidos = () => {
    const lista = subP === 'aprobar' ? X.porAprobar : D.pedidos
    return (
      <>
        <Hd t="📦 Pedidos" />
        <Seg value={subP} onChange={setSubP} opts={[['aprobar', `🕓 Por confirmar (${X.porAprobar.length})`], ['todos', '📦 Todos']]} />
        <p className="mut">Confirma los pedidos nuevos. Después el estado cambia solo: remisión → Despachado; factura de contado → Entregado y pagado; factura a crédito → Entregado pendiente de pago, y pasa a pagado cuando el cliente paga en Cuentas por Cobrar. Al hacer la remisión o factura en Ventas, el pedido confirmado más antiguo del cliente se enlaza solo.</p>
        <div className="lista">
          {lista.map(p => {
            const e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
            return (
              <div className="card" key={p.id}>
                <div className="row"><b>#{p.numero} · {p.cliente_nombre}</b><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
                <div className="row mut"><span>{fechaCorta(p.creado_en)} · {nomVend(p.vendedor_id)}</span><b style={{ color: 'var(--ink)' }}>{M(p.total)}</b></div>
                {trk(p.estado_calculado)}
                {p.estado_calculado === 'por_aprobar' && (
                  <>
                    {vencCli(p.cliente_id) > 0
                      ? <div className="al bad" style={{ marginTop: 8 }}>⚠️ Este cliente tiene cartera vencida de {M(vencCli(p.cliente_id))}.</div>
                      : <div className="mut" style={{ marginTop: 8 }}>Revísalo y confírmalo para que pueda despacharse.</div>}
                    <div className="acts">
                      <button className="pri" onClick={() => aprobar(p)}>✅ Confirmar</button>
                      <button onClick={() => abrir({ k: 'rechazar', p })}>✖️ Rechazar</button>
                    </div>
                  </>
                )}
                {!['por_aprobar', 'cancelado'].includes(p.estado_calculado) && (
                  <button className="full" onClick={() => abrirEnlace(p)}>
                    {p.venta_id ? `🔗 Enlazado con ${p.venta_folio || 'una venta'} · corregir` : '🔗 Enlazar a mano con remisión / factura'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {!lista.length && <div className="card mut">{subP === 'aprobar' ? '🎉 No hay pedidos por aprobar.' : 'Aún no hay pedidos.'}</div>}
      </>
    )
  }

  const vistaPagos = () => {
    const v = D.todosVendedores.find(x => x.id === vsel)
    return (
      <>
        <Hd t="💳 Pago de comisiones" />
        <div className="noprint">
          <select value={vsel} onChange={e => { setPL(null); setVsel(e.target.value) }} aria-label="Vendedor">
            {D.vendedores.map(x => <option key={x.id} value={x.id}>{x.nombre} · {x.tipo === 'freelance' ? 'Freelance' : 'Vinculado'}</option>)}
          </select>
          <SelectorPeriodo value={periodoP} onChange={p => { setPL(null); setPeriodoP(p) }} />
          {v?.tipo === 'freelance' && (
            <>
              <label>Cuenta de donde sale el pago (se crea el gasto en Finanzas)</label>
              <select value={fh.cuentaPago || 'efectivo'} onChange={e => setF('cuentaPago', e.target.value)} aria-label="Cuenta">
                {CUENTAS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
              </select>
            </>
          )}
          <p className="mut">Solo se liquidan las comisiones de facturas que el cliente ya pagó.</p>
        </div>
        {!v && <div className="card mut">Elige un vendedor.</div>}
        {v && !PL && <p className="mut">Calculando planilla…</p>}
        {v && PL && PL.vsel === v.id && PL.clave === clavePeriodo && (
          <CRMPlanilla
            ger vendedor={v} facturas={PL.facturas} periodo={etiquetaPeriodo(periodoP)}
            nPlanilla={`PC-${periodoP.desde.slice(0, 4)}${periodoP.desde.slice(5, 7)}-${(v.nombre || 'V').replace(/\s/g, '').slice(0, 2).toUpperCase()}`}
            meta={PL.meta} vendido={suma(PL.facturas, f => f.total)} pactada={pactadaTxt(v)}
            formaPago={v.tipo === 'freelance' ? 'Gasto en Finanzas' : 'Nómina · Bonos / Pagos'}
            onLiquidar={(filas, total) => abrir({ k: 'liquidar', vend: v, filas, total }, { cuenta: fh.cuentaPago || 'efectivo' })}
          />
        )}
      </>
    )
  }

  // ---------- REPORTES ----------
  const agrupar = (arr, clave, valor) => {
    const m = {}
    arr.forEach(x => { const k = clave(x); m[k] = (m[k] || 0) + (Number(valor(x)) || 0) })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }
  const cobrada = v => v.estado === 'contado' || v.estado_pago === 'Pagada'

  const vistaReportes = () => {
    const volver = <button className="noprint" onClick={() => { setRep(null); setRD(null) }}>← Reportes</button>
    const imprimir = <button className="noprint" onClick={() => window.print()}>🖨️ Imprimir / PDF</button>

    if (!rep) {
      return (
        <>
          <Hd t="📊 Reportes de gerencia" />
          <div className="g3">
            {[['ventas', '📈 Ventas del equipo', 'Por vendedor, mes, cliente y producto; cumplimiento de metas.'],
              ['comis', '💳 Comisiones', 'Causada, cobrada, en espera de cobro y liquidada por vendedor.'],
              ['embudo', '🎯 Embudo comercial', 'Prospectos por etapa, ganados, perdidos y cotizaciones.'],
              ['actividad', '🏃 Actividad del equipo', 'Visitas, llamadas, cobros y check-ins por vendedor.'],
              ['cartera', '💰 Cartera por vendedor', 'Saldo, vencido y clientes con deuda vencida.']].map(x => (
              <div className="card sc" key={x[0]} style={{ cursor: 'pointer' }} onClick={() => setRep(x[0])}><b>{x[1]}</b><div className="mut">{x[2]}</div></div>
            ))}
            <div className="card sc" style={{ opacity: 0.6 }}><b>🗺️ Ventas por ubicación</b><div className="mut">Mapa por departamento, municipio y comuna. Próximamente.</div></div>
          </div>
        </>
      )
    }

    if (rep === 'cartera') {
      const porV = agrupar(D.cartera, v => v.vendedor || 'Sin vendedor', v => v.saldo)
      const venc = c => c.fecha_vencimiento && String(c.fecha_vencimiento).slice(0, 10) < D.hoy
      const vencV = {}
      D.cartera.filter(venc).forEach(c => { const k = c.vendedor || 'Sin vendedor'; vencV[k] = (vencV[k] || 0) + c.saldo })
      const topCli = agrupar(D.cartera.filter(venc), c => c.cliente_nombre || 'Cliente', c => c.saldo).slice(0, 8)
      return (
        <>
          {volver}{imprimir}
          <div className="sheet">
            <Hd t="💰 Cartera por vendedor" />
            <div className="grid">
              <Kp l="Cartera total" v={M(X.cartTotal)} c="var(--warn)" />
              <Kp l="Vencida" v={M(suma(Object.values(vencV).map(v => ({ v })), x => x.v))} c="var(--bad)" />
            </div>
            <div className="card"><b>Saldo por vendedor</b>
              <Barras color="var(--warn)" filas={porV.map(([n, v]) => [n, v, `${M(v)}${vencV[n] ? ' · vencido ' + M(vencV[n]) : ''}`])} />
            </div>
            <div className="card"><b>Clientes con más deuda vencida</b>
              <Barras color="var(--bad)" filas={topCli} />
            </div>
          </div>
        </>
      )
    }

    const sel = <SelectorPeriodo value={periodoR} onChange={p => setPeriodoR(p)} />
    if (!RD) return <>{volver}{sel}<p className="mut">Calculando…</p></>
    const per = etiquetaPeriodo(periodoR)

    if (rep === 'ventas') {
      const vs = RD.ventas, total = suma(vs, v => v.total)
      const kg = suma(RD.items, i => i.cantidad)
      const porMes = agrupar(vs, v => diaDe(v.creado_en).slice(0, 7), v => v.total).sort((a, b) => a[0].localeCompare(b[0]))
      const prods = {}
      RD.items.forEach(i => { const k = i.nombre_producto || 'Producto'; prods[k] = prods[k] || { kg: 0, v: 0 }; prods[k].kg += Number(i.cantidad || 0); prods[k].v += Number(i.subtotal || 0) })
      const topProd = Object.entries(prods).sort((a, b) => b[1].v - a[1].v).slice(0, 8)
      return (
        <>
          {volver}{imprimir}{sel}
          <div className="sheet">
            <Hd t={`📈 Ventas del equipo · ${per}`} />
            <div className="grid">
              <Kp l="Vendido" v={M(total)} c="var(--bl)" />
              <Kp l="Facturas" v={vs.length} c="var(--ok)" />
              <Kp l="Ticket promedio" v={M(vs.length ? total / vs.length : 0)} c="var(--warn)" />
              <Kp l="Kg vendidos" v={Math.round(kg).toLocaleString('es-CO')} c="var(--ac)" />
            </div>
            <div className="card"><b>Por vendedor</b><Barras color="var(--bl)" filas={agrupar(vs, v => v.vendedor || 'Sin vendedor', v => v.total)} /></div>
            {periodoR.tipo === 'mes' && (
              <div className="card"><b>Cumplimiento de meta (mes actual)</b>
                <Barras color="var(--ok)" filas={X.equipo.filter(e => e.meta > 0).map(e => [e.v.nombre, e.pct, `${F(e.pct)} de ${M(e.meta)}`])} />
              </div>
            )}
            {porMes.length > 1 && <div className="card"><b>Por mes</b><BarrasV filas={porMes.map(([k, v]) => [mesCorto(k + '-01'), v])} /></div>}
            <div className="card"><b>Mejores clientes</b><Barras color="var(--ok)" filas={agrupar(vs, v => v.cliente_nombre || 'Mostrador', v => v.total).slice(0, 8)} /></div>
            <div className="card"><b>Productos más vendidos</b>
              <Barras color="var(--ac)" filas={topProd.map(([n, o]) => [n, o.v, `${M(o.v)} · ${Math.round(o.kg * 10) / 10} kg`])} />
            </div>
          </div>
        </>
      )
    }

    if (rep === 'comis') {
      const liq = new Set(RD.liq.map(l => l.venta_id))
      const filas = D.vendedores.map(vd => {
        const mias = RD.ventas.filter(v => v.vendedor === vd.nombre)
        const com = x => Number(x.comision_valor || 0)
        return {
          vd, n: mias.length, venta: suma(mias, v => v.total), causada: suma(mias, com),
          cobrada: suma(mias.filter(cobrada), com), espera: suma(mias.filter(v => !cobrada(v)), com),
          liquidada: suma(mias.filter(v => liq.has(v.id)), com),
          porLiq: suma(mias.filter(v => cobrada(v) && !liq.has(v.id)), com),
        }
      })
      const T = k => suma(filas, f => f[k])
      return (
        <>
          {volver}{imprimir}{sel}
          <div className="sheet">
            <Hd t={`💳 Comisiones · ${per}`} />
            <div className="grid">
              <Kp l="Causada" v={M(T('causada'))} c="var(--bl)" />
              <Kp l="En espera de cobro" v={M(T('espera'))} c="var(--warn)" />
              <Kp l="Por liquidar (ya cobrada)" v={M(T('porLiq'))} c="var(--bad)" />
              <Kp l="Liquidada" v={M(T('liquidada'))} c="var(--ok)" />
            </div>
            <div className="tw">
              <table className="xl">
                <thead><tr><th>Vendedor</th><th className="n">Facturas</th><th className="n">Ventas</th><th className="n">Comisión causada</th><th className="n">Cobrada</th><th className="n">En espera</th><th className="n">Liquidada</th><th className="n">Por liquidar</th></tr></thead>
                <tbody>
                  {filas.map(f => (
                    <tr key={f.vd.id}><td>{f.vd.nombre}</td><td className="n">{f.n}</td><td className="n">{M(f.venta)}</td><td className="n">{M(f.causada)}</td><td className="n">{M(f.cobrada)}</td><td className="n">{M(f.espera)}</td><td className="n">{M(f.liquidada)}</td><td className="n">{M(f.porLiq)}</td></tr>
                  ))}
                  <tr className="tot"><td>TOTAL</td><td className="n">{T('n')}</td><td className="n">{M(T('venta'))}</td><td className="n">{M(T('causada'))}</td><td className="n">{M(T('cobrada'))}</td><td className="n">{M(T('espera'))}</td><td className="n">{M(T('liquidada'))}</td><td className="n">{M(T('porLiq'))}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )
    }

    if (rep === 'embudo') {
      const act = RD.prospectos.filter(p => !['ganado', 'perdido'].includes(p.etapa))
      const ganados = RD.prospectos.filter(p => p.etapa === 'ganado' && enPeriodo(p.actualizado_en, periodoR))
      const perdidos = RD.prospectos.filter(p => p.etapa === 'perdido' && enPeriodo(p.actualizado_en, periodoR))
      const acept = RD.cotizaciones.filter(c => c.estado === 'aceptada').length
      const motivos = agrupar(perdidos, p => p.motivo_perdida || 'Sin motivo', () => 1)
      const etapas = [['nuevo', '🌱 Nuevo'], ['contactado', '📞 Contactado'], ['cotizado', '🧾 Cotizado'], ['negociacion', '🤝 Negociación']]
      return (
        <>
          {volver}{imprimir}{sel}
          <div className="sheet">
            <Hd t={`🎯 Embudo comercial · ${per}`} />
            <div className="grid">
              <Kp l="Prospectos activos" v={act.length} c="var(--bl)" />
              <Kp l="Ganados" v={ganados.length} c="var(--ok)" />
              <Kp l="Perdidos" v={perdidos.length} c="var(--bad)" />
              <Kp l="Cotizaciones aceptadas" v={RD.cotizaciones.length ? Math.round(acept / RD.cotizaciones.length * 100) + ' %' : '—'} c="var(--warn)" />
            </div>
            <div className="card"><b>Prospectos activos por etapa</b>
              <Barras color="var(--bl)" filas={etapas.map(([id, t]) => { const n = act.filter(p => p.etapa === id).length; return [t, n, String(n)] })} />
            </div>
            <div className="tw">
              <table className="xl">
                <thead><tr><th>Vendedor</th><th className="n">Activos</th><th className="n">Ganados</th><th className="n">Perdidos</th><th className="n">Cotizaciones</th><th className="n">Aceptadas</th></tr></thead>
                <tbody>
                  {D.vendedores.map(vd => (
                    <tr key={vd.id}>
                      <td>{vd.nombre}</td>
                      <td className="n">{act.filter(p => p.vendedor_id === vd.id).length}</td>
                      <td className="n">{ganados.filter(p => p.vendedor_id === vd.id).length}</td>
                      <td className="n">{perdidos.filter(p => p.vendedor_id === vd.id).length}</td>
                      <td className="n">{RD.cotizaciones.filter(c => c.vendedor_id === vd.id).length}</td>
                      <td className="n">{RD.cotizaciones.filter(c => c.vendedor_id === vd.id && c.estado === 'aceptada').length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card"><b>Motivos de pérdida</b><Barras color="var(--bad)" filas={motivos.map(([k, n]) => [k, n, String(n)])} /></div>
          </div>
        </>
      )
    }

    // actividad
    const cuenta = (vid, tipo) => RD.agenda.filter(e => e.vendedor_id === vid && (!tipo || e.tipo === tipo)).length
    return (
      <>
        {volver}{imprimir}{sel}
        <div className="sheet">
          <Hd t={`🏃 Actividad del equipo · ${per}`} />
          <div className="tw">
            <table className="xl">
              <thead><tr><th>Vendedor</th><th className="n">Visitas</th><th className="n">Llamadas</th><th className="n">Cobros</th><th className="n">Seguimientos</th><th className="n">Check-ins con ubicación</th></tr></thead>
              <tbody>
                {D.vendedores.map(vd => (
                  <tr key={vd.id}>
                    <td>{vd.nombre}</td><td className="n">{cuenta(vd.id, 'visita')}</td><td className="n">{cuenta(vd.id, 'llamada')}</td>
                    <td className="n">{cuenta(vd.id, 'cobro')}</td><td className="n">{cuenta(vd.id, 'seguimiento')}</td>
                    <td className="n">{RD.agenda.filter(e => e.vendedor_id === vd.id && e.checkin_en).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>🗒️ Últimos movimientos</h2>
          {RD.actividad.map(a => (
            <div className="card mut" key={a.id}><b style={{ color: 'var(--ink)' }}>{nomVend(a.vendedor_id)}</b> · {a.titulo ? a.titulo + ': ' : ''}{a.texto}<br /><span style={{ fontSize: 12 }}>{fechaCorta(a.creado_en)}</span></div>
          ))}
          {!RD.actividad.length && <p className="mut">Sin movimientos en este período.</p>}
        </div>
      </>
    )
  }

  // =========================================================
  // HOJAS
  // =========================================================
  const renderHoja = () => {
    if (!hoja) return null
    switch (hoja.k) {
      case 'avisos':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🔔 Avisos</h2>
            {hoja.lista.map(n => <div className="al" key={n.id}>🔔 {n.texto}<div className="mut" style={{ fontSize: 12 }}>{fechaCorta(n.creado_en)}</div></div>)}
            {!hoja.lista.length && <p className="mut">Sin avisos.</p>}
            <button className="full" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )
      case 'vendCli':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🔁 Vendedor de {nomC(hoja.c)}</h2>
            <select value={fh.vend || ''} onChange={e => setF('vend', e.target.value)} aria-label="Vendedor">
              <option value="">— Sin vendedor —</option>
              {D.vendedores.map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}
            </select>
            <p className="mut">El cliente deja de aparecer en el portal del vendedor anterior. Sus ventas viejas no cambian.</p>
            <button className="pri full" disabled={ocupado} onClick={() => asignarCliente(hoja.c)}>💾 Guardar</button>
          </Hoja>
        )
      case 'auto':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🪄 Asignar según la última venta</h2>
            <p className="mut">Cada cliente sin vendedor se asigna al vendedor que le hizo su última venta. Los que nunca han comprado con vendedor quedan igual. Después puedes ajustar uno por uno.</p>
            <button className="pri full" disabled={ocupado} onClick={autoAsignar}>✅ Asignar</button>
            <button className="full" onClick={cerrar}>Cancelar</button>
          </Hoja>
        )
      case 'credito':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>💳 Crédito · {nomC(hoja.c)}</h2>
            <label>Límite de crédito</label>
            <input type="number" inputMode="numeric" value={fh.limite || ''} onChange={e => setF('limite', e.target.value)} placeholder="0" />
            <label>Días de crédito</label>
            <input type="number" inputMode="numeric" value={fh.dias || ''} onChange={e => setF('dias', e.target.value)} placeholder="Ej. 30" />
            <button className="pri full" disabled={ocupado} onClick={() => guardarCredito(hoja.c)}>💾 Guardar crédito</button>
          </Hoja>
        )
      case 'meta':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🎯 Meta de {hoja.v.nombre}</h2>
            <input type="number" inputMode="numeric" value={fh.meta || ''} onChange={e => setF('meta', e.target.value)} />
            <button className="pri full" disabled={ocupado} onClick={() => guardarMeta(hoja.v)}>💾 Guardar meta</button>
          </Hoja>
        )
      case 'metasProd':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🥓 Metas por producto · {hoja.v.nombre}</h2>
            <p className="mut">Cantidad que debe vender este mes. Deja vacío lo que no aplique.</p>
            {D.productos.map(p => (
              <div key={p.id}>
                <label>{p.nombre} ({p.unidad || 'kg'})</label>
                <input type="number" inputMode="numeric" value={fh['mp_' + p.id] || ''} onChange={e => setF('mp_' + p.id, e.target.value)} />
              </div>
            ))}
            {!D.productos.length && <p className="mut">No hay productos terminados.</p>}
            <button className="pri full" disabled={ocupado} onClick={() => guardarMetasProducto(hoja.v)}>💾 Guardar</button>
          </Hoja>
        )
      case 'rechazar':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>✖️ ¿Rechazar el pedido #{hoja.p.numero}?</h2>
            <p className="mut">{hoja.p.cliente_nombre} · {M(hoja.p.total)}. El vendedor recibirá un aviso.</p>
            <button className="pri full" onClick={() => rechazar(hoja.p)}>Sí, rechazar</button>
            <button className="full" onClick={cerrar}>No, volver</button>
          </Hoja>
        )
      case 'enlace':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🔗 Enlazar pedido #{hoja.p.numero}</h2>
            <p className="mut">Normalmente se enlaza solo al hacer la remisión o factura. Úsalo para corregirlo si se enlazó con otra venta del cliente.</p>
            {hoja.ventas.map(v => (
              <div className="card row" key={v.id}>
                <span><b>{v.folio}</b> · {v.tipo === 'remision' ? '🚚 Remisión' : '🧾 Factura'}<br /><span className="mut">{fechaCorta(v.creado_en)} · {M(v.total)}</span></span>
                <button className={v.id === hoja.p.venta_id ? '' : 'pri'} disabled={ocupado || v.id === hoja.p.venta_id} onClick={() => enlazar(hoja.p, v)}>
                  {v.id === hoja.p.venta_id ? 'Enlazada' : 'Enlazar'}
                </button>
              </div>
            ))}
            {!hoja.ventas.length && <p className="mut">Este cliente no tiene remisiones ni facturas disponibles. Hazla primero en Ventas.</p>}
            {hoja.p.venta_id && <button className="full" disabled={ocupado} onClick={() => enlazar(hoja.p, null)}>Quitar enlace</button>}
            <button className="lk" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )
      case 'liquidar': {
        const { vend, filas, total } = hoja
        const fr = vend.tipo === 'freelance'
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>💸 Liquidar a {vend.nombre}</h2>
            <div className="card"><span className="cap">Total a liquidar</span><div className="big">{M(total)}</div><div className="mut">{filas.length} factura{filas.length === 1 ? '' : 's'} pendiente{filas.length === 1 ? '' : 's'}</div></div>
            {fr ? (
              <>
                <p className="mut">Se creará un gasto de comisiones en Finanzas (Caja → Egresos y Gastos).</p>
                <label>Cuenta de donde sale</label>
                <select value={fh.cuenta || 'efectivo'} onChange={e => setF('cuenta', e.target.value)}>
                  {CUENTAS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
                </select>
              </>
            ) : (
              <p className="mut">Es vinculado: la comisión queda liquidada y se paga con su nómina, desde Bonos / Pagos.</p>
            )}
            <button className="pri full" disabled={ocupado} onClick={liquidar}>✅ Confirmar liquidación</button>
            <button className="full" onClick={cerrar}>Cancelar</button>
          </Hoja>
        )
      }
      default: return null
    }
  }

  const contenido = tab === 'panel' ? vistaPanel() : tab === 'equipo' ? vistaEquipo() : tab === 'clientes' ? vistaClientes() : tab === 'pedidos' ? vistaPedidos() : tab === 'pagos' ? vistaPagos() : vistaReportes()

  const navEl = (
    <nav className="cnav noprint">
      {TABS.map(([id, nombre, icono]) => (
        <button key={id} className={tab === id ? 'on' : ''} onClick={() => ir(id)}>{icono}<br />{nombre}</button>
      ))}
    </nav>
  )

  return (
    <div className={'crm' + (pc ? ' pc' : '')}>
      <Estilos />
      <div className="row noprint" style={{ marginBottom: 6 }}>
        <span className="mut">Gerencia · {nombreMes(D.mes)}</span>
        <button onClick={abrirAvisos}>🔔 Avisos{sinLeer ? ` (${sinLeer})` : ''}</button>
      </div>
      {D.fallos.length > 0 && (
        <div className="al bad noprint">
          ⚠️ No pude leer: {D.fallos.map(f => f.split(':')[0]).join(', ')}. ¿Ya corriste <b>crm_fase1.sql</b> y <b>crm_fase2.sql</b>?
          <div className="mut" style={{ fontSize: 11 }}>{D.fallos[0]}</div>
        </div>
      )}
      {pc && navEl}
      {contenido}
      {!pc && navEl}
      {renderHoja()}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </div>
  )
}