// cuentasMotor.js — Ahumados M&Y
// MOTOR ÚNICO de saldos por cuenta. Lo usan: Cuentas y saldos, Extracto y Balance (Finanzas.jsx).
// Una sola regla para todos, así las cifras no pueden diferir entre pantallas.
//
// REGLA DE LA CUENTA DE CADA MOVIMIENTO
//  · Ingreso en efectivo            -> Efectivo.
//  · Ingreso por banco              -> su tipo_cuenta, o el de la venta. Si no hay ninguno -> "Sin cuenta asignada"
//                                      (se ve en rojo y se corrige con ✎ Editar en Caja → Ingresos).
//  · Egreso                         -> se reparte según monto_efectivo / monto_transferencia_1 / monto_transferencia_2.
//                                      Si no hay reparto: efectivo, o su cuenta; si no se sabe la cuenta -> "Sin cuenta asignada".
//  · Transferencia entre cuentas    -> sale de una cuenta y entra a la otra.
//
// SALDO DE UNA CUENTA = saldo inicial + movimientos desde la fecha de ese saldo (inclusive).
//  · El saldo inicial vale al INICIO de su fecha (los movimientos de ese día se suman).
//  · Lo anterior a esa fecha se ignora para el saldo (no se borra: sigue en los reportes de ventas e ingresos).
//  · Una cuenta sin saldo inicial arranca en $0 en la fecha del saldo inicial más antiguo.
import { supabase } from './supabase'

export const CUENTAS = { '1': 'Bancolombia Yohe', '2': 'Bancolombia Manu', '3': 'Nequi Yohe' }
export const SIN_CUENTA = 'sin_cuenta'
export const TODAS_CUENTAS = ['efectivo', ...Object.keys(CUENTAS)]
export const NOMBRE_CUENTA = (k) => (k === 'efectivo' ? 'Efectivo' : k === SIN_CUENTA ? 'Sin cuenta asignada' : CUENTAS[k] || String(k))

// Fecha de hoy en hora de Colombia (evita que después de las 7 pm cuente como mañana)
export const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
export const fmt = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')

// Convierte cualquier fecha a "YYYY-MM-DD" (día de Colombia).
// Si viene sin zona horaria se respeta tal cual (así no se corre un día); si trae zona (Z o -05:00) se pasa a hora de Bogotá.
export const dia = (f) => {
  const t = String(f || '').trim()
  if (!t) return ''
  if (t.length <= 10) return t
  if (/^\d{4}-\d{2}-\d{2}/.test(t) && !/(Z|[+-]\d{2}(:?\d{2})?)$/.test(t.slice(10))) return t.slice(0, 10)
  const d = new Date(t)
  return isNaN(d) ? t.slice(0, 10) : d.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

export const esEfectivo = (m) => String(m || '').trim().toLowerCase() === 'efectivo'

// Compras guarda "transferencia cuenta 1" en metodo_pago (sin columna de cuenta). Esto saca el número.
export const cuentaDeMetodo = (m) => { const x = /transferencia cuenta (\d)/i.exec(m || ''); return x ? x[1] : null }

const limpiarCuenta = (c) => {
  const x = String(c ?? '').trim().toLowerCase()
  return x && x !== 'null' && x !== 'undefined' ? x : ''
}

// Cuenta a la que pertenece un ingreso. ventasMap = { [venta_id]: { tipo_cuenta } } (opcional)
export function cuentaDeIngreso(i, ventasMap = {}) {
  if (esEfectivo(i.metodo_pago)) return 'efectivo'
  const t = limpiarCuenta(i.tipo_cuenta) || limpiarCuenta(ventasMap[i.venta_id]?.tipo_cuenta)
  if (t) return t
  // Sin método de pago registrado (datos viejos) se asume efectivo; con método de banco y sin cuenta, se marca para corregir
  return String(i.metodo_pago || '').trim() ? SIN_CUENTA : 'efectivo'
}

// Reparto de un egreso por cuenta: [{ cuenta, monto }]
export function partesEgreso(e) {
  const total = Number(e.monto) || 0
  const ef = Number(e.monto_efectivo) || 0
  const t1 = Number(e.monto_transferencia_1) || 0
  const t2 = Number(e.monto_transferencia_2) || 0
  const partes = []
  if (ef || t1 || t2) {
    if (ef) partes.push({ cuenta: 'efectivo', monto: ef })
    if (t1) partes.push({ cuenta: limpiarCuenta(e.tipo_cuenta_1) || limpiarCuenta(e.tipo_cuenta) || cuentaDeMetodo(e.metodo_pago) || SIN_CUENTA, monto: t1 })
    if (t2) partes.push({ cuenta: limpiarCuenta(e.tipo_cuenta_2) || SIN_CUENTA, monto: t2 })
    const resto = total - (ef + t1 + t2)
    if (resto > 0.5) partes.push({ cuenta: SIN_CUENTA, monto: resto }) // el reparto no suma el total: se muestra para corregirlo
    return partes
  }
  if (!total) return []
  if (esEfectivo(e.metodo_pago)) return [{ cuenta: 'efectivo', monto: total }]
  const c = limpiarCuenta(e.tipo_cuenta) || cuentaDeMetodo(e.metodo_pago)
  if (c) return [{ cuenta: c, monto: total }]
  return [{ cuenta: String(e.metodo_pago || '').trim() ? SIN_CUENTA : 'efectivo', monto: total }]
}

// Trae todas las filas de una tabla (Supabase entrega máximo 1000 por consulta)
export async function traerTodo(tabla, cols = '*') {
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

const leer = (tabla) => supabase.from(tabla).select('*').then((r) => { if (r.error) throw r.error; return r.data || [] })

// Une ingresos, egresos, transferencias y saldos iniciales en UNA lista de movimientos por cuenta.
// monto > 0 entra plata a la cuenta, monto < 0 sale.
export async function cargarMovimientos() {
  const [ing, egr, tra, sal, ven] = await Promise.all([
    traerTodo('ingresos'),
    traerTodo('egresos'),
    leer('transferencias'),
    leer('saldos_iniciales'),
    traerTodo('ventas', 'id, tipo_cuenta'),
  ])

  const ventasMap = Object.fromEntries(ven.map((v) => [v.id, v]))
  const saldos = Object.fromEntries(sal.map((s) => [limpiarCuenta(s.cuenta), s]))
  const movs = []

  for (const s of sal) {
    movs.push({ fecha: dia(s.fecha), cuenta: limpiarCuenta(s.cuenta), tipo: 'Saldo inicial', detalle: 'Saldo inicial', monto: Number(s.saldo) || 0 })
  }

  for (const i of ing) {
    movs.push({ fecha: dia(i.fecha), cuenta: cuentaDeIngreso(i, ventasMap), tipo: 'Ingreso', detalle: i.concepto || 'Venta', monto: Number(i.monto) || 0 })
  }

  for (const e of egr) {
    const tipo = e.nomina_pago_id ? 'Nómina' : e.tipo_registro === 'gasto' ? 'Gasto' : e.tipo_registro === 'abono_cxp' ? 'Abono CxP' : e.tipo_registro === 'abono_obligacion' ? 'Abono obligación' : e.tipo_registro === 'egreso' ? 'Egreso' : 'Compra'
    const detalle = e.recibe || e.detalle || e.concepto || '—'
    for (const p of partesEgreso(e)) {
      movs.push({ fecha: dia(e.fecha), cuenta: p.cuenta, tipo, detalle, monto: -p.monto })
    }
  }

  for (const t of tra) {
    const monto = Number(t.monto) || 0
    const origen = limpiarCuenta(t.cuenta_origen)
    const destino = limpiarCuenta(t.cuenta_destino)
    movs.push({ fecha: dia(t.fecha), cuenta: origen, tipo: 'Transferencia', detalle: `Pasó a ${NOMBRE_CUENTA(destino)}${t.nota ? ' — ' + t.nota : ''}`, monto: -monto })
    movs.push({ fecha: dia(t.fecha), cuenta: destino, tipo: 'Transferencia', detalle: `Viene de ${NOMBRE_CUENTA(origen)}${t.nota ? ' — ' + t.nota : ''}`, monto })
  }

  // Fecha desde la que cuenta cada cuenta: la de su saldo inicial; si no tiene, la del saldo inicial más antiguo.
  const fechaCorte = sal.map((s) => dia(s.fecha)).filter(Boolean).sort()[0] || null
  const arranque = (cuenta) => (saldos[cuenta] ? dia(saldos[cuenta].fecha) : fechaCorte)

  const validos = movs
    .filter((m) => m.tipo === 'Saldo inicial' || !arranque(m.cuenta) || m.fecha >= arranque(m.cuenta))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.tipo === 'Saldo inicial' ? -1 : 0) - (b.tipo === 'Saldo inicial' ? -1 : 0)))

  return { movs: validos, saldos, transferencias: tra, raw: { ing, egr }, fechaCorte }
}

export const saldoDeCuenta = (movs, cuenta) => movs.filter((m) => m.cuenta === cuenta).reduce((s, m) => s + m.monto, 0)

// Balance por cuenta en un período [desde, hasta] (fechas "YYYY-MM-DD"):
//   ini = saldo al empezar el período (si el saldo inicial se registró dentro del período, se cuenta como inicial)
//   ent = ingresos · sal = egresos · tr = transferencias (neto) · fin = saldo al cerrar el período
export function calcularBalancePorCuenta(movs, desde, hasta) {
  const cuentas = [...new Set([...TODAS_CUENTAS, ...movs.map((m) => m.cuenta)])]
  return cuentas.map((c) => {
    const mc = movs.filter((m) => m.cuenta === c)
    const antes = mc.filter((m) => m.fecha < desde).reduce((s, m) => s + m.monto, 0)
    const rango = mc.filter((m) => m.fecha >= desde && m.fecha <= hasta)
    const saldoReg = rango.filter((m) => m.tipo === 'Saldo inicial').reduce((s, m) => s + m.monto, 0)
    const ent = rango.filter((m) => m.tipo === 'Ingreso').reduce((s, m) => s + m.monto, 0)
    const sal = -rango.filter((m) => m.tipo !== 'Ingreso' && m.tipo !== 'Transferencia' && m.tipo !== 'Saldo inicial').reduce((s, m) => s + m.monto, 0)
    const tr = rango.filter((m) => m.tipo === 'Transferencia').reduce((s, m) => s + m.monto, 0)
    const ini = antes + saldoReg
    return { cuenta: c, nombre: NOMBRE_CUENTA(c), ini, ent, sal, tr, fin: ini + ent - sal + tr }
  })
}
