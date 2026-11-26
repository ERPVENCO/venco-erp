// CajaBalance.jsx — Balance de Caja. Reemplaza a la función Balance que estaba dentro de Finanzas.jsx.
//
// Usa saldosCaja.js (la misma fuente que "Cuentas y saldos" y "Extracto"), así que el saldo final de cada cuenta
// coincide con esas pantallas. Incluye saldos iniciales y transferencias entre cuentas.
//
//  - LEE (solo lectura): ingresos, egresos, ventas, transferencias, saldos_iniciales, nomina_provisiones
//  - No escribe nada.
import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { cargarMovimientos, resumenPorCuenta, TODAS_CUENTAS, NOMBRE_CUENTA } from './saldosCaja'

const fmt = (n) => (n < 0 ? '-$' : '$') + Math.abs(Number(n) || 0).toLocaleString('es-CO')

export default function Balance({ desde, hasta }) {
  const [movs, setMovs] = useState(null)
  const [reservadoPorCuenta, setReservadoPorCuenta] = useState({})
  const [error, setError] = useState('')

  // Los movimientos se cargan una sola vez; al cambiar las fechas solo se recalcula
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const d = await cargarMovimientos()
        // Dinero reservado para provisiones laborales (prima, cesantías, intereses, vacaciones), por cuenta.
        // Es el acumulado apartado desde Empleados → Nómina → Provisiones; no es un gasto ni depende del rango de fechas.
        const { data: reservas } = await supabase
          .from('nomina_provisiones')
          .select('valor, nomina_apartados(cuenta)')
          .eq('estado', 'apartada')
        const reservado = {}
        for (const r of reservas || []) {
          const k = r.nomina_apartados?.cuenta
          if (!k) continue
          reservado[k] = (reservado[k] || 0) + (Number(r.valor) || 0)
        }
        if (vivo) { setMovs(d.movs); setReservadoPorCuenta(reservado) }
      } catch (e) {
        if (vivo) setError(e.message)
      }
    })()
    return () => { vivo = false }
  }, [])

  if (error) return <div style={{ textAlign: 'center', padding: 40, color: '#B22222' }}>Error cargando el balance: {error}</div>
  if (!movs) return <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>

  const porCuenta = resumenPorCuenta(movs, desde, hasta)
  const claves = [...TODAS_CUENTAS, ...Object.keys(porCuenta).filter(k => !TODAS_CUENTAS.includes(k))]
  const filas = claves
    .map(k => ({ key: k, ...porCuenta[k], reservado: reservadoPorCuenta[k] || 0 }))
    .filter(f => f.apertura || f.entradas || f.salidas || f.transferencias || f.reservado)

  const totalIngresos = filas.reduce((s, f) => s + f.entradas, 0)
  const totalEgresos = filas.reduce((s, f) => s + f.salidas, 0)
  const balance = totalIngresos - totalEgresos
  const saldoFinalTotal = filas.reduce((s, f) => s + f.cierre, 0)
  const totalReservado = filas.reduce((s, f) => s + f.reservado, 0)

  const th = { padding: '9px 16px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500, whiteSpace: 'nowrap' }
  const td = { padding: '10px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }
  const tarjeta = (titulo, valor, color) => (
    <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 18, borderLeft: `3px solid ${color}` }}>
      <div style={{ fontSize: 11, color: '#9A8E85', marginBottom: 6 }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color }}>{fmt(valor)}</div>
    </div>
  )

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 20 }}>
        {tarjeta('Total ingresos', totalIngresos, '#1A9156')}
        {tarjeta('Total egresos', totalEgresos, '#B22222')}
        {tarjeta('Balance del periodo', balance, balance >= 0 ? '#1A5FA8' : '#B22222')}
        {tarjeta('Saldo total al cierre', saldoFinalTotal, saldoFinalTotal >= 0 ? '#1A5FA8' : '#B22222')}
      </div>

      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Balance por cuenta</div>
      <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#F4F1ED' }}>
              {['Cuenta', 'Saldo inicial', 'Ingresos', 'Egresos', 'Transferencias', 'Saldo final', 'Reservado (provisiones)', 'Disponible'].map(h => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.key} style={{ borderBottom: '1px solid #DDD8CF' }}>
                <td style={{ ...td, fontFamily: 'inherit', fontWeight: 600 }}>{NOMBRE_CUENTA(f.key)}</td>
                <td style={td}>{fmt(f.apertura)}</td>
                <td style={{ ...td, color: '#1A9156' }}>{fmt(f.entradas)}</td>
                <td style={{ ...td, color: '#B22222' }}>{fmt(f.salidas)}</td>
                <td style={{ ...td, color: f.transferencias === 0 ? '#9A8E85' : '#1A5FA8' }}>{f.transferencias === 0 ? '—' : fmt(f.transferencias)}</td>
                <td style={{ ...td, fontWeight: 700, color: f.cierre >= 0 ? '#1A5FA8' : '#B22222' }}>{fmt(f.cierre)}</td>
                <td style={{ ...td, color: '#C07D00' }}>{fmt(f.reservado)}</td>
                <td style={{ ...td, fontWeight: 700, color: f.cierre - f.reservado >= 0 ? '#1A9156' : '#B22222' }}>{fmt(f.cierre - f.reservado)}</td>
              </tr>
            ))}
            <tr style={{ background: '#F4F1ED', fontWeight: 700 }}>
              <td style={{ ...td, fontFamily: 'inherit' }}>Total</td>
              <td style={td}>{fmt(filas.reduce((s, f) => s + f.apertura, 0))}</td>
              <td style={{ ...td, color: '#1A9156' }}>{fmt(totalIngresos)}</td>
              <td style={{ ...td, color: '#B22222' }}>{fmt(totalEgresos)}</td>
              <td style={{ ...td, color: '#9A8E85' }}>{fmt(filas.reduce((s, f) => s + f.transferencias, 0))}</td>
              <td style={{ ...td, color: saldoFinalTotal >= 0 ? '#1A5FA8' : '#B22222' }}>{fmt(saldoFinalTotal)}</td>
              <td style={{ ...td, color: '#C07D00' }}>{fmt(totalReservado)}</td>
              <td style={{ ...td, color: saldoFinalTotal - totalReservado >= 0 ? '#1A9156' : '#B22222' }}>{fmt(saldoFinalTotal - totalReservado)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: '#9A8E85', marginTop: 8, lineHeight: 1.5 }}>
        Saldo final = saldo inicial + ingresos − egresos ± transferencias entre cuentas, calculado igual que en "Cuentas y saldos" y "Extracto".
        Las transferencias entre cuentas no son ingresos ni egresos: mueven plata de una cuenta a otra y suman cero en el total.
        "Reservado" es dinero apartado para provisiones laborales desde Empleados → Nómina → Provisiones (acumulado, no depende de las fechas). No es un gasto: sigue en la cuenta, pero no está disponible.
      </div>
    </div>
  )
}
