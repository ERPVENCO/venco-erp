import { M } from './crmComun'

// Gráfica de barras verticales en azul que muestra el valor sobre cada barra.
// filas = [[etiqueta, valor], ...]
const compacto = v => {
  const n = Number(v) || 0
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' M'
  if (n >= 1e3) return '$' + Math.round(n / 1e3) + ' mil'
  return '$' + Math.round(n)
}

export function BarrasVAzul({ filas, alto = 150 }) {
  const max = Math.max(1, ...filas.map(f => Number(f[1]) || 0))
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: alto + 46, paddingTop: 6 }} role="img" aria-label="Gráfica de barras">
      {filas.map(([nombre, valor]) => {
        const v = Number(valor) || 0
        return (
          <div key={nombre} title={`${nombre}: ${M(v)}`}
            style={{ flex: 1, minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end' }}>
            <span style={{ fontSize: 11, fontWeight: 700, marginBottom: 3, whiteSpace: 'nowrap' }}>{compacto(v)}</span>
            <div style={{ width: '100%', maxWidth: 46, height: Math.max(2, v / max * alto), background: 'var(--bl)', borderRadius: '6px 6px 0 0' }} />
            <span className="mut" style={{ fontSize: 11, marginTop: 4 }}>{nombre}</span>
          </div>
        )
      })}
    </div>
  )
}

export default BarrasVAzul
