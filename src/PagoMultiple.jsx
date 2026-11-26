// PagoMultiple.jsx — Forma de pago con varios métodos en una misma operación.
//
// Se usa en: Gastos, Egreso a proveedor (Finanzas.jsx) y Abonos de Cuentas por Cobrar / por Pagar (AbonoGeneral.jsx).
//
// Formas de pago:
//   Efectivo                        → todo en efectivo
//   Transferencia                   → todo desde una cuenta
//   Efectivo + transferencia        → una parte en efectivo y otra por transferencia (con su cuenta)
//   Transferencia + transferencia   → desde dos cuentas distintas
// Cada parte lleva su valor y la suma tiene que ser igual al total de la operación.
// Al cambiar de forma de pago se borra todo lo escrito (así no quedan montos viejos escondidos que se guarden solos).
import { useEffect } from 'react'
import { CUENTAS } from './saldosCaja'

export const MODOS_PAGO = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'ef_tr', label: 'Efectivo + transferencia' },
  { id: 'tr_tr', label: 'Transferencia + transferencia' },
]

export const pagoVacio = () => ({ modo: 'efectivo', ef: '', tr1: '', c1: '', tr2: '', c2: '', manual2: false })

const num = (v) => parseFloat(v) || 0
const r2 = (n) => Math.round(n * 100) / 100
export const fmtCOP = (n) => (n < 0 ? '-$' : '$') + Math.abs(Number(n) || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })
export const nombreCuentaPago = (k) => (k === 'efectivo' ? 'Efectivo' : CUENTAS[k] ? `${CUENTAS[k]} (cuenta ${k})` : k)

// Partes del pago: [{ metodo: 'efectivo' | 'transferencia', cuenta, monto }]
export function partesDePago(p, total) {
  const T = num(total)
  if (p.modo === 'efectivo') return [{ metodo: 'efectivo', cuenta: null, monto: T }]
  if (p.modo === 'transferencia') return [{ metodo: 'transferencia', cuenta: p.c1 || null, monto: T }]
  if (p.modo === 'ef_tr') return [
    { metodo: 'efectivo', cuenta: null, monto: num(p.ef) },
    { metodo: 'transferencia', cuenta: p.c1 || null, monto: num(p.tr1) },
  ]
  return [
    { metodo: 'transferencia', cuenta: p.c1 || null, monto: num(p.tr1) },
    { metodo: 'transferencia', cuenta: p.c2 || null, monto: num(p.tr2) },
  ]
}

// Devuelve el texto del problema, o '' si el pago está bien
export function errorDePago(p, total) {
  const T = num(total)
  if (T <= 0) return 'Ingresa el valor total'
  const partes = partesDePago(p, T)
  for (const x of partes) {
    if (x.monto <= 0) return 'Cada parte del pago debe tener un valor mayor a 0'
    if (x.metodo === 'transferencia' && !x.cuenta) return 'Elige la cuenta de cada transferencia'
  }
  if (p.modo === 'tr_tr' && p.c1 === p.c2) return 'Las dos transferencias deben ser de cuentas distintas'
  const suma = partes.reduce((s, x) => s + x.monto, 0)
  if (Math.abs(suma - T) > 0.01) return `La suma de los pagos (${fmtCOP(suma)}) no coincide con el total (${fmtCOP(T)})`
  return ''
}

// Columnas de la tabla egresos (Gastos y Egreso a proveedor): efectivo + hasta 2 transferencias en una fila.
// Todo lo que no se usa queda en 0 / null, así nunca se guardan montos viejos.
export function columnasEgreso(p, total) {
  const partes = partesDePago(p, total)
  const ef = partes.filter(x => x.metodo === 'efectivo').reduce((s, x) => s + x.monto, 0)
  const trs = partes.filter(x => x.metodo === 'transferencia')
  return {
    metodo_pago: p.modo === 'efectivo' ? 'efectivo' : p.modo === 'ef_tr' ? 'ambos' : 'transferencia',
    monto_efectivo: ef,
    monto_transferencia_1: trs[0]?.monto || 0,
    tipo_cuenta_1: trs[0]?.cuenta || null,
    monto_transferencia_2: trs[1]?.monto || 0,
    tipo_cuenta_2: trs[1]?.cuenta || null,
    tipo_cuenta: trs[0]?.cuenta || null,
  }
}

// Reparte un abono entre facturas, de la más antigua a la más nueva.
// facturas: [{ id, folio, fecha, saldo }]  →  mismas facturas + { aplicar, queda }
export function repartirAbono(facturas, monto) {
  const ordenadas = [...facturas].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.folio < b.folio ? -1 : a.folio > b.folio ? 1 : 0))
  let resto = r2(num(monto))
  return ordenadas.map(f => {
    const aplicar = Math.max(0, r2(Math.min(f.saldo, resto)))
    resto = r2(resto - aplicar)
    return { ...f, aplicar, queda: r2(f.saldo - aplicar) }
  })
}

// Reparte las partes del pago (efectivo / transferencias) entre las facturas, gastándolas en orden.
// aplicaciones: [{ id, aplicar }]  →  [{ id, usos: [{ metodo, cuenta, monto }] }]
export function repartirMetodos(partes, aplicaciones) {
  const restantes = partes.map(p => ({ ...p, resto: p.monto }))
  return aplicaciones.map(a => {
    let need = a.aplicar
    const usos = []
    for (const p of restantes) {
      if (need <= 0.004) break
      const take = Math.min(p.resto, need)
      if (take > 0.004) {
        usos.push({ metodo: p.metodo, cuenta: p.cuenta, monto: r2(take) })
        p.resto = r2(p.resto - take)
        need = r2(need - take)
      }
    }
    return { id: a.id, usos }
  })
}

const estiloBase = { padding: '8px 10px', borderRadius: 6, border: '1px solid #ccc', fontSize: 14, boxSizing: 'border-box', width: '100%' }
const estiloLbl = { display: 'block', fontSize: 13, color: '#555', marginBottom: 4 }

// total: valor total de la operación (texto o número) · value/onChange: estado del pago (pagoVacio())
// inp / lbl: estilos del formulario donde se use · verbo: texto del campo de cuenta · mayus: etiquetas en mayúscula
export default function PagoMultiple({ total, value, onChange, inp = estiloBase, lbl = estiloLbl, verbo = 'Cuenta', mayus = false }) {
  const T = num(total)
  const set = (patch) => onChange({ ...value, ...patch })

  // El segundo monto se rellena solo con lo que falta (mientras no lo escribas tú)
  useEffect(() => {
    if (value.manual2) return
    if (value.modo === 'ef_tr') {
      const s = value.ef === '' ? '' : (r2(T - num(value.ef)) > 0 ? String(r2(T - num(value.ef))) : '')
      if (s !== value.tr1) onChange({ ...value, tr1: s })
    } else if (value.modo === 'tr_tr') {
      const s = value.tr1 === '' ? '' : (r2(T - num(value.tr1)) > 0 ? String(r2(T - num(value.tr1))) : '')
      if (s !== value.tr2) onChange({ ...value, tr2: s })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [T, value.modo, value.ef, value.tr1, value.tr2, value.manual2])

  const L = (t) => <label style={{ ...lbl, ...(mayus ? { textTransform: 'uppercase' } : {}) }}>{t}</label>
  const selCuenta = (val, on) => (
    <select value={val} onChange={e => on(e.target.value)} style={inp}>
      <option value="">Selecciona...</option>
      {Object.entries(CUENTAS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
    </select>
  )
  const entrada = (val, on, ph = '0') => <input type="number" inputMode="decimal" min="0" value={val} onChange={e => on(e.target.value)} placeholder={ph} style={inp} />

  const dividido = value.modo === 'ef_tr' || value.modo === 'tr_tr'
  const partes = partesDePago(value, T)
  const suma = partes.reduce((s, x) => s + x.monto, 0)
  const dif = r2(T - suma)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <div style={{ gridColumn: '1 / -1' }}>
        {L('Forma de pago')}
        <select value={value.modo} onChange={e => onChange({ ...pagoVacio(), modo: e.target.value })} style={inp}>
          {MODOS_PAGO.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>

      {value.modo === 'transferencia' && (
        <div style={{ gridColumn: '1 / -1' }}>{L(verbo)}{selCuenta(value.c1, v => set({ c1: v }))}</div>
      )}

      {value.modo === 'ef_tr' && (
        <>
          <div>{L('Monto en efectivo')}{entrada(value.ef, v => set({ ef: v, manual2: false }))}</div>
          <div>{L('Monto por transferencia')}{entrada(value.tr1, v => set({ tr1: v, manual2: true }))}</div>
          <div style={{ gridColumn: '1 / -1' }}>{L(verbo + ' (transferencia)')}{selCuenta(value.c1, v => set({ c1: v }))}</div>
        </>
      )}

      {value.modo === 'tr_tr' && (
        <>
          <div>{L('Monto transferencia 1')}{entrada(value.tr1, v => set({ tr1: v, manual2: false }))}</div>
          <div>{L(verbo + ' 1')}{selCuenta(value.c1, v => set({ c1: v }))}</div>
          <div>{L('Monto transferencia 2')}{entrada(value.tr2, v => set({ tr2: v, manual2: true }))}</div>
          <div>{L(verbo + ' 2')}{selCuenta(value.c2, v => set({ c2: v }))}</div>
        </>
      )}

      {dividido && T > 0 && (
        <div style={{ gridColumn: '1 / -1', fontSize: 12, fontWeight: 600, color: Math.abs(dif) <= 0.01 ? '#1e7e34' : '#B22222' }}>
          Suma de los pagos: {fmtCOP(suma)} de {fmtCOP(T)}
          {Math.abs(dif) <= 0.01 ? ' ✓' : dif > 0 ? ` — falta ${fmtCOP(dif)}` : ` — sobra ${fmtCOP(-dif)}`}
        </div>
      )}
    </div>
  )
}
