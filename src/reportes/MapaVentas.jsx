import { useMemo } from 'react'
import { MapContainer, TileLayer, GeoJSON, CircleMarker, Marker, Tooltip } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Mapa de OpenStreetMap aclarado con un filtro (no necesita llave). Dibuja:
//  - zonas (departamentos, municipios o barrios) con el archivo GeoJSON: color claro según la meta (verde, amarillo, rojo)
//    o según el crecimiento si la zona no tiene meta; las zonas sin ventas quedan en gris claro con su borde visible
//  - clientes como una persona pequeña
//  - círculos (tamaño = ventas) solo cuando no hay archivo de zonas para ese nivel
// Se carga solo cuando se abre "Ventas por ubicación" (lazy), para no pesar en el resto de Reportes.

const claveNorm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const nombreGeo = (f, claves) => {
  const p = f.properties || {}
  for (const k of claves) if (p[k]) return String(p[k])
  const k2 = Object.keys(p).find((k) => typeof p[k] === 'string' && p[k])
  return k2 ? p[k2] : ''
}

const esAntioquia = (f) => {
  const p = f.properties || {}
  const cod = p.DPTO_CCDGO ?? p.dpto_ccdgo ?? p.DPTO
  if (cod != null) return String(cod).padStart(2, '0') === '05'
  const n = p.DPTO_CNMBR || p.dpto_cnmbr
  return n ? claveNorm(n) === 'ANTIOQUIA' : true
}

const VISTAS = {
  colombia: { centro: [4.6, -74.1], zoom: 6 },
  antioquia: { centro: [6.7, -75.5], zoom: 8 },
  medellin: { centro: [6.2442, -75.5812], zoom: 12 },
  combinado: { centro: [6.5, -75.4], zoom: 8 },
}

const limpia = (t) => String(t).replace(/[<>&]/g, '')

// "ANTIOQUIA" -> "Antioquia", "NORTE DE SANTANDER" -> "Norte de Santander"
const bonito = (t) => String(t).toLowerCase().replace(/(^|\s)([a-záéíóúñü])/g, (x, a, b) => a + b.toUpperCase()).replace(/(?<=\s)(De|Del|La|Las|Los|El|Y)\b/g, (w) => w.toLowerCase()).replace(/D\.c\./i, 'D.C.')

const CSS = `
.tiles-claros { filter: grayscale(0.85) contrast(0.92) brightness(1.08); }
.leaflet-tooltip.etiqueta-zona { background: transparent; border: none; box-shadow: none; padding: 0; font-size: 10px; font-weight: 700; line-height: 1.15; color: #3b3300; text-align: center; text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 4px #fff; }
.leaflet-tooltip.etiqueta-zona:before { display: none; }
`

const iconos = {}
const iconoPersona = (color) => {
  if (!iconos[color]) {
    iconos[color] = L.divIcon({
      className: '',
      iconSize: [20, 24],
      iconAnchor: [10, 22],
      html: `<svg width="20" height="24" viewBox="0 0 22 26"><circle cx="11" cy="7" r="5.5" fill="${color}" stroke="#222" stroke-width="1.3"/><path d="M2 25c0-6 4-10 9-10s9 4 9 10z" fill="${color}" stroke="#222" stroke-width="1.3"/></svg>`,
    })
  }
  return iconos[color]
}

export default function MapaVentas({ nivel, puntos, geo, claves, valores, etiquetas = 'conVentas', contorno }) {
  const v = VISTAS[nivel] || VISTAS.colombia
  const data = useMemo(() => {
    if (!geo || !geo.features) return null
    const features = nivel === 'antioquia' ? geo.features.filter(esAntioquia) : geo.features
    return { type: 'FeatureCollection', features }
  }, [geo, nivel])
  const firma = Object.values(valores || {}).map((x) => x.t.toFixed(2) + x.color).join(',')

  return (
    <MapContainer key={nivel} center={v.centro} zoom={v.zoom} scrollWheelZoom style={{ height: '100%', width: '100%', borderRadius: 12 }}>
      <style>{CSS}</style>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" className="tiles-claros" />
      {data && (
        <GeoJSON
          key={nivel + '-' + etiquetas + '-' + data.features.length + '-' + firma}
          data={data}
          style={(f) => {
            const x = valores[claveNorm(nombreGeo(f, claves))]
            return x
              ? { color: '#6b5b00', weight: 1.4, fillColor: x.color, fillOpacity: 0.3 + 0.2 * x.t }
              : { color: '#8a8467', weight: 1, fillColor: '#d9d2b0', fillOpacity: 0.3 }
          }}
          onEachFeature={(f, layer) => {
            const nombre = bonito(nombreGeo(f, claves))
            const x = valores[claveNorm(nombreGeo(f, claves))]
            const detalle = `<b>${limpia(nombre)}</b>${x ? '<br/>' + x.tip.map(limpia).join('<br/>') : '<br/>Sin ventas'}`
            if (etiquetas === 'todas' || (etiquetas === 'conVentas' && x)) {
              layer.bindTooltip(`${limpia(nombre)}${x ? '<br/>' + limpia(x.label) : ''}`, { permanent: true, direction: 'center', className: 'etiqueta-zona' })
              layer.bindPopup(detalle)
            } else {
              layer.bindTooltip(detalle, { sticky: true })
            }
          }}
        />
      )}
      {contorno && (
        <GeoJSON key={'contorno-' + nivel + '-' + contorno.features.length} data={contorno} interactive={false} style={{ color: '#3b3300', weight: 2.4, fill: false }} />
      )}
      {puntos.map((p, i) =>
        p.persona ? (
          <Marker key={p.name + i} position={[p.lat, p.lng]} icon={iconoPersona(p.color)}>
            <Tooltip>
              <b>{p.name}</b>
              {p.tip.map((l, k) => <div key={k}>{l}</div>)}
            </Tooltip>
          </Marker>
        ) : (
          <CircleMarker key={p.name + i} center={[p.lat, p.lng]} radius={p.radio} pathOptions={{ color: '#333', weight: 1, fillColor: p.color, fillOpacity: 0.75 }}>
            <Tooltip>
              <b>{p.name}</b>
              {p.tip.map((l, k) => <div key={k}>{l}</div>)}
            </Tooltip>
          </CircleMarker>
        )
      )}
    </MapContainer>
  )
}