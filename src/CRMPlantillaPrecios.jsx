import { useState, useEffect, useMemo } from 'react'
import { supabase } from './supabase'
import { nombreLista, precioLista, columnasPrecio } from './CRMCatalogo'
import { M } from './crmComun'

// =========================================================
// PLANTILLA DE PRECIOS POR PRODUCTO (Gerencia)
// Eliges un vendedor y, producto por producto, marcas cuál(es) de las 5 listas de precio puede usar.
// Cada celda muestra el precio real de esa lista; si el producto no tiene precio en ella, no se puede marcar.
// =========================================================

const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function CRMPlantillaPrecios({ vendedores, vendedorInicial }) {
  const [vid, setVid] = useState(String(vendedorInicial || vendedores[0]?.id || ''))
  const [productos, setProductos] = useState(null)
  const [sel, setSel] = useState(null)        // { [producto_id]: [listas] } en pantalla
  const [orig, setOrig] = useState('')        // lo guardado, para detectar cambios
  const [q, setQ] = useState('')
  const [fam, setFam] = useState('todas')
  const [copiarDe, setCopiarDe] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState('')

  // Lo que hoy puede usar un vendedor: filas por producto; si no tiene ninguna, sus listas generales (o la 1)
  const leer = async (id, prods) => {
    const [a, b] = await Promise.all([
      supabase.from('crm_precios_producto').select('producto_id,lista').eq('vendedor_id', String(id)),
      supabase.from('crm_precios_vendedor').select('lista').eq('vendedor_id', String(id)),
    ])
    if (a.error) { setMsg(`No pude leer los precios: ${a.error.message}. ¿Ya corriste crm_fase3b.sql?`); return null }
    const m = {}
    if ((a.data || []).length) {
      a.data.forEach(r => { (m[String(r.producto_id)] = m[String(r.producto_id)] || []).push(Number(r.lista)) })
      prods.forEach(p => { const k = String(p.id); m[k] = (m[k] || [1]).sort((x, y) => x - y) })
    } else {
      const g = (b.data || []).map(r => Number(r.lista)).sort((x, y) => x - y)
      prods.forEach(p => { m[String(p.id)] = g.length ? [...g] : [1] })
    }
    return m
  }

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const { data } = await supabase.from('productos').select('*').eq('tipo_inventario', 'producto_terminado').order('nombre')
      if (!vivo) return
      const prods = (data || []).filter(p => p.activo !== false)
      setProductos(prods)
    })()
    return () => { vivo = false }
  }, [])

  useEffect(() => {
    if (!productos || !vid) return
    let vivo = true
    setSel(null); setMsg('')
    leer(vid, productos).then(m => { if (vivo && m) { setSel(m); setOrig(JSON.stringify(m)) } })
    return () => { vivo = false }
  }, [productos, vid])

  const familias = useMemo(
    () => [...new Set((productos || []).map(p => (p.familia || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [productos]
  )
  const visibles = useMemo(() => {
    const t = sinTildes(q).trim()
    return (productos || []).filter(p =>
      (fam === 'todas' || (p.familia || '').trim() === fam) &&
      (!t || sinTildes(p.nombre).includes(t) || sinTildes(p.codigo).includes(t))
    )
  }, [productos, q, fam])

  const alternar = (pid, n) => setSel(s => {
    const k = String(pid), cur = s[k] || []
    return { ...s, [k]: cur.includes(n) ? cur.filter(x => x !== n) : [...cur, n].sort((a, b) => a - b) }
  })

  // Marcar o desmarcar una lista en todos los productos visibles que tengan precio en ella
  const columna = n => {
    const aplicables = visibles.filter(p => precioLista(p, n) > 0)
    const todos = aplicables.length > 0 && aplicables.every(p => (sel[String(p.id)] || []).includes(n))
    setSel(s => {
      const o = { ...s }
      aplicables.forEach(p => {
        const k = String(p.id), cur = o[k] || []
        o[k] = todos ? cur.filter(x => x !== n) : [...new Set([...cur, n])].sort((a, b) => a - b)
      })
      return o
    })
  }

  const copiar = async () => {
    if (!copiarDe) return
    const m = await leer(copiarDe, productos)
    if (m) { setSel(m); setMsg('Copiado. Revisa y guarda para aplicarlo a este vendedor.') }
  }

  const cambio = sel && JSON.stringify(sel) !== orig
  const v = vendedores.find(x => String(x.id) === vid)

  const guardar = async () => {
    setGuardando(true); setMsg('')
    const id = String(vid)
    const filas = []
    const limpio = {}
    productos.forEach(p => {
      const k = String(p.id)
      let ls = (sel[k] || []).filter(n => precioLista(p, n) > 0)
      if (!ls.length) ls = [1]               // sin ninguna casilla: queda Precio 1 por defecto
      limpio[k] = ls
      ls.forEach(lista => filas.push({ vendedor_id: id, producto_id: k, lista }))
    })
    const { error: e1 } = await supabase.from('crm_precios_producto').delete().eq('vendedor_id', id)
    if (e1) { setMsg(`Error: ${e1.message}`); setGuardando(false); return }
    for (let i = 0; i < filas.length; i += 400) {
      const { error: e2 } = await supabase.from('crm_precios_producto').insert(filas.slice(i, i + 400))
      if (e2) { setMsg(`Error: ${e2.message}`); setGuardando(false); return }
    }
    await supabase.from('crm_notificaciones').insert({
      para: 'vendedor', vendedor_id: v?.id, texto: 'Gerencia actualizó tus precios autorizados por producto',
    })
    setSel(limpio); setOrig(JSON.stringify(limpio))
    setGuardando(false)
    setMsg('Guardado ✅')
    setTimeout(() => setMsg(''), 3000)
  }

  const th = { padding: '6px 8px', fontSize: 12, textAlign: 'center', whiteSpace: 'nowrap' }

  return (
    <div className="card">
      <b>💲 Plantilla de precios por producto</b>
      <p className="mut">
        Elige el vendedor y marca, producto por producto, qué lista de precio puede usar. Cada celda muestra el precio real;
        si el producto no tiene precio en una lista, no se puede marcar. Un producto sin ninguna casilla queda con Precio 1.
      </p>

      <label>Vendedor</label>
      <select value={vid} onChange={e => setVid(e.target.value)} aria-label="Vendedor">
        {vendedores.map(x => <option key={x.id} value={String(x.id)}>{x.nombre} · {x.tipo === 'freelance' ? 'Freelance' : 'Vinculado'}</option>)}
      </select>

      {productos && productos.length === 0 && <div className="al bad">⚠️ No encontré productos terminados activos (tipo_inventario = producto_terminado).</div>}
      {productos && productos.length > 0 && !productos.some(p => [1, 2, 3, 4, 5].some(n => precioLista(p, n) > 0)) && (
        <div className="al bad">
          ⚠️ Ningún producto tiene un precio que pueda leer. Columnas parecidas a precio en la tabla productos: <b>{columnasPrecio(productos[0]).join(', ') || 'ninguna'}</b>.
          Envíame ese nombre y lo ajusto.
        </div>
      )}
      {!productos || !sel ? <p className="mut">Cargando productos…</p> : (
        <>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔎 Buscar producto" aria-label="Buscar producto" />
          {familias.length > 0 && (
            <select value={fam} onChange={e => setFam(e.target.value)} aria-label="Familia">
              <option value="todas">Todas las familias</option>
              {familias.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          {vendedores.length > 1 && (
            <div className="row" style={{ gap: 8, margin: '6px 0' }}>
              <select value={copiarDe} onChange={e => setCopiarDe(e.target.value)} aria-label="Copiar de otro vendedor" style={{ flex: 1 }}>
                <option value="">Copiar los precios de otro vendedor…</option>
                {vendedores.filter(x => String(x.id) !== vid).map(x => <option key={x.id} value={String(x.id)}>{x.nombre}</option>)}
              </select>
              <button disabled={!copiarDe} onClick={copiar}>Copiar</button>
            </div>
          )}

          <div style={{ overflow: 'auto', maxHeight: '60vh', border: '1px solid var(--line)', borderRadius: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, background: 'var(--cream)', zIndex: 2 }}>
                  <th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, background: 'var(--cream)' }}>Producto ({visibles.length})</th>
                  {[1, 2, 3, 4, 5].map(n => (
                    <th key={n} style={th}>
                      <button className="lk" onClick={() => columna(n)} title="Marcar o desmarcar en los productos visibles">{nombreLista(n)}</button>
                      <div className="mut" style={{ fontSize: 10, fontWeight: 400 }}>{(productos || []).filter(p => precioLista(p, n) > 0).length} con precio</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.map(p => {
                  const k = String(p.id), act = sel[k] || []
                  return (
                    <tr key={p.id} style={{ borderTop: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 8px', fontSize: 12.5, fontWeight: 600, position: 'sticky', left: 0, background: 'var(--card)', maxWidth: 200 }}>
                        {p.nombre}
                        {!act.length && <div className="mut" style={{ fontWeight: 400, fontSize: 10.5 }}>→ quedará con Precio 1</div>}
                      </td>
                      {[1, 2, 3, 4, 5].map(n => {
                        const pr = precioLista(p, n)
                        return (
                          <td key={n} style={{ textAlign: 'center', padding: '4px 6px', background: act.includes(n) ? 'var(--head)' : undefined }}>
                            {pr > 0 ? (
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', fontSize: 11 }}>
                                <input type="checkbox" style={{ width: 18, height: 18 }} checked={act.includes(n)}
                                  onChange={() => alternar(p.id, n)} aria-label={`${p.nombre} · ${nombreLista(n)}`} />
                                {M(pr)}
                              </label>
                            ) : <span className="mut">—</span>}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {!visibles.length && <p className="mut">No hay productos con ese filtro.</p>}
        </>
      )}

      {msg && <div className={'al' + (msg.startsWith('Error') || msg.startsWith('No pude') ? ' bad' : '')} style={{ marginTop: 8 }}>{msg}</div>}
      <button className="pri full" disabled={guardando || !cambio} onClick={guardar}>
        {guardando ? 'Guardando…' : cambio ? `💾 Guardar precios de ${v?.nombre || ''}` : 'Sin cambios'}
      </button>
    </div>
  )
}