import { useState, useEffect, useMemo } from 'react'
import { supabase } from './supabase'
import { nombreLista, precioLista } from './CRMCatalogo'
import { M } from './crmComun'

// =========================================================
// PLANTILLA DE PRECIOS POR PRODUCTO PARA UN CLIENTE (Gerencia)
// Eliges un cliente, defines su lista general y, producto por producto, la lista que le aplica.
// Cada celda muestra el precio real; el cliente solo ve el precio de la lista elegida en cada producto.
// =========================================================

const nomC = c => c.empresa || c.encargado || c.nombre || 'Cliente sin nombre'
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function CRMPlantillaCliente() {
  const [clientes, setClientes] = useState(null)
  const [productos, setProductos] = useState(null)
  const [busqC, setBusqC] = useState('')
  const [cid, setCid] = useState('')
  const [general, setGeneral] = useState(1)
  const [ovr, setOvr] = useState(null)        // excepciones { [producto_id]: lista }
  const [orig, setOrig] = useState('')
  const [q, setQ] = useState('')
  const [fam, setFam] = useState('todas')
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [a, b] = await Promise.all([
        supabase.from('clientes').select('id,empresa,nombre,encargado,telefono,lista_precio').order('empresa').limit(3000),
        supabase.from('productos').select('*').eq('tipo_inventario', 'producto_terminado').order('nombre'),
      ])
      if (!vivo) return
      if (a.error) setMsg(`No pude leer los clientes: ${a.error.message}. ¿Ya corriste crm_fase4.sql?`)
      setClientes(a.data || [])
      setProductos((b.data || []).filter(p => p.activo !== false))
    })()
    return () => { vivo = false }
  }, [])

  const cliente = (clientes || []).find(c => String(c.id) === String(cid))

  useEffect(() => {
    if (!cliente) { setOvr(null); return }
    let vivo = true
    setOvr(null); setMsg('')
    const g = Number(cliente.lista_precio) || 1
    setGeneral(g)
    supabase.from('crm_precios_cliente').select('producto_id,lista').eq('cliente_id', String(cid)).limit(5000).then(({ data, error }) => {
      if (!vivo) return
      if (error) { setMsg(`No pude leer los precios: ${error.message}. ¿Ya corriste crm_fase4b.sql?`); setOvr({}); setOrig(JSON.stringify({ g, o: {} })); return }
      const o = {}
      ;(data || []).forEach(r => { o[String(r.producto_id)] = Number(r.lista) })
      setOvr(o); setOrig(JSON.stringify({ g, o }))
    })
    return () => { vivo = false }
  }, [cid, clientes])

  const listaClientes = useMemo(() => {
    const t = sinTildes(busqC).trim()
    return (clientes || []).filter(c => !t || sinTildes(nomC(c)).includes(t) || String(c.telefono || '').includes(t)).slice(0, 300)
  }, [clientes, busqC])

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

  const efectiva = pid => (ovr && ovr[String(pid)]) || general
  const elegir = (pid, n) => setOvr(o => {
    const k = String(pid), x = { ...o }
    if (n === general) delete x[k]; else x[k] = n      // igual a la general = sin excepción
    return x
  })
  // Poner una lista en todos los productos visibles que tengan precio en ella
  const columna = n => setOvr(o => {
    const x = { ...o }
    visibles.filter(p => precioLista(p, n) > 0).forEach(p => { const k = String(p.id); if (n === general) delete x[k]; else x[k] = n })
    return x
  })
  // Cambiar la lista general: las excepciones iguales a la nueva general dejan de ser excepción
  const cambiarGeneral = n => {
    setGeneral(n)
    setOvr(o => { const x = { ...o }; Object.keys(x).forEach(k => { if (x[k] === n) delete x[k] }); return x })
  }

  const cambio = ovr && JSON.stringify({ g: general, o: ovr }) !== orig
  const nExcep = ovr ? Object.keys(ovr).length : 0

  const guardar = async () => {
    setGuardando(true); setMsg('')
    const id = String(cid)
    const { error: e0 } = await supabase.from('clientes').update({ lista_precio: general }).eq('id', cliente.id)
    if (e0) { setMsg(`Error: ${e0.message}`); setGuardando(false); return }
    const { error: e1 } = await supabase.from('crm_precios_cliente').delete().eq('cliente_id', id)
    if (e1) { setMsg(`Error: ${e1.message}`); setGuardando(false); return }
    const filas = Object.entries(ovr)
      .filter(([pid, n]) => n !== general && precioLista((productos || []).find(p => String(p.id) === pid), n) > 0)
      .map(([producto_id, lista]) => ({ cliente_id: id, producto_id, lista }))
    for (let i = 0; i < filas.length; i += 400) {
      const { error: e2 } = await supabase.from('crm_precios_cliente').insert(filas.slice(i, i + 400))
      if (e2) { setMsg(`Error: ${e2.message}`); setGuardando(false); return }
    }
    const limpio = Object.fromEntries(filas.map(f => [f.producto_id, f.lista]))
    setOvr(limpio); setOrig(JSON.stringify({ g: general, o: limpio }))
    setClientes(cs => cs.map(c => String(c.id) === id ? { ...c, lista_precio: general } : c))
    setGuardando(false); setMsg('Guardado ✅'); setTimeout(() => setMsg(''), 3000)
  }

  const th = { padding: '6px 8px', fontSize: 12, textAlign: 'center', whiteSpace: 'nowrap' }

  return (
    <div className="card">
      <b>🏷️ Precios por producto de un cliente</b>
      <p className="mut">
        Elige el cliente, define su lista general y, si quieres, cambia la lista de productos puntuales. El cliente solo ve
        el precio de la lista que le toca en cada producto, sin el nombre de la lista.
      </p>

      <input value={busqC} onChange={e => setBusqC(e.target.value)} placeholder="🔎 Buscar cliente por nombre o teléfono" aria-label="Buscar cliente" />
      <select value={cid} onChange={e => setCid(e.target.value)} aria-label="Cliente">
        <option value="">{clientes ? '— Elige un cliente —' : 'Cargando clientes…'}</option>
        {listaClientes.map(c => <option key={c.id} value={c.id}>{nomC(c)}</option>)}
      </select>

      {cliente && (!productos || !ovr) && <p className="mut">Cargando precios…</p>}

      {cliente && productos && ovr && (
        <>
          <div className="row" style={{ gap: 8, margin: '8px 0' }}>
            <span>Lista general de {nomC(cliente)}</span>
            <select value={general} onChange={e => cambiarGeneral(Number(e.target.value))} aria-label="Lista general" style={{ width: 'auto' }}>
              {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{nombreLista(n)}</option>)}
            </select>
          </div>
          <div className="mut">{nExcep ? `${nExcep} producto${nExcep === 1 ? '' : 's'} con una lista distinta a la general.` : 'Todos los productos usan la lista general.'}</div>

          <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔎 Buscar producto" aria-label="Buscar producto" />
          {familias.length > 0 && (
            <select value={fam} onChange={e => setFam(e.target.value)} aria-label="Familia">
              <option value="todas">Todas las familias</option>
              {familias.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          )}

          <div style={{ overflow: 'auto', maxHeight: '60vh', border: '1px solid var(--line)', borderRadius: 10, marginTop: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, background: 'var(--cream)', zIndex: 2 }}>
                  <th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, background: 'var(--cream)' }}>Producto ({visibles.length})</th>
                  {[1, 2, 3, 4, 5].map(n => (
                    <th key={n} style={th}>
                      <button className="lk" onClick={() => columna(n)} title="Aplicar esta lista a los productos visibles">{nombreLista(n)}</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.map(p => {
                  const ef = efectiva(p.id), sinPrecio = !(precioLista(p, ef) > 0)
                  return (
                    <tr key={p.id} style={{ borderTop: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 8px', fontSize: 12.5, fontWeight: 600, position: 'sticky', left: 0, background: 'var(--card)', maxWidth: 200 }}>
                        {p.nombre}
                        {sinPrecio && <div style={{ fontWeight: 400, fontSize: 10.5, color: 'var(--bad)' }}>sin precio en su lista: no lo verá</div>}
                      </td>
                      {[1, 2, 3, 4, 5].map(n => {
                        const pr = precioLista(p, n)
                        return (
                          <td key={n} style={{ textAlign: 'center', padding: '4px 6px', background: ef === n ? 'var(--head)' : undefined }}>
                            {pr > 0 ? (
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', fontSize: 11 }}>
                                <input type="radio" name={'p' + p.id} style={{ width: 18, height: 18 }} checked={ef === n}
                                  onChange={() => elegir(p.id, n)} aria-label={`${p.nombre} · ${nombreLista(n)}`} />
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
      {cliente && <button className="pri full" disabled={guardando || !cambio} onClick={guardar}>{guardando ? 'Guardando…' : cambio ? '💾 Guardar precios del cliente' : 'Sin cambios'}</button>}
    </div>
  )
}
