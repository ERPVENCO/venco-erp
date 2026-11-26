// saldosCaja.js — FUENTE ÚNICA de saldos por cuenta.
//
// Antes, Saldos, Extracto y Balance calculaban los saldos cada uno por su lado y por eso no cuadraban.
// Ahora todos leen de aquí:
//   - cargarMovimientos()  junta ingresos, egresos, transferencias y saldos iniciales en una lista de movimientos por cuenta
//   - resumenPorCuenta()   saldo inicial / entradas / salidas / transferencias / saldo final de un rango de fechas
//
// Regla de saldo: cada cuenta arranca en su saldo inicial (a la fecha en que se registró) y suma los movimientos
// de esa fecha en adelante. Lo anterior a esa fecha ya está incluido en el saldo inicial.
//
// LEE (solo lectura): ingresos, egresos, ventas, transferencias, saldos_iniciales. No escribe nada.
import { supabase } from './supabase'

// Mismas cuentas que Finanzas.jsx (si agregas una cuenta allá, agrégala aquí también)
export const CUENTAS = { '1': 'Bancolombia Yohe', '2': 'Bancolombia Manu', '3': 'Nequi Yohe' }
export const TODAS_CUENTAS = ['efectivo', ...Object.keys(CUENTAS)]
export const NOMBRE_CUENTA = (k) => (k === 'efectivo' ? 'Efectivo' : CUENTAS[k] || k)

// Compras guarda "transferencia cuenta 1" en metodo_pago (sin columna de cuenta)
export const cuentaDeMetodo = (m) => { const x = /transferencia cuenta (\d)/i.exec(m || ''); return x ? x[1] : null }

// Si viene solo la fecha (YYYY-MM-DD) se deja igual; si viene con hora, se pasa a fecha de Colombia
export const dia = (f) => {
  const t = String(f)
  if (t.length <= 10) return t
  const d = new Date(t)
  return isNaN(d) ? t.slice(0, 10) : d.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

async function traerTodo(tabla, cols = '*') {
  let todo = []
  let desde = 0
  while (true) {
    const { data, error } = await supabase.from(tabla).select(cols).order('id').range(desde, desde + 999)
    if (error) throw error
    todo = todo.concat(data || [])
    if (!data || data.length < 1000) break
    desde += 1000
  }
  return todo
}

// Une todo en UNA lista de movimientos por cuenta. monto > 0 entra plata a la cuenta, monto < 0 sale.
export async function cargarMovimientos() {
  const [ing, egr, tra, sal, ven] = await Promise.all([
    traerTodo('ingresos'),
    traerTodo('egresos'),
    supabase.from('transferencias').select('*').then(r => { if (r.error) throw r.error; return r.data || [] }),
    supabase.from('saldos_iniciales').select('*').then(r => { if (r.error) throw r.error; return r.data || [] }),
    traerTodo('ventas', 'id, tipo_cuenta'),
  ])

  const ventasMap = Object.fromEntries(ven.map(v => [v.id, v]))
  const saldos = Object.fromEntries(sal.map(s => [s.cuenta, s]))
  const movs = []

  for (const s of sal) {
    movs.push({ fecha: dia(s.fecha), cuenta: s.cuenta, tipo: 'Saldo inicial', detalle: 'Saldo inicial', monto: Number(s.saldo) || 0 })
  }

  for (const i of ing) {
    // Efectivo manda: un ingreso en efectivo nunca va a una cuenta bancaria. Si no, se usa la cuenta del ingreso,
    // luego la de su venta, y si no hay ninguna, se cuenta como efectivo.
    const esEfectivo = String(i.metodo_pago || '').toLowerCase() === 'efectivo'
    movs.push({
      fecha: dia(i.fecha),
      cuenta: esEfectivo ? 'efectivo' : (i.tipo_cuenta || ventasMap[i.venta_id]?.tipo_cuenta || 'efectivo'),
      tipo: 'Ingreso',
      detalle: i.concepto || 'Venta',
      monto: Number(i.monto) || 0,
    })
  }

  for (const e of egr) {
    const tipo = e.nomina_pago_id ? 'Nómina' : e.tipo_registro === 'gasto' ? 'Gasto' : e.tipo_registro === 'abono_cxp' ? 'Abono CxP' : e.tipo_registro === 'egreso' ? 'Egreso' : 'Compra'
    const detalle = e.recibe || e.detalle || e.concepto || '—'
    const push = (cuenta, monto) => { if (monto) movs.push({ fecha: dia(e.fecha), cuenta, tipo, detalle, monto: -Number(monto) }) }
    if (e.monto_efectivo || e.monto_transferencia_1 || e.monto_transferencia_2) {
      push('efectivo', e.monto_efectivo)
      if (e.tipo_cuenta_1) push(e.tipo_cuenta_1, e.monto_transferencia_1)
      if (e.tipo_cuenta_2) push(e.tipo_cuenta_2, e.monto_transferencia_2)
    } else {
      push(e.tipo_cuenta || cuentaDeMetodo(e.metodo_pago) || 'efectivo', e.monto)
    }
  }

  for (const t of tra) {
    const monto = Number(t.monto) || 0
    movs.push({ fecha: dia(t.fecha), cuenta: t.cuenta_origen, tipo: 'Transferencia', detalle: `Pasó a ${NOMBRE_CUENTA(t.cuenta_destino)}${t.nota ? ' — ' + t.nota : ''}`, monto: -monto })
    movs.push({ fecha: dia(t.fecha), cuenta: t.cuenta_destino, tipo: 'Transferencia', detalle: `Viene de ${NOMBRE_CUENTA(t.cuenta_origen)}${t.nota ? ' — ' + t.nota : ''}`, monto })
  }

  // Lo anterior a la fecha del saldo inicial de cada cuenta ya está incluido en ese saldo.
  const validos = movs
    .filter(m => m.tipo === 'Saldo inicial' || !saldos[m.cuenta] || m.fecha >= dia(saldos[m.cuenta].fecha))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.tipo === 'Saldo inicial' ? -1 : 0) - (b.tipo === 'Saldo inicial' ? -1 : 0)))

  return { movs: validos, saldos, transferencias: tra }
}

// Resumen por cuenta de un rango de fechas (desde / hasta en formato YYYY-MM-DD):
//   apertura       = saldo al empezar el rango (el saldo inicial cuenta como apertura si ya había arrancado)
//   entradas       = ingresos del rango
//   salidas        = egresos, gastos, compras, nómina y abonos del rango
//   transferencias = neto de transferencias entre cuentas del rango (suma 0 entre todas las cuentas)
//   cierre         = apertura + entradas − salidas + transferencias  (= saldo de la cuenta al final del rango)
export function resumenPorCuenta(movs, desde, hasta) {
  const vacio = () => ({ apertura: 0, entradas: 0, salidas: 0, transferencias: 0, cierre: 0 })
  const r = {}
  for (const k of TODAS_CUENTAS) r[k] = vacio()
  for (const m of movs) {
    if (!r[m.cuenta]) r[m.cuenta] = vacio()
    const x = r[m.cuenta]
    if (m.tipo === 'Saldo inicial') { if (m.fecha <= hasta) x.apertura += m.monto; continue }
    if (m.fecha < desde) x.apertura += m.monto
    else if (m.fecha <= hasta) {
      if (m.tipo === 'Transferencia') x.transferencias += m.monto
      else if (m.monto >= 0) x.entradas += m.monto
      else x.salidas += -m.monto
    }
  }
  for (const k of Object.keys(r)) r[k].cierre = r[k].apertura + r[k].entradas - r[k].salidas + r[k].transferencias
  return r
}
