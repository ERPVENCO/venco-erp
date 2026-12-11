import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from './supabase'
import CRMCatalogo, { precioLista, nombreLista } from './CRMCatalogo'
import {
  Estilos, Hd, Hoja, Kp, FechaRapida, SelectorPeriodo, periodoInicial, etiquetaPeriodo, enPeriodo,
  M, hoyISO, diaDe, sumaDias, fechaCorta, linkWhatsApp, WA_EMPRESA, linkWhatsAppNum,
  EST_PEDIDO, EST_COT,
} from './crmComun'

// =========================================================
// PORTAL DEL CLIENTE (pensado para el celular)
// Inicio · Pedidos (con catálogo) · Cotizaciones · Estado de cuenta · Pagos y facturas
// - Ve solo SU información (ventas, pedidos y cotizaciones con su cliente_id).
// - El catálogo muestra únicamente los precios de su lista (clientes.lista_precio, asignada por Gerencia).
// - Sus pedidos quedan "por confirmar" y avisan a su vendedor y a Gerencia.
// =========================================================

// Logo en SVG (usa los colores del diseño, no depende de ningún archivo)
const Logo = () => (
  <svg viewBox="0 0 60 60" width="44" height="44" aria-label="Ahumados M&Y" role="img">
    <rect width="60" height="60" rx="8" style={{ fill: 'var(--ac)' }} />
    <text x="30" y="33" textAnchor="middle" fontSize="19" fontWeight="700" style={{ fill: 'var(--bg)' }} fontFamily="Archivo,sans-serif">M&amp;Y</text>
    <rect x="16" y="40" width="28" height="2" style={{ fill: 'var(--gold)' }} />
    <text x="30" y="52" textAnchor="middle" fontSize="6.5" letterSpacing="1" style={{ fill: 'var(--bg)' }} fontFamily="Archivo,sans-serif">AHUMADOS</text>
  </svg>
)
const EMPRESA = 'Ahumados M&Y'

const TABS = [['inicio', 'Inicio', '🏠'], ['pedidos', 'Pedidos', '📦'], ['cot', 'Cotizaciones', '🧾'], ['cuenta', 'Cuenta', '📄'], ['pagos', 'Pagos', '💳']]

const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente'
const suma = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0)
const dias = (desde, hasta) => Math.floor((new Date(hasta) - new Date(String(desde).slice(0, 10))) / 86400000)

async function enLotes(tabla, columna, ids, columnas) {
  const res = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase.from(tabla).select(columnas).in(columna, ids.slice(i, i + 100))
    if (data) res.push(...data)
  }
  return res
}

export default function CRMCliente({ cliente, vistaPrueba = false, pc = false }) {
  const [tab, setTab] = useState('inicio')
  const [D, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [hoja, setHoja] = useState(null)
  const [form, setForm] = useState(null)          // pedido en edición
  const [periodo, setPeriodo] = useState(periodoInicial())
  const [ocupado, setOcupado] = useState(false)
  const [fp, setFp] = useState({ monto: '', forma: 'Transferencia', venta: '', nota: '' })   // reporte de pago

  const toast = m => { setAviso(m); setTimeout(() => setAviso(''), 3000) }
  const cerrar = () => setHoja(null)
  const ir = t => { setTab(t); setHoja(null); window.scrollTo(0, 0) }
  const fallo = (e, ctx) => { toast(`Error${ctx ? ' (' + ctx + ')' : ''}: ${e.message}`); setOcupado(false) }

  const lista = Number(cliente.lista_precio) || 1

  // ---------------------------------------------------------
  // Carga
  // ---------------------------------------------------------
  const cargar = useCallback(async () => {
    const hoy = hoyISO(), cid = cliente.id
    const fallos = []
    const q = async (nombre, p) => {
      const r = await p
      if (r.error) { fallos.push(`${nombre}: ${r.error.message}`); return [] }
      return r.data || []
    }
    const [ventas, pedidos, cotizaciones, productos, asesor, ovrRows] = await Promise.all([
      q('ventas', supabase.from('ventas').select('id,folio,tipo,total,estado,estado_pago,creado_en,fecha_vencimiento')
        .eq('cliente_id', cid).eq('tipo', 'venta').neq('estado', 'anulado').order('creado_en', { ascending: false }).limit(800)),
      q('vista_crm_pedidos', supabase.from('vista_crm_pedidos').select('*').eq('cliente_id', cid).order('creado_en', { ascending: false }).limit(100)),
      q('crm_cotizaciones', supabase.from('crm_cotizaciones').select('*, crm_cotizacion_items(*)').eq('cliente_id', cid).order('creado_en', { ascending: false }).limit(50)),
      q('productos', supabase.from('productos').select('*').eq('tipo_inventario', 'producto_terminado').order('nombre')),
      cliente.vendedor_id
        ? q('vendedores', supabase.from('vendedores').select('id,nombre,telefono').eq('id', cliente.vendedor_id))
        : Promise.resolve([]),
      q('crm_precios_cliente', supabase.from('crm_precios_cliente').select('producto_id,lista').eq('cliente_id', String(cid)).limit(5000)),
    ])
    const ingresos = await enLotes('ingresos', 'venta_id', ventas.map(v => v.id), '*')
    const pagado = {}
    ingresos.forEach(i => { pagado[i.venta_id] = (pagado[i.venta_id] || 0) + Number(i.monto || 0) })
    const saldo = {}
    ventas.filter(v => v.estado === 'credito' && v.estado_pago !== 'Pagada')
      .forEach(v => { saldo[v.id] = Math.max(0, Number(v.total || 0) - (pagado[v.id] || 0)) })

    // Lista de cada producto: excepciones por producto (crm_precios_cliente) o, si no hay, la lista general del cliente
    const ovr = {}
    ovrRows.forEach(r => { ovr[String(r.producto_id)] = Number(r.lista) })
    setD({
      hoy, ventas, ingresos, pagado, saldo, pedidos, cotizaciones, fallos, ovr,
      productos: productos.filter(p => p.activo !== false && precioLista(p, ovr[String(p.id)] || lista) > 0),
      asesor: asesor[0] || null,
    })
  }, [cliente.id, cliente.vendedor_id, lista])

  useEffect(() => { setD(null); cargar() }, [cargar])

  // ---------------------------------------------------------
  // Cálculos
  // ---------------------------------------------------------
  const X = useMemo(() => {
    if (!D) return null
    const abiertas = D.ventas.filter(v => (D.saldo[v.id] || 0) > 0)
      .sort((a, b) => String(a.fecha_vencimiento || a.creado_en).localeCompare(String(b.fecha_vencimiento || b.creado_en)))
    const venc = v => v.fecha_vencimiento && String(v.fecha_vencimiento).slice(0, 10) < D.hoy
    const saldoTotal = suma(abiertas, v => D.saldo[v.id])
    const vencido = suma(abiertas.filter(venc), v => D.saldo[v.id])
    const limite = Number(cliente.limite_credito || 0)
    const enCurso = D.pedidos.filter(p => !['cancelado', 'entregado_pagado'].includes(p.estado_calculado))
    const porResponder = D.cotizaciones.filter(c => c.estado === 'enviada' && !(c.vigencia_hasta && c.vigencia_hasta < D.hoy))
    return { abiertas, venc, saldoTotal, vencido, limite, cupo: Math.max(0, limite - saldoTotal), enCurso, porResponder }
  }, [D, cliente.limite_credito])

  // ---------------------------------------------------------
  // Utilidades de escritura
  // ---------------------------------------------------------
  const avisar = async (vendedor_id, texto) => {
    if (vendedor_id) await supabase.from('crm_notificaciones').insert({ para: 'vendedor', vendedor_id, texto })
    await supabase.from('crm_notificaciones').insert({ para: 'gerencia', vendedor_id: vendedor_id || null, texto })
  }
  const act = async (vendedor_id, texto) => {
    if (!vendedor_id) return
    await supabase.from('crm_actividad').insert({ vendedor_id, cliente_id: cliente.id, titulo: nomC(cliente), texto })
  }

  // ---------------------------------------------------------
  // Acciones
  // ---------------------------------------------------------
  const prod = id => D.productos.find(p => String(p.id) === String(id))
  const listaProd = id => D.ovr[String(id)] || lista

  const abrirForm = () => {
    setForm({ lineas: [], entrega: sumaDias(D.hoy, 1), obs: '' })
    setHoja(null); setTab('form'); window.scrollTo(0, 0)
  }
  // Carga el último pedido para revisarlo y enviarlo (los precios pueden haber cambiado)
  const repetirUltimo = async () => {
    const ult = D.pedidos.find(p => p.estado_calculado !== 'cancelado')
    if (!ult) return toast('Aún no tienes pedidos para repetir')
    const { data } = await supabase.from('crm_pedido_items').select('*').eq('pedido_id', ult.id)
    const ok = [], fuera = []
    ;(data || []).forEach(i => {
      if (prod(i.producto_id)) ok.push({ producto_id: i.producto_id, cantidad: String(i.cantidad), lista: listaProd(i.producto_id) })
      else fuera.push(i.nombre_producto)
    })
    if (!ok.length) return toast('Los productos de tu último pedido ya no están disponibles')
    setForm({ lineas: ok, entrega: sumaDias(D.hoy, 1), obs: '' }); setHoja(null); setTab('form'); window.scrollTo(0, 0)
    toast(fuera.length ? `Cargué el pedido #${ult.numero}; ${fuera.length} producto${fuera.length === 1 ? '' : 's'} ya no está${fuera.length === 1 ? '' : 'n'} disponible${fuera.length === 1 ? '' : 's'}. Revisa y envía` : `Pedido #${ult.numero} cargado. Revisa y envía`)
  }

  // El cliente avisa que pagó; la empresa lo verifica y lo registra en Cuentas por Cobrar (no cambia la cartera por sí solo)
  const abrirPago = () => { setFp({ monto: '', forma: 'Transferencia', venta: '', nota: '' }); setHoja({ k: 'pago' }) }
  const enviarPago = async () => {
    const monto = Number(fp.monto)
    if (!(monto > 0)) return toast('Escribe el valor que pagaste')
    setOcupado(true)
    const fac = fp.venta ? D.ventas.find(v => String(v.id) === String(fp.venta)) : null
    const texto = `${nomC(cliente)} reporta un pago de ${M(monto)} por ${fp.forma}${fac ? ' de la factura ' + fac.folio : ''}${fp.nota ? ' · ' + fp.nota : ''}. Verifícalo y regístralo en Cuentas por Cobrar`
    await avisar(cliente.vendedor_id, texto)
    await act(cliente.vendedor_id, `Pago reportado por el cliente: ${M(monto)} (${fp.forma})`)
    setOcupado(false); cerrar()
    toast('Listo: avisamos a tu asesor y a la empresa para verificarlo')
  }

  const totForm = () => form.lineas.reduce((a, l) => a + precioLista(prod(l.producto_id), listaProd(l.producto_id)) * Number(l.cantidad || 0), 0)

  const enviarPedido = async () => {
    const lineas = form.lineas.filter(l => prod(l.producto_id) && Number(l.cantidad) > 0)
    if (!lineas.length) return toast('Agrega al menos un producto')
    if (!cliente.vendedor_id) return toast('Tu cuenta aún no tiene un asesor asignado. Comunícate con la empresa para hacer tu pedido')
    const items = lineas.map(l => {
      const p = prod(l.producto_id), cant = Number(l.cantidad), lp = listaProd(l.producto_id), pu = precioLista(p, lp)
      return { producto_id: p.id, nombre_producto: p.nombre, cantidad: cant, unidad: p.unidad || 'kg', precio_unitario: pu, subtotal: pu * cant, lista_precio: lp }
    })
    const total = suma(items, i => i.subtotal)
    setOcupado(true)
    const { data: ped, error } = await supabase.from('crm_pedidos').insert({
      vendedor_id: cliente.vendedor_id, cliente_id: cliente.id, cliente_nombre: nomC(cliente), total,
      fecha_entrega: form.entrega || null,
      observaciones: '🛍️ Pedido hecho por el cliente' + (form.obs ? ' · ' + form.obs : ''),
      requiere_aprobacion: true,
    }).select().single()
    if (error) return fallo(error, 'pedido')
    const { error: e2 } = await supabase.from('crm_pedido_items').insert(items.map(i => ({ ...i, pedido_id: ped.id })))
    if (e2) return fallo(e2, 'ítems')
    const venc = X.vencido > 0 ? ' (cliente con cartera vencida)' : ''
    await avisar(cliente.vendedor_id, `Nuevo pedido #${ped.numero} de ${nomC(cliente)} hecho por el cliente, por ${M(total)}: espera la confirmación de Gerencia${venc}`)
    await act(cliente.vendedor_id, `Pedido #${ped.numero} hecho por el cliente (${M(total)})`)
    await cargar(); setOcupado(false); setForm(null); setTab('pedidos')
    abrir({ k: 'pedOk', numero: ped.numero })
  }

  const abrir = h => setHoja(h)

  const verPedido = async p => {
    const { data } = await supabase.from('crm_pedido_items').select('*').eq('pedido_id', p.id)
    abrir({ k: 'pedDet', p, items: data || [] })
  }

  const cancelarPedido = async p => {
    setOcupado(true)
    const { data, error } = await supabase.from('crm_pedidos').delete().eq('id', p.id).is('aprobado_en', null).is('venta_id', null).select()
    if (error) return fallo(error)
    if (!data.length) { setOcupado(false); cerrar(); await cargar(); return toast('Este pedido ya fue confirmado y no se puede cancelar. Comunícate con la empresa') }
    await avisar(cliente.vendedor_id, `${nomC(cliente)} canceló el pedido #${p.numero}`)
    await act(cliente.vendedor_id, `Pedido #${p.numero} cancelado por el cliente`)
    await cargar(); setOcupado(false); cerrar(); toast('Pedido cancelado')
  }

  const aceptarCot = async cot => {
    setOcupado(true)
    const vid = cot.vendedor_id || cliente.vendedor_id
    const { data: ped, error } = await supabase.from('crm_pedidos').insert({
      vendedor_id: vid, cliente_id: cliente.id, cliente_nombre: nomC(cliente), cotizacion_id: cot.id,
      total: cot.total, fecha_entrega: sumaDias(D.hoy, 1), observaciones: '🛍️ Cotización aceptada por el cliente', requiere_aprobacion: true,
    }).select().single()
    if (error) return fallo(error, 'pedido')
    const items = (cot.crm_cotizacion_items || []).map(i => ({
      pedido_id: ped.id, producto_id: i.producto_id, nombre_producto: i.nombre_producto, cantidad: i.cantidad,
      unidad: i.unidad, precio_unitario: i.precio_unitario, subtotal: i.subtotal, lista_precio: i.lista_precio || 1,
    }))
    if (items.length) await supabase.from('crm_pedido_items').insert(items)
    await supabase.from('crm_cotizaciones').update({ estado: 'aceptada' }).eq('id', cot.id)
    await avisar(vid, `${nomC(cliente)} aceptó la cotización #${cot.numero}: pedido #${ped.numero} por ${M(cot.total)} espera la confirmación de Gerencia`)
    await act(vid, `Cotización #${cot.numero} aceptada por el cliente → pedido #${ped.numero}`)
    await cargar(); setOcupado(false); cerrar(); setTab('pedidos')
    abrir({ k: 'pedOk', numero: ped.numero })
  }

  // ---------------------------------------------------------
  // Auxiliares de presentación
  // ---------------------------------------------------------
  if (!D || !X) return <div className="crm"><Estilos /><p className="mut" style={{ padding: 20 }}>Cargando tu portal…</p></div>

  const trk = estado => {
    const i = estado === 'por_aprobar' ? -1 : estado.startsWith('entregado') ? 2 : estado === 'despachado' ? 1 : 0
    const w = estado === 'entregado_pendiente'
    return (
      <div className="trk">
        {['Confirmado', 'Despachado', 'Entregado'].map((s, k) => <div key={s} className={k <= i ? (k === 2 && w ? 'w' : 'd') : ''}><i />{s}</div>)}
      </div>
    )
  }

  const cobro = v => {
    const s = D.saldo[v.id] || 0
    if (s <= 0) return ['Pagada', 'ok']
    return X.venc(v) ? [`Vencida ${dias(v.fecha_vencimiento, D.hoy)} d`, 'bad'] : ['Por vencer', 'warn']
  }

  // Pagos recibidos: abonos registrados; las ventas de contado sin abono registrado cuentan como pagadas el día de la venta
  const pagos = (() => {
    const fol = {}; D.ventas.forEach(v => { fol[v.id] = v })
    const conAbono = new Set(D.ingresos.map(i => i.venta_id))
    const filas = D.ingresos.map(i => ({
      fecha: i.fecha || i.creado_en, folio: fol[i.venta_id]?.folio || '—', monto: Number(i.monto || 0),
      forma: i.metodo_pago || i.forma_pago || i.metodo || '',
    }))
    D.ventas.filter(v => v.estado === 'contado' && !conAbono.has(v.id))
      .forEach(v => filas.push({ fecha: v.creado_en, folio: v.folio, monto: Number(v.total || 0), forma: 'Contado' }))
    return filas.filter(f => f.fecha).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
  })()

  // ---------- INICIO ----------
  const vistaInicio = () => {
    const nVenc = X.abiertas.filter(X.venc).length
    const a = D.asesor
    const tel = a?.telefono ? String(a.telefono).replace(/\D/g, '') : ''
    return (
      <>
        <Hd t={`Hola, ${(cliente.encargado || nomC(cliente)).split(' ')[0]} 👋`} />
        <div className="dos"><div>
          <div className="card">
            <span className="cap">💰 Saldo pendiente</span>
            <div className="big">{M(X.saldoTotal)}</div>
            {X.limite > 0 && <div className="mut">Cupo disponible {M(X.cupo)}</div>}
          </div>
          {nVenc > 0 && (
            <div className="al bad">⚠️ Tienes {nVenc === 1 ? 'una factura vencida' : `${nVenc} facturas vencidas`} ({M(X.vencido)}). Ponte al día para que despachemos sin demoras.</div>
          )}
          <div className="acts">
            <button className="pri" onClick={abrirForm}>🛒 Hacer un pedido</button>
            <button onClick={repetirUltimo}>🔁 Repetir último pedido</button>
            <button onClick={() => ir('cuenta')}>📄 Mi estado de cuenta</button>
          </div>
          <div className="card">
            <span className="cap">👨‍💼 Tu asesor</span>
            {a ? (
              <>
                <div className="row"><b>{a.nombre}</b><span className="tag ok">Disponible</span></div>
                {tel ? (
                  <div className="acts">
                    <a href={'tel:' + tel}><button>📞 Llamar</button></a>
                    <button onClick={() => window.open(linkWhatsApp(a.telefono, `Hola ${a.nombre}, soy ${nomC(cliente)}.`), '_blank')}>💬 WhatsApp</button>
                  </div>
                ) : <div className="mut">Aún no tiene un teléfono registrado. Escríbenos por los canales de la empresa.</div>}
              </>
            ) : (
              <>
                <div className="mut">Aún no tienes un asesor asignado. Escríbenos y te atendemos:</div>
                <div className="acts">
                  {WA_EMPRESA.map(([t, n]) => (
                    <button key={n} onClick={() => window.open(linkWhatsAppNum(n, `Hola, soy ${nomC(cliente)}.`), '_blank')}>💬 {t}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div><div>
          <div className="grid">
            <Kp l="Vencido" v={M(X.vencido)} c="var(--bad)" />
            <Kp l="Pedidos en curso" v={X.enCurso.length} c="var(--bl)" />
          </div>
          {X.porResponder.length > 0 && (
            <div className="al">🧾 Tienes {X.porResponder.length} cotización{X.porResponder.length === 1 ? '' : 'es'} por responder. <button className="lk" onClick={() => ir('cot')}>Verlas</button></div>
          )}
          <h2>📦 Pedidos en curso</h2>
          {X.enCurso.slice(0, 4).map(p => {
            const e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
            return (
              <div className="card" key={p.id} style={{ cursor: 'pointer' }} onClick={() => verPedido(p)}>
                <div className="row"><b>#{p.numero}</b><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
                <div className="row mut"><span>{fechaCorta(p.creado_en)}</span><b style={{ color: 'var(--ink)' }}>{M(p.total)}</b></div>
                {trk(p.estado_calculado)}
              </div>
            )
          })}
          {!X.enCurso.length && <p className="mut">No tienes pedidos en curso.</p>}
        </div></div>
      </>
    )
  }

  // ---------- PEDIDOS ----------
  const vistaPedidos = () => (
    <>
      <div className="row"><h1>📦 Mis pedidos</h1><button className="pri" onClick={abrirForm}>➕ Nuevo</button></div>
      <div className="lista">
        {D.pedidos.map(p => {
          const e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
          return (
            <div className="card" key={p.id} style={{ cursor: 'pointer' }} onClick={() => verPedido(p)}>
              <div className="row"><b>#{p.numero}</b><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
              <div className="row mut"><span>{fechaCorta(p.creado_en)}{p.fecha_entrega ? ' · entrega ' + fechaCorta(p.fecha_entrega) : ''}</span><b style={{ color: 'var(--ink)' }}>{M(p.total)}</b></div>
              {trk(p.estado_calculado)}
            </div>
          )
        })}
      </div>
      {!D.pedidos.length && <p className="mut">Aún no has hecho pedidos. Toca ➕ Nuevo para el primero.</p>}
    </>
  )

  const vistaForm = () => {
    const t = totForm()
    return (
      <>
        <button onClick={() => { setForm(null); ir('pedidos') }}>← Volver</button>
        <Hd t="🛒 Nuevo pedido" />
        <div className="dos"><div>
          {X.vencido > 0 && <div className="al bad">⚠️ Tienes {M(X.vencido)} vencidos. Tu pedido queda por confirmar por la empresa y puede demorarse hasta que te pongas al día.</div>}
          <div className="mut">Estos son tus precios. Toca un producto para agregarlo.</div>
          <CRMCatalogo
            productos={D.productos}
            permitidas={[lista]}
            permDe={id => [listaProd(id)]}
            lineas={form.lineas}
            onLineas={ls => setForm(f => ({ ...f, lineas: ls }))}
            lista={lista}
            onLista={() => {}}
            ocultarStock
            ocultarLista
          />
        </div><div>
          <div className="card">
            <label>Fecha de entrega</label>
            <FechaRapida value={form.entrega} onChange={v => setForm(f => ({ ...f, entrega: v }))} />
            <label>Observaciones</label>
            <textarea rows={2} value={form.obs} onChange={e => setForm(f => ({ ...f, obs: e.target.value }))} placeholder="Ej: entregar antes de las 11 a. m." />
          </div>
          <div className="card">
            <div className="row"><b>Total</b><b className="big" style={{ fontSize: 22 }}>{M(t)}</b></div>
            <div className="mut">Tu pedido queda por confirmar. Te avisamos por aquí cuando la empresa lo confirme.</div>
          </div>
          <button className="pri full" disabled={ocupado} onClick={enviarPedido}>🛒 Enviar pedido</button>
        </div></div>
      </>
    )
  }

  // ---------- COTIZACIONES ----------
  const vistaCot = () => (
    <>
      <Hd t="🧾 Mis cotizaciones" />
      <div className="lista">
        {D.cotizaciones.map(q => {
          const vencida = q.estado === 'enviada' && q.vigencia_hasta && q.vigencia_hasta < D.hoy
          const est = EST_COT[vencida ? 'vencida' : q.estado] || EST_COT.borrador
          const puede = q.estado === 'enviada' && !vencida
          return (
            <div className="card" key={q.id}>
              <div className="row"><b>#{q.numero}</b><span className={'tag ' + est.c}>{est.t}</span></div>
              {(q.crm_cotizacion_items || []).map(i => (
                <div className="row mut" key={i.id}><span>{i.nombre_producto} · {i.cantidad} {i.unidad}</span><span>{M(i.subtotal)}</span></div>
              ))}
              {Number(q.descuento) > 0 && <div className="row mut"><span>Descuento</span><span>-{M(q.descuento)}</span></div>}
              <div className="row" style={{ marginTop: 6 }}><b>Total {M(q.total)}</b>{q.vigencia_hasta && <span className="mut">vigente hasta {fechaCorta(q.vigencia_hasta)}</span>}</div>
              {puede
                ? <button className="pri full" onClick={() => abrir({ k: 'aceptar', cot: q })}>✅ Aceptar y hacer pedido</button>
                : <div className="mut">{q.estado === 'aceptada' ? 'Ya la aceptaste: quedó como pedido.' : 'Esta cotización ya no está vigente.'}</div>}
            </div>
          )
        })}
      </div>
      {!D.cotizaciones.length && <p className="mut">Todavía no tienes cotizaciones.</p>}
    </>
  )

  // ---------- ESTADO DE CUENTA (hoja tipo Excel con logo) ----------
  const descargarCSV = () => {
    const filas = [
      [EMPRESA + ' - Estado de cuenta'], ['Cliente', nomC(cliente)], ['NIT / Cédula', cliente.cedula_nit || ''], ['Fecha', D.hoy], [],
      ['Fecha', 'Factura', 'Vence', 'Total', 'Abonado', 'Saldo', 'Estado'],
      ...X.abiertas.map(v => [diaDe(v.creado_en), v.folio, v.fecha_vencimiento ? String(v.fecha_vencimiento).slice(0, 10) : '', Number(v.total || 0), D.pagado[v.id] || 0, D.saldo[v.id] || 0, cobro(v)[0]]),
      ['', '', '', '', 'Saldo total', X.saldoTotal, ''],
    ]
    const csv = '\uFEFF' + filas.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `estado_cuenta_${nomC(cliente).replace(/\s+/g, '_')}.csv`
    a.click()
  }

  const vistaCuenta = () => {
    const fechaLarga = new Date(D.hoy + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
    const cond = (Number(cliente.dias_credito) > 0 || Number(cliente.limite_credito) > 0) ? 'Crédito a 30 días' : 'Contado'
    const pedDe = v => D.pedidos.find(p => p.venta_id === v.id)
    const porVencer = Math.max(0, X.saldoTotal - X.vencido)
    return (
      <>
        <div className="row noprint">
          <h1>📄 Estado de cuenta</h1>
          <span>
            <button onClick={() => window.print()}>🖨️ Imprimir / PDF</button>{' '}
            <button onClick={descargarCSV}>⬇️ Excel</button>{' '}
            <button className="pri" onClick={abrirPago}>💸 Reportar pago</button>
          </span>
        </div>
        <div className="sheet">
          <div className="row" style={{ alignItems: 'center', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Logo />
              <div><b style={{ fontSize: 18 }}>{EMPRESA}</b><div className="mut">ESTADO DE CUENTA</div></div>
            </div>
            <div className="mut" style={{ textAlign: 'right' }}>Emitido el {fechaCorta(D.hoy)}</div>
          </div>
          <div className="info">
            <div><span>Cliente</span>{nomC(cliente)}</div>
            <div><span>NIT / Cédula</span>{cliente.cedula_nit || '—'}</div>
            <div><span>Asesor comercial</span>{D.asesor?.nombre || '—'}</div>
            <div><span>Fecha de corte</span>{fechaLarga}</div>
            <div><span>Condición de pago</span>{cond}{X.limite > 0 ? ` · cupo ${M(X.limite)}` : ''}</div>
            <div><span>Teléfono</span>{cliente.telefono || '—'}</div>
          </div>
          <div className="tw">
            <table className="xl">
              <thead>
                <tr><th>Documento</th><th>Pedido</th><th>Fecha</th><th>Vence</th><th className="n">Valor</th><th className="n">Abonos</th><th className="n">Saldo</th><th className="n">Días vencida</th><th>Estado</th></tr>
              </thead>
              <tbody>
                {X.abiertas.map(v => {
                  const vc = X.venc(v), ped = pedDe(v)
                  return (
                    <tr key={v.id}>
                      <td>{v.folio}</td><td>{ped ? '#' + ped.numero : '—'}</td><td>{fechaCorta(v.creado_en)}</td>
                      <td>{v.fecha_vencimiento ? fechaCorta(v.fecha_vencimiento) : '—'}</td>
                      <td className="n">{M(v.total)}</td><td className="n">{M(D.pagado[v.id] || 0)}</td><td className="n">{M(D.saldo[v.id])}</td>
                      <td className="n">{vc ? dias(v.fecha_vencimiento, D.hoy) : '—'}</td>
                      <td>{vc ? 'Vencida' : 'Por vencer'}</td>
                    </tr>
                  )
                })}
                {!X.abiertas.length && <tr><td colSpan={9} className="mut">🎉 No tienes facturas pendientes.</td></tr>}
                <tr className="tot">
                  <td colSpan={4}>TOTAL</td><td className="n">{M(suma(X.abiertas, v => v.total))}</td>
                  <td className="n">{M(suma(X.abiertas, v => D.pagado[v.id] || 0))}</td><td className="n">{M(X.saldoTotal)}</td><td /><td />
                </tr>
              </tbody>
            </table>
          </div>
          <div className="sum">
            <div><span>Vencido</span><b>{M(X.vencido)}</b></div>
            <div><span>Por vencer</span><b>{M(porVencer)}</b></div>
            <div className="f"><span>Total a pagar</span><b>{M(X.saldoTotal)}</b></div>
          </div>
          <h2>Últimos pagos</h2>
          <div className="tw">
            <table className="xl">
              <thead><tr><th>Fecha</th><th>Factura</th><th>Forma</th><th className="n">Valor</th></tr></thead>
              <tbody>
                {pagos.slice(0, 10).map((p, k) => <tr key={k}><td>{fechaCorta(p.fecha)}</td><td>{p.folio}</td><td>{p.forma || '—'}</td><td className="n">{M(p.monto)}</td></tr>)}
                {!pagos.length && <tr><td colSpan={4} className="mut">Aún no hay pagos registrados.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </>
    )
  }

  // ---------- PAGOS Y FACTURAS ----------
  const vistaPagos = () => {
    const facts = D.ventas.filter(v => enPeriodo(v.creado_en, periodo))
    const pagosP = pagos.filter(p => enPeriodo(p.fecha, periodo))
    const facturado = suma(facts, v => v.total)
    const recibido = suma(pagosP, p => p.monto)
    const per = etiquetaPeriodo(periodo)
    return (
      <>
        <div className="row noprint"><h1>💳 Pagos y facturas</h1><button onClick={() => window.print()}>🖨️ Imprimir / PDF</button></div>
        <div className="noprint"><SelectorPeriodo value={periodo} onChange={setPeriodo} /></div>
        <div className="sheet">
          <Hd t={`Reporte · ${per}`} />
          <div className="grid">
            <Kp l="Facturado" v={M(facturado)} c="var(--bl)" />
            <Kp l="Pagado" v={M(recibido)} c="var(--ok)" />
            <Kp l="Saldo pendiente hoy" v={M(X.saldoTotal)} c="var(--warn)" />
          </div>
          <h2>Facturas</h2>
          <div className="tw">
            <table className="xl">
              <thead><tr><th>Fecha</th><th>Factura</th><th className="n">Total</th><th className="n">Saldo</th><th>Estado</th></tr></thead>
              <tbody>
                {facts.map(v => (
                  <tr key={v.id}><td>{fechaCorta(v.creado_en)}</td><td>{v.folio}</td><td className="n">{M(v.total)}</td><td className="n">{M(D.saldo[v.id] || 0)}</td><td>{cobro(v)[0]}</td></tr>
                ))}
                {!facts.length && <tr><td colSpan={5} className="mut">Sin facturas en este período.</td></tr>}
                <tr className="tot"><td colSpan={2}>TOTAL</td><td className="n">{M(facturado)}</td><td /><td /></tr>
              </tbody>
            </table>
          </div>
          <h2>Pagos realizados</h2>
          <div className="tw">
            <table className="xl">
              <thead><tr><th>Fecha</th><th>Factura</th><th>Forma</th><th className="n">Valor</th></tr></thead>
              <tbody>
                {pagosP.map((p, k) => <tr key={k}><td>{fechaCorta(p.fecha)}</td><td>{p.folio}</td><td>{p.forma || '—'}</td><td className="n">{M(p.monto)}</td></tr>)}
                {!pagosP.length && <tr><td colSpan={4} className="mut">Sin pagos en este período.</td></tr>}
                <tr className="tot"><td colSpan={3}>TOTAL PAGADO</td><td className="n">{M(recibido)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </>
    )
  }

  // ---------- HOJAS ----------
  const renderHoja = () => {
    if (!hoja) return null
    switch (hoja.k) {
      case 'pago':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>💸 Reportar un pago</h2>
            <p className="mut">Avisa a tu asesor y a la empresa. Tu saldo se actualiza cuando verifiquen el pago.</p>
            <label>Valor pagado</label>
            <input type="number" inputMode="numeric" value={fp.monto} onChange={e => setFp(f => ({ ...f, monto: e.target.value }))} placeholder="0" />
            <label>Forma de pago</label>
            <select value={fp.forma} onChange={e => setFp(f => ({ ...f, forma: e.target.value }))}>
              {['Transferencia', 'Efectivo', 'Consignación', 'Otro'].map(x => <option key={x}>{x}</option>)}
            </select>
            <label>Factura (opcional)</label>
            <select value={fp.venta} onChange={e => setFp(f => ({ ...f, venta: e.target.value }))}>
              <option value="">Sin especificar</option>
              {X.abiertas.map(v => <option key={v.id} value={v.id}>{v.folio} · saldo {M(D.saldo[v.id])}</option>)}
            </select>
            <label>Nota (opcional)</label>
            <textarea rows={2} value={fp.nota} onChange={e => setFp(f => ({ ...f, nota: e.target.value }))} placeholder="Ej: transferencia Bancolombia, ref. 12345" />
            <button className="pri full" disabled={ocupado} onClick={enviarPago}>📨 Enviar aviso de pago</button>
          </Hoja>
        )
      case 'pedOk':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🕓 Pedido #{hoja.numero} enviado</h2>
            <p className="mut">Quedó por confirmar. Avisamos a tu asesor y a la empresa. Puedes seguir su estado en Pedidos.</p>
            <button className="pri full" onClick={cerrar}>Listo</button>
          </Hoja>
        )
      case 'aceptar':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>✅ Aceptar la cotización #{hoja.cot.numero}</h2>
            <p className="mut">Se creará un pedido por {M(hoja.cot.total)} que queda por confirmar por la empresa.</p>
            <button className="pri full" disabled={ocupado} onClick={() => aceptarCot(hoja.cot)}>Sí, hacer el pedido</button>
            <button className="full" onClick={cerrar}>Todavía no</button>
          </Hoja>
        )
      case 'cancelar':
        return (
          <Hoja onClose={cerrar}>
            <h2 style={{ marginTop: 0 }}>🗑️ ¿Cancelar el pedido #{hoja.p.numero}?</h2>
            <p className="mut">{M(hoja.p.total)}. Se avisará a tu asesor.</p>
            <button className="pri full" disabled={ocupado} onClick={() => cancelarPedido(hoja.p)}>Sí, cancelar pedido</button>
            <button className="full" onClick={cerrar}>No, volver</button>
          </Hoja>
        )
      case 'pedDet': {
        const p = hoja.p, e = EST_PEDIDO[p.estado_calculado] || EST_PEDIDO.confirmado
        return (
          <Hoja onClose={cerrar}>
            <div className="row"><h2 style={{ margin: 0 }}>Pedido #{p.numero}</h2><span className={'tag ' + e.c}>{e.e} {e.t}</span></div>
            <p className="mut">{fechaCorta(p.creado_en)}{p.fecha_entrega ? ' · entrega ' + fechaCorta(p.fecha_entrega) : ''}</p>
            {trk(p.estado_calculado)}
            <div className="card" style={{ marginTop: 10 }}>
              {hoja.items.map(i => <div className="row" key={i.id}><span>{i.nombre_producto} · {i.cantidad} {i.unidad}</span><b>{M(i.subtotal)}</b></div>)}
              <div className="row" style={{ marginTop: 6 }}><b>Total</b><b>{M(p.total)}</b></div>
            </div>
            {p.observaciones && <p className="mut">📝 {p.observaciones}</p>}
            {p.venta_folio && <p className="mut">Factura / remisión: {p.venta_folio}</p>}
            {p.estado_calculado === 'por_aprobar' && !p.venta_id
              ? <button className="full" onClick={() => abrir({ k: 'cancelar', p })}>🗑️ Cancelar pedido</button>
              : <p className="mut">Ya fue confirmado: para cambiarlo comunícate con la empresa.</p>}
            <button className="full" onClick={cerrar}>Cerrar</button>
          </Hoja>
        )
      }
      default: return null
    }
  }

  // =========================================================
  const contenido =
    tab === 'inicio' ? vistaInicio() :
    tab === 'pedidos' ? vistaPedidos() :
    tab === 'form' ? (form ? vistaForm() : vistaPedidos()) :
    tab === 'cot' ? vistaCot() :
    tab === 'cuenta' ? vistaCuenta() : vistaPagos()

  const tabNav = tab === 'form' ? 'pedidos' : tab

  const navEl = (
    <nav className="cnav noprint">
      {TABS.map(([id, nombre, icono]) => (
        <button key={id} className={tabNav === id ? 'on' : ''} onClick={() => ir(id)}>{icono}<br />{nombre}</button>
      ))}
    </nav>
  )

  return (
    <div className={'crm' + (pc ? ' pc' : '')}>
      <Estilos />
      <style>{`.crm .info{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--gold);border-left:1px solid var(--gold);margin-bottom:12px}
.crm .info div{padding:6px 9px;border-right:1px solid var(--gold);border-bottom:1px solid var(--gold);font-size:13px;font-weight:500}
.crm .info span{display:block;color:var(--mut);font-size:11px;font-weight:400}
.crm .sum{margin:12px 0 0 auto;max-width:310px;border:1px solid var(--gold)}
.crm .sum div{display:flex;justify-content:space-between;padding:6px 9px;border-bottom:1px solid var(--line);font-size:13px}
.crm .sum .f{background:var(--head);font-weight:700}`}</style>
      <div className="row noprint" style={{ marginBottom: 6 }}>
        <span className="mut">{nomC(cliente)}{vistaPrueba ? ' · vista de prueba' : ''}</span>
      </div>
      {D.fallos.length > 0 && (
        <div className="al bad noprint">
          ⚠️ No pude leer: {D.fallos.map(f => f.split(':')[0]).join(', ')}. ¿Ya corriste <b>crm_fase4.sql</b>?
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