import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function ConteoInsumos({ gerencia = false, usuario = '', origen = 'boton', onGuardado }) {
  const [abierto, setAbierto] = useState(false)
  const [insumos, setInsumos] = useState([])
  const [productos, setProductos] = useState([])
  const [marcas, setMarcas] = useState([])
  const [queda, setQueda] = useState({})
  const [ocupado, setOcupado] = useState(false)
  const [disponibles, setDisponibles] = useState([]) // insumos del inventario, para agregarlos al conteo
  const [nuevo, setNuevo] = useState('')

  const cargar = async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('insumo_conteo').select('producto_id, productos!insumo_conteo_producto_id_fkey(nombre, unidad)'),
      supabase.from('productos').select('id, nombre').eq('tipo_inventario', 'producto_terminado').order('nombre'),
      supabase.from('insumo_conteo_productos').select('*')
    ])
    const error = a.error || b.error || c.error
    if (error) return alert('No se pudo cargar el conteo: ' + error.message)
    setInsumos(a.data); setProductos(b.data); setMarcas(c.data)
    const d = await supabase.from('productos').select('id, nombre').eq('categoria_mp', 'insumos').order('nombre')
    setDisponibles(d.data || [])
  }
  useEffect(() => { if (abierto) cargar() }, [abierto])

  const marcado = (i, p) => marcas.some(m => m.insumo_id === i && m.producto_id === p)
  const marcar = async (insumo_id, producto_id) => {
    const t = supabase.from('insumo_conteo_productos')
    const { error } = marcado(insumo_id, producto_id)
      ? await t.delete().match({ insumo_id, producto_id })
      : await t.insert({ insumo_id, producto_id })
    if (error) alert(error.message)
    cargar()
  }

  const agregar = async () => {
    if (!nuevo) return
    const { error } = await supabase.from('insumo_conteo').insert({ producto_id: nuevo })
    if (error) return alert('No se pudo agregar: ' + error.message)
    setNuevo(''); cargar()
  }
  const quitar = async (id, nombre) => {
    if (!window.confirm(`¿Quitar ${nombre} del conteo? También se borran los productos que le marcaste.`)) return
    const { error } = await supabase.from('insumo_conteo').delete().eq('producto_id', id)
    if (error) return alert('No se pudo quitar: ' + error.message)
    cargar()
  }

  const guardar = async (id, nombre) => {
    const n = Number(String(queda[id] ?? '').replace(',', '.'))
    if (queda[id] === undefined || queda[id] === '' || !(n >= 0)) return alert('Escribe cuánto queda')
    if (!window.confirm(`${nombre}: ¿quedan ${n}? Se descontará la diferencia del inventario.`)) return
    setOcupado(true)
    const { data, error } = await supabase.rpc('registrar_conteo', { p_insumo: id, p_queda: n, p_origen: origen, p_usuario: usuario })
    setOcupado(false)
    if (error) return alert('No se guardó: ' + error.message)
    alert(`Conteo guardado. Se descontaron ${data}.`)
    setQueda(q => ({ ...q, [id]: '' }))
    onGuardado?.()
  }

  const borde = '1px solid #DDD8CF'
  const boton = { padding: '8px 14px', borderRadius: 7, border: borde, cursor: 'pointer', fontSize: 13, fontWeight: 600 }

  return (
    <div style={{ marginBottom: 14 }}>
      <button onClick={() => setAbierto(!abierto)} style={{ ...boton, background: '#fff' }}>⚖️ Conteo de insumos</button>
      {abierto && (
        <div style={{ background: '#fff', border: borde, borderRadius: 9, padding: 14, marginTop: 8 }}>
          {gerencia && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <select value={nuevo} onChange={e => setNuevo(e.target.value)} style={{ flex: 1, padding: 8, borderRadius: 7, border: borde }}>
                <option value="">Agregar un insumo al conteo...</option>
                {disponibles.filter(d => !insumos.some(i => i.producto_id === d.id)).map(d => <option key={d.id} value={d.id}>{d.nombre}</option>)}
              </select>
              <button onClick={agregar} disabled={!nuevo} style={{ ...boton, background: '#fff' }}>＋ Agregar</button>
            </div>
          )}
          {insumos.map(i => (
            <div key={i.producto_id} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{i.productos?.nombre}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input inputMode="decimal" value={queda[i.producto_id] || ''} placeholder={`¿Cuánto queda? (${i.productos?.unidad || 'g'})`}
                  onChange={e => setQueda({ ...queda, [i.producto_id]: e.target.value })}
                  style={{ flex: 1, padding: 8, borderRadius: 7, border: borde }} />
                <button disabled={ocupado} onClick={() => guardar(i.producto_id, i.productos?.nombre)} style={{ ...boton, background: '#B22222', color: '#fff' }}>Guardar</button>
              </div>
              {gerencia && (
                <details style={{ fontSize: 12, marginTop: 6 }}>
                  <summary>Productos que lo usan</summary>
                  {productos.map(p => (
                    <label key={p.id} style={{ display: 'block', padding: 2 }}>
                      <input type="checkbox" checked={marcado(i.producto_id, p.id)} onChange={() => marcar(i.producto_id, p.id)} /> {p.nombre}
                    </label>
                  ))}
                </details>
              )}
              {gerencia && <button onClick={() => quitar(i.producto_id, i.productos?.nombre)} style={{ border: 'none', background: 'none', color: '#B22222', cursor: 'pointer', fontSize: 12, padding: 0 }}>Quitar del conteo</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}