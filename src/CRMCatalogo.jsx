import { useState, useMemo } from 'react'
import { M } from './crmComun'

// =========================================================
// CATÁLOGO EN CUADRÍCULA PARA PEDIDOS Y COTIZACIONES
// Foto + nombre + precio de la lista elegida, filtro por familia y buscador.
// Cada línea guarda su propia lista de precio (1 a 5).
// =========================================================

// Cambia aquí los nombres que quieras ver en lugar de "Precio 1…5"
export const NOMBRES_LISTA = { 1: 'Precio 1', 2: 'Precio 2', 3: 'Precio 3', 4: 'Precio 4', 5: 'Precio 5' }
export const nombreLista = n => NOMBRES_LISTA[Number(n)] || `Precio ${n}`

// Lista 1 = precio_kg · listas 2..5 = precio2..precio5. Devuelve 0 si el producto no tiene precio en esa lista.
// Busca la columna de la lista en el producto aunque se llame distinto (precio2, precio_2, precio_2_…)
const clavePrecio = (p, n) => {
  const cand = n === 1 ? ['precio_kg', 'precio1', 'precio_1', 'precio'] : [`precio${n}`, `precio_${n}`, `precio_${n}_`, `precio${n}_venta`]
  for (const k of cand) if (k in p) return k
  const re = new RegExp(`^precio\\D*${n}\\D*$`, 'i')
  return Object.keys(p).find(k => re.test(k)) || null
}
export const precioLista = (p, lista) => {
  if (!p) return 0
  const k = clavePrecio(p, Number(lista))
  const v = k ? Number(p[k]) : 0
  return v > 0 ? v : 0
}
// Para diagnóstico: columnas de productos que parecen precios
export const columnasPrecio = p => (p ? Object.keys(p).filter(k => /prec|valor|tarifa/i.test(k)) : [])

export const totalLineas = (productos, lineas) =>
  lineas.reduce((t, l) => {
    const p = productos.find(x => String(x.id) === String(l.producto_id))
    return t + precioLista(p, l.lista) * (Number(l.cantidad) || 0)
  }, 0)

const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const redondear = n => Math.round(n * 100) / 100

const CSS = `
.cat-bar{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;margin:8px 0;border-radius:12px;background:var(--cream);border:1px solid var(--gold);font-size:14px}
.cat-chips{display:flex;gap:6px;overflow-x:auto;padding:4px 0 10px;-webkit-overflow-scrolling:touch}
.cat-chips button{flex:0 0 auto;border-radius:999px;padding:5px 12px;font-size:12px;border:1px solid var(--gold);background:var(--card);color:var(--ink);cursor:pointer}
.cat-chips button.on{background:var(--ac);color:var(--on);border-color:var(--ac)}
.cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
.cat-card{position:relative;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);overflow:hidden;display:flex;flex-direction:column;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
.cat-card:active{transform:scale(.97)}
.cat-card.en{border-color:var(--ac);box-shadow:0 0 0 2px var(--gold)}
.cat-card.off{opacity:.55;cursor:not-allowed}
.cat-img{position:relative;aspect-ratio:1/1;background:var(--head);display:flex;align-items:center;justify-content:center;font-size:26px}
.cat-img img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cat-badge{position:absolute;top:4px;right:4px;z-index:2;min-width:22px;padding:2px 6px;border-radius:999px;background:var(--ac);color:var(--on);font-size:12px;font-weight:700;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.cat-body{padding:5px 6px 6px;display:flex;flex-direction:column;gap:2px;flex:1}
.cat-nom{font-weight:600;font-size:11.5px;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.4em}
.cat-pre{font-weight:700;font-size:13px}
.cat-pre small{font-weight:400;opacity:.65;font-size:10.5px}
.cat-stk{font-size:10.5px;opacity:.6}
.cat-step{display:grid;grid-template-columns:28px 1fr 28px;gap:3px;margin-top:3px}
.cat-step button{padding:2px 0;font-size:16px;line-height:1.2}
.cat-step input{text-align:center;width:100%;min-width:0;box-sizing:border-box;padding:2px;font-size:13px}
.cat-li{display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center;padding:8px 0;border-bottom:1px dashed var(--gold)}
.cat-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.cat-ctl input{width:78px}
@media (min-width:900px){.cat-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}
`

// permitidas = todas las listas que el vendedor usa en algún producto (para el selector)
// permDe(producto_id) = listas autorizadas para ese producto en particular
export default function CRMCatalogo({ productos, permitidas, permDe, lineas, onLineas, lista, onLista, ocultarStock = false, ocultarLista = false }) {
  const permiso = id => (permDe ? permDe(id) : permitidas)
  // Lista que se usa para un producto: la del pedido si está autorizada en él; si no, la primera autorizada
  const listaDe = p => { const ps = permiso(p.id); return ps.includes(lista) ? lista : (ps[0] ?? lista) }
  const [q, setQ] = useState('')
  const [fam, setFam] = useState('todas')

  const familias = useMemo(
    () => [...new Set(productos.map(p => (p.familia || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [productos]
  )

  const visibles = useMemo(() => {
    const t = sinTildes(q).trim()
    return productos.filter(p =>
      (fam === 'todas' || (p.familia || '').trim() === fam) &&
      (!t || sinTildes(p.nombre).includes(t) || sinTildes(p.codigo).includes(t) || sinTildes(p.codigo_barras).includes(t))
    )
  }, [productos, q, fam])

  const buscar = id => productos.find(p => String(p.id) === String(id))
  const linea = id => lineas.find(l => String(l.producto_id) === String(id))

  const agregar = (p, lp) => onLineas([...lineas, { producto_id: p.id, cantidad: '1', lista: lp }])
  const quitar = id => onLineas(lineas.filter(l => String(l.producto_id) !== String(id)))
  const cambiar = (id, patch) => onLineas(lineas.map(l => String(l.producto_id) === String(id) ? { ...l, ...patch } : l))
  const sumar = (id, d) => {
    const l = linea(id); if (!l) return
    const n = redondear((Number(l.cantidad) || 0) + d)
    if (n <= 0) quitar(id); else cambiar(id, { cantidad: String(n) })
  }

  const total = totalLineas(productos, lineas)
  const nUnidades = lineas.length

  return (
    <div>
      <style>{CSS}</style>

      <div className="cat-bar">
        <span>🧺 {nUnidades} producto{nUnidades === 1 ? '' : 's'}</span>
        <b>{M(total)}</b>
      </div>

      {permitidas.length > 1 && (
        <div className="card">
          <label>💲 Lista de precios del pedido</label>
          <select value={lista} onChange={e => onLista(Number(e.target.value))} aria-label="Lista de precios">
            {permitidas.map(n => <option key={n} value={n}>{nombreLista(n)}</option>)}
          </select>
          <div className="mut">Gerencia te autoriza las listas producto por producto. Si un producto no tiene la lista elegida, se usa la que sí tienes autorizada y se indica en la tarjeta.</div>
        </div>
      )}

      {productos.length > 0 && !productos.some(p => [1, 2, 3, 4, 5].some(n => precioLista(p, n) > 0)) && (
        <div className="al bad">⚠️ Ningún producto tiene precio que pueda leer. Columnas parecidas a precio en la tabla productos: <b>{columnasPrecio(productos[0]).join(', ') || 'ninguna'}</b></div>
      )}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔎 Buscar producto" aria-label="Buscar producto" />
      {familias.length > 0 && (
        <div className="cat-chips">
          {['todas', ...familias].map(f => (
            <button key={f} className={fam === f ? 'on' : ''} onClick={() => setFam(f)}>{f === 'todas' ? 'Todas' : f}</button>
          ))}
        </div>
      )}

      <div className="cat-grid">
        {visibles.map(p => {
          const l = linea(p.id)
          const lp = listaDe(p)
          const pr = precioLista(p, lp)
          return (
            <div className={'cat-card' + (l ? ' en' : '') + (pr > 0 ? '' : ' off')} key={p.id}
              onClick={() => { if (pr > 0) { if (l) sumar(p.id, 1); else agregar(p, lp) } }}>
              <div className="cat-img">
                <span>🥓</span>
                {p.foto_url && <img src={p.foto_url} alt={p.nombre} loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }} />}
                {l && <span className="cat-badge">{l.cantidad}</span>}
              </div>
              <div className="cat-body">
                <div className="cat-nom">{p.nombre}</div>
                <div className="cat-pre">
                  {pr > 0 ? <>{M(pr)} <small>/ {p.unidad || 'kg'}{lp !== lista && !ocultarLista ? ` · ${nombreLista(lp)}` : ''}</small></> : <small>Sin precio en esta lista</small>}
                </div>
                {!ocultarStock && <div className="cat-stk">Hay {Math.round(Number(p.stock_actual || 0) * 10) / 10}</div>}
                {l && (
                  <div className="cat-step" onClick={e => e.stopPropagation()}>
                    <button onClick={() => sumar(p.id, -1)} aria-label="Quitar uno">−</button>
                    <input type="number" min="0" step="any" inputMode="decimal" value={l.cantidad} aria-label="Cantidad"
                      onChange={e => cambiar(p.id, { cantidad: e.target.value })} />
                    <button onClick={() => sumar(p.id, 1)} aria-label="Agregar uno">+</button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {!visibles.length && <p className="mut">No hay productos con ese filtro.</p>}

      <div className="card" style={{ marginTop: 12 }}>
        <b>🧺 Tu pedido</b>
        {lineas.map(l => {
          const p = buscar(l.producto_id)
          if (!p) return null
          const pr = precioLista(p, l.lista)
          const ops = [...new Set([...permiso(l.producto_id), Number(l.lista)])].sort((a, b) => a - b)
          return (
            <div className="cat-li" key={l.producto_id}>
              <div><b>{p.nombre}</b></div>
              <b>{pr > 0 ? M(pr * (Number(l.cantidad) || 0)) : '—'}</b>
              <div className="cat-ctl">
                <input type="number" min="0" step="any" inputMode="decimal" value={l.cantidad} aria-label="Cantidad"
                  onChange={e => cambiar(l.producto_id, { cantidad: e.target.value })} />
                <span className="mut">{p.unidad || 'kg'} × {pr > 0 ? M(pr) : 'sin precio'}</span>
                {ops.length > 1 && (
                  <select value={Number(l.lista)} onChange={e => cambiar(l.producto_id, { lista: Number(e.target.value) })} aria-label="Lista de precio de la línea">
                    {ops.map(n => <option key={n} value={n}>{nombreLista(n)}</option>)}
                  </select>
                )}
              </div>
              <button className="lk" onClick={() => quitar(l.producto_id)}>Quitar</button>
            </div>
          )
        })}
        {!lineas.length && <div className="mut" style={{ marginTop: 6 }}>Toca un producto de arriba para agregarlo; cada toque suma uno.</div>}
      </div>
    </div>
  )
}