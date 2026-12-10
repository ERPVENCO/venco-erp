import { useMemo } from 'react'
import { TIPOS_AGENDA } from './crmComun'

// Ruta de las visitas del día sobre el mapa: pines numerados por hora, unidos por una línea.
// eventos = agenda del día · clientes = clientes del vendedor (con latitud y longitud)
const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente'

export default function CRMRutaDia({ eventos, clientes }) {
  const W = 360, H = 300, PAD = 30
  const paradas = useMemo(() => {
    const porId = {}; clientes.forEach(c => { porId[c.id] = c })
    return [...eventos].sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || ''))).map(e => {
      const c = e.cliente_id ? porId[e.cliente_id] : null
      const ok = c && c.latitud && c.longitud
      return { e, c, pos: ok ? { lat: Number(c.latitud), lng: Number(c.longitud) } : null }
    })
  }, [eventos, clientes])

  const conPos = paradas.filter(p => p.pos)
  const proy = useMemo(() => {
    if (!conPos.length) return null
    const lats = conPos.map(p => p.pos.lat), lngs = conPos.map(p => p.pos.lng)
    const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lngs), lo1 = Math.max(...lngs)
    const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180)
    const dx = Math.max((lo1 - lo0) * k, 0.005), dy = Math.max(la1 - la0, 0.005)
    const s = Math.min((W - 2 * PAD) / dx, (H - 2 * PAD) / dy)
    const ox = (W - dx * s) / 2, oy = (H - dy * s) / 2
    return p => [ox + (p.lng - lo0) * k * s, H - oy - (p.lat - la0) * s]
  }, [conPos.length, eventos])

  const num = {}; let n = 0
  paradas.forEach(p => { if (p.pos) num[p.e.id] = ++n })
  const puntos = conPos.map(p => proy(p.pos))
  const rutaUrl = conPos.length ? 'https://www.google.com/maps/dir/' + conPos.map(p => `${p.pos.lat},${p.pos.lng}`).join('/') : null

  return (
    <div>
      {proy ? (
        <div className="card" style={{ padding: 8 }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Ruta del día">
            <polyline points={puntos.map(p => p.join(',')).join(' ')} style={{ fill: 'none', stroke: 'var(--ac)', strokeWidth: 2, strokeDasharray: '5 4' }} />
            {conPos.map(p => {
              const [x, y] = proy(p.pos)
              return (
                <g key={p.e.id}>
                  <circle cx={x} cy={y} r={11} style={{ fill: p.e.hecho ? 'var(--ok)' : 'var(--ac)', stroke: 'var(--card)', strokeWidth: 2 }}><title>{p.e.titulo}</title></circle>
                  <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="700" style={{ fill: 'var(--on)' }}>{num[p.e.id]}</text>
                </g>
              )
            })}
          </svg>
        </div>
      ) : <div className="card mut">Ninguna de las visitas de hoy tiene ubicación en el mapa.</div>}

      {rutaUrl && <button className="pri full" onClick={() => window.open(rutaUrl, '_blank')}>🧭 Abrir la ruta completa en Google Maps</button>}

      {paradas.map(({ e, c, pos }) => (
        <div className="card row" key={e.id}>
          <span>
            <b>{pos ? num[e.id] + '. ' : '— '}{e.hora}</b> · {e.titulo}{e.hecho ? ' ✓' : ''}<br />
            <span className="mut">{TIPOS_AGENDA[e.tipo]}{c && c.direccion ? ' · ' + c.direccion : ''}{!pos ? ' · sin ubicación en mapa' : ''}</span>
          </span>
          {pos && <button onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${pos.lat},${pos.lng}`, '_blank')}>🧭 Ir</button>}
        </div>
      ))}
      {!paradas.length && <p className="mut">No tienes visitas ni gestiones en la agenda de hoy.</p>}
    </div>
  )
}
