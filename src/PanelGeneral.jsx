import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { formatearMoneda, formatearNumero } from './reportes/formato'

// Inicio y fin del día de hoy en Colombia, expresados en UTC
const rangoHoy = () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const inicio = new Date(`${hoy}T00:00:00-05:00`)
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000)
  return { desde: inicio.toISOString().slice(0, 19), hasta: fin.toISOString().slice(0, 19) }
}

export default function PanelGeneral() {
  const [datos, setDatos] = useState({ ventasHoy: 0, productos: 0, clientes: 0, stockCritico: 0 })
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    let activo = true

    async function cargar() {
      const { desde, hasta } = rangoHoy()
      const [ventasRes, productosRes, clientesRes, stockRes] = await Promise.all([
        supabase.from('ventas').select('total')
          .eq('tipo', 'venta').neq('estado', 'anulado').not('folio', 'like', 'ANT-%')
          .gte('creado_en', desde).lt('creado_en', hasta),
        supabase.from('productos').select('id', { count: 'exact', head: true }).eq('activo', true),
        supabase.from('clientes').select('id', { count: 'exact', head: true }),
        supabase.from('vista_dashboard_inventario_productos').select('id', { count: 'exact', head: true }).in('estado', ['bajo', 'agotado']),
      ])

      if (!activo) return
      setDatos({
        ventasHoy: ventasRes.error ? null : ventasRes.data.reduce((s, v) => s + (Number(v.total) || 0), 0),
        productos: productosRes.count ?? 0,
        clientes: clientesRes.count ?? 0,
        stockCritico: stockRes.count ?? 0,
      })
      setCargando(false)
    }

    cargar()
    return () => { activo = false }
  }, [])

  const kpis = [
    { label: 'Ventas hoy', value: cargando ? '...' : datos.ventasHoy === null ? '—' : formatearMoneda(datos.ventasHoy), icon: '💰', color: '#1A9156' },
    { label: 'Productos', value: cargando ? '...' : formatearNumero(datos.productos), icon: '📦', color: '#1A5FA8' },
    { label: 'Clientes', value: cargando ? '...' : formatearNumero(datos.clientes), icon: '👥', color: '#6B3FA0' },
    { label: 'Stock crítico', value: cargando ? '...' : formatearNumero(datos.stockCritico), icon: '⚠️', color: '#B22222' },
  ]

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>¡Bienvenida! 👋</div>
      <div style={{ fontSize: 13, color: '#9A8E85', marginBottom: 28 }}>Panel de control — Ahumados M&Y</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }}>
        {kpis.map(k => (
          <div key={k.label} style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 18, borderLeft: `3px solid ${k.color}` }}>
            <div style={{ fontSize: 11, color: '#9A8E85', marginBottom: 6 }}>{k.label}</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: k.color }}>{k.value}</div>
            <div style={{ fontSize: 20, marginTop: 4 }}>{k.icon}</div>
          </div>
        ))}
      </div>
    </div>
  )
}