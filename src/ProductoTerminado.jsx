import { useState, useEffect } from 'react'
import ModalEliminar from './ModalEliminar'
import EscanerCodigoBarras from './EscanerCodigoBarras'
import { supabase } from './supabase'

// supabase-js NO lanza excepción cuando algo falla: devuelve { error }.
// Con este helper los fallos dejan de pasar en silencio.
const ok = (res) => { if (res.error) throw new Error(res.error.message); return res.data }

// soloLectura: el rol de planta ve el inventario pero no puede crear, editar ni eliminar
export default function ProductoTerminado({ soloLectura = false }) {
  const [productos, setProductos] = useState([])
  const [materiasPrimas, setMateriasPrimas] = useState([])
  const [familias, setFamilias] = useState([])
  const [loading, setLoading] = useState(true)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [filtroFamilia, setFiltroFamilia] = useState('todos')
  const [ingredientes, setIngredientes] = useState([])
  const [fotoArchivo, setFotoArchivo] = useState(null)
  const [fotoPreview, setFotoPreview] = useState(null)
  const [fotoUrlActual, setFotoUrlActual] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [productoAEliminar, setProductoAEliminar] = useState(null)
  const [editando, setEditando] = useState(null)
  const [productoDetalle, setProductoDetalle] = useState(null)
  const [mostrarEscaner, setMostrarEscaner] = useState(false)
  const [nuevo, setNuevo] = useState({
    codigo_manual: '', nombre: '', familia: '',
    descripcion: '', presentacion: 'Kg',
    precio_kg: '', precio2: '', precio3: '', precio4: '', precio5: '',
    stock_actual: '', stock_minimo: '',
    fecha_caducidad: '', informacion_adicional: '',
    receta_tipo: 'fija', codigo_barras: ''
  })

  useEffect(() => { cargar(); cargarMaterias() }, [])

  const cargar = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('productos')
      .select('*')
      .eq('tipo_inventario', 'producto_terminado')
      .order('familia')
    setProductos(data || [])
    const fams = [...new Set((data || []).map(p => p.familia).filter(Boolean))]
    setFamilias(fams)
    setLoading(false)
  }

  const cargarMaterias = async () => {
    const { data } = await supabase
      .from('productos')
      .select('*')
      .eq('tipo_inventario', 'materia_prima')
      .order('categoria_mp')
    setMateriasPrimas(data || [])
  }

  const cargarIngredientesDeProducto = async (productoId) => {
    const { data } = await supabase
      .from('producto_ingredientes')
      .select('*')
      .eq('producto_id', productoId)
    setIngredientes((data || []).map(i => ({
      materia_prima_id: i.materia_prima_id,
      cantidad: i.cantidad,
      unidad: i.unidad
    })))
  }

  const seleccionarFoto = (e) => {
    const archivo = e.target.files[0]
    if (!archivo) return
    setFotoArchivo(archivo)
    setFotoPreview(URL.createObjectURL(archivo))
  }

  const subirFoto = async (codigo) => {
    if (!fotoArchivo) return null
    try {
      const extension = fotoArchivo.name.split('.').pop()
      const nombreArchivo = `${codigo}.${extension}`
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('Productos')
        .upload(nombreArchivo, fotoArchivo, { upsert: true, contentType: fotoArchivo.type })
      if (uploadError) return null
      const { data: urlData } = supabase.storage.from('Productos').getPublicUrl(nombreArchivo)
      return urlData.publicUrl
    } catch (err) {
      return null
    }
  }

  const agregarIngrediente = () => {
    setIngredientes([...ingredientes, { materia_prima_id: '', cantidad: '', unidad: 'kg' }])
  }

  const actualizarIngrediente = (index, campo, valor) => {
    const updated = [...ingredientes]
    updated[index][campo] = valor
    if (campo === 'materia_prima_id') {
      const mp = materiasPrimas.find(m => m.id === valor)
      if (mp) updated[index].unidad = mp.unidad
    }
    setIngredientes(updated)
  }

  const eliminarIngrediente = (index) => {
    setIngredientes(ingredientes.filter((_, i) => i !== index))
  }

  const eliminar = async () => {
    if (soloLectura) return
    const { error } = await supabase
      .from('productos')
      .delete()
      .eq('id', productoAEliminar.id)
    if (error) {
      alert('Error al eliminar: ' + error.message)
    } else {
      setProductoAEliminar(null)
      cargar()
    }
  }

  const abrirEditar = async (p) => {
    if (soloLectura) return
    setEditando(p)
    setNuevo({
      codigo_manual: p.codigo_manual || p.codigo || '',
      nombre: p.nombre || '',
      familia: p.familia || '',
      descripcion: p.descripcion || '',
      presentacion: p.presentacion || 'Kg',
      precio_kg: p.precio_kg ?? '',
      precio2: p.precio2 ?? '',
      precio3: p.precio3 ?? '',
      precio4: p.precio4 ?? '',
      precio5: p.precio5 ?? '',
      stock_actual: p.stock_actual ?? '',
      stock_minimo: p.stock_minimo ?? '',
      fecha_caducidad: p.fecha_caducidad || '',
      informacion_adicional: p.informacion_adicional || '',
      receta_tipo: p.receta_tipo || 'fija',
      codigo_barras: p.codigo_barras || ''
    })
    setFotoUrlActual(p.foto_url || null)
    setFotoPreview(p.foto_url || null)
    setFotoArchivo(null)
    await cargarIngredientesDeProducto(p.id)
    setMostrarForm(true)
  }

  const cerrarForm = () => {
    setMostrarForm(false)
    setEditando(null)
    setIngredientes([])
    setFotoArchivo(null)
    setFotoPreview(null)
    setFotoUrlActual(null)
    setNuevo({ codigo_manual: '', nombre: '', familia: '', descripcion: '', presentacion: 'Kg', precio_kg: '', precio2: '', precio3: '', precio4: '', precio5: '', stock_actual: '', stock_minimo: '', fecha_caducidad: '', informacion_adicional: '', receta_tipo: 'fija', codigo_barras: '' })
  }

  const guardar = async () => {
    if (soloLectura) return
    if (!nuevo.codigo_manual) { alert('El código es obligatorio'); return }
    if (!nuevo.nombre) { alert('El nombre es obligatorio'); return }
    if (!nuevo.precio_kg) { alert('El precio 1 es obligatorio'); return }
    if (!nuevo.familia) { alert('La familia es obligatoria'); return }
    if (guardando) return

    // Cambiar la cantidad a mano NO ajusta los lotes: el stock y los lotes dejan de cuadrar
    const stockNuevo = parseFloat(nuevo.stock_actual) || 0
    const cambioStock = !!editando && stockNuevo !== (parseFloat(editando.stock_actual) || 0)
    if (cambioStock && !window.confirm(
      `Cambiaste el stock de ${editando.stock_actual} a ${stockNuevo}.\n\n` +
      'Esto NO modifica los lotes y el inventario puede quedar desfasado (las ventas descuentan de los lotes).\n' +
      'Para sumar producto usa Manufactura (Producción); para corregirlo bien, pídeme un ajuste por lote.\n\n¿Guardar de todos modos?'
    )) return

    setGuardando(true)

    try {
      // Al crear, valida que el código no exista. Al editar, el código no cambia.
      if (!editando) {
        const existe = ok(await supabase
          .from('productos').select('id').eq('codigo_manual', nuevo.codigo_manual))
        if (existe?.length > 0) {
          alert('Ese código ya existe. Por favor usa uno diferente.')
          setGuardando(false)
          return
        }
      }

      if (nuevo.codigo_barras) {
        let queryBarras = supabase.from('productos').select('id').eq('codigo_barras', nuevo.codigo_barras)
        if (editando) queryBarras = queryBarras.neq('id', editando.id)
        const existeBarras = ok(await queryBarras)
        if (existeBarras?.length > 0) {
          alert('Ese código de barras ya está asignado a otro producto.')
          setGuardando(false)
          return
        }
      }

      const foto_url = fotoArchivo ? await subirFoto(nuevo.codigo_manual) : (fotoUrlActual || null)

      const payload = {
        codigo: nuevo.codigo_manual,
        codigo_manual: nuevo.codigo_manual,
        nombre: nuevo.nombre,
        familia: nuevo.familia.toUpperCase(),
        descripcion: nuevo.descripcion,
        presentacion: nuevo.presentacion,
        categoria: 'producto_terminado',
        tipo_inventario: 'producto_terminado',
        precio_kg: parseFloat(nuevo.precio_kg) || 0,
        precio2: parseFloat(nuevo.precio2) || 0,
        precio3: parseFloat(nuevo.precio3) || 0,
        precio4: parseFloat(nuevo.precio4) || 0,
        precio5: parseFloat(nuevo.precio5) || 0,
        stock_minimo: parseFloat(nuevo.stock_minimo) || 0,
        unidad: nuevo.presentacion,
        fecha_caducidad: nuevo.fecha_caducidad || null,
        informacion_adicional: nuevo.informacion_adicional,
        foto_url,
        receta_tipo: nuevo.receta_tipo,
        codigo_barras: nuevo.codigo_barras || null,
      }

      let productoId = editando?.id

      if (editando) {
        // IMPORTANTE: el stock solo se envía si el usuario lo cambió a propósito.
        // Antes se reescribía siempre con el valor cargado al abrir el formulario, así que
        // editar un precio o un nombre pisaba las ventas/producciones hechas mientras tanto.
        if (cambioStock) payload.stock_actual = stockNuevo
        ok(await supabase.from('productos').update(payload).eq('id', editando.id))

        if (cambioStock) {
          const { data: { user } } = await supabase.auth.getUser()
          await supabase.from('auditoria').insert([{
            tabla: 'productos', accion: 'EDICIÓN',
            descripcion: `${editando.codigo} — ${editando.nombre} — Stock: ${editando.stock_actual} → ${stockNuevo} (manual)`,
            datos_anteriores: editando, usuario_email: user?.email || 'desconocido', fecha: new Date().toISOString()
          }])
        }

        // Reemplaza los ingredientes: borra los anteriores y vuelve a insertar los actuales
        ok(await supabase.from('producto_ingredientes').delete().eq('producto_id', editando.id))
      } else {
        const stockInicial = parseFloat(nuevo.stock_actual) || 0
        const creado = ok(await supabase.from('productos').insert([{ ...payload, stock_actual: stockInicial }]).select())
        productoId = creado?.[0]?.id

        // La cantidad inicial queda respaldada por un lote; sin lote, las ventas no pueden usarla
        if (stockInicial > 0 && productoId) {
          const { error: errLote } = await supabase.from('lotes').insert([{
            producto_id: productoId, codigo_lote: `INI-${nuevo.codigo_manual}`,
            cantidad_inicial: stockInicial, cantidad_actual: stockInicial,
            fecha_ingreso: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
            fecha_vencimiento: nuevo.fecha_caducidad || null
          }])
          if (errLote) alert(`El producto se creó, pero no se pudo crear su lote inicial (${errLote.message}). Su stock no será utilizable en ventas hasta que lo registres por una producción.`)
        }
      }

      if (nuevo.receta_tipo === 'fija' && ingredientes.length > 0 && productoId) {
        const items = ingredientes
          .filter(i => i.materia_prima_id && i.cantidad)
          .map(i => ({ producto_id: productoId, materia_prima_id: i.materia_prima_id, cantidad: parseFloat(i.cantidad), unidad: i.unidad }))
        if (items.length > 0) ok(await supabase.from('producto_ingredientes').insert(items))
      }
    } catch (e) {
      alert('Error: ' + e.message)
      setGuardando(false)
      return
    }

    cerrarForm()
    setGuardando(false)
    cargar()
  }

  const estadoStock = (actual, minimo) => {
    if (actual <= 0) return { texto: 'Sin stock', color: '#B22222', bg: '#FCEAEA' }
    if (actual <= minimo) return { texto: 'Crítico', color: '#B22222', bg: '#FCEAEA' }
    if (actual <= minimo * 1.5) return { texto: 'Bajo', color: '#C07D00', bg: '#FEF3DC' }
    return { texto: 'OK', color: '#1A9156', bg: '#E8F7EF' }
  }

  const productosFiltrados = filtroFamilia === 'todos'
    ? productos
    : productos.filter(p => p.familia === filtroFamilia)

  const mpPorCategoria = materiasPrimas.reduce((acc, mp) => {
    const cat = mp.categoria_mp || 'otros'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(mp)
    return acc
  }, {})

  const inp = { width: '100%', padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#F4F1ED' }
  const lbl = { fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 4 }

  return (
    <div>
      {/* Modal escáner de cámara */}
      {mostrarEscaner && (
        <EscanerCodigoBarras
          onDetectado={(codigo) => { setNuevo(prev => ({ ...prev, codigo_barras: codigo })); setMostrarEscaner(false) }}
          onCerrar={() => setMostrarEscaner(false)}
        />
      )}

      {/* Modal eliminar — AQUÍ arriba de todo */}
      {productoAEliminar && !soloLectura && (
        <ModalEliminar
          item={productoAEliminar}
          tabla="productos"
          descripcion={`${productoAEliminar.codigo} — ${productoAEliminar.nombre}`}
          onConfirm={eliminar}
          onCancel={() => setProductoAEliminar(null)}
        />
      )}

      {/* Modal ver detalle */}
      {productoDetalle && (
        <div onClick={() => setProductoDetalle(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, padding: 26, width: 460, maxWidth: '95vw', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 8px 28px rgba(0,0,0,0.15)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{productoDetalle.nombre}</div>
              <span onClick={() => setProductoDetalle(null)} style={{ cursor: 'pointer', fontSize: 20, color: '#9A8E85' }}>×</span>
            </div>
            {productoDetalle.foto_url && (
              <div style={{ width: '100%', height: 220, background: '#F4F1ED', borderRadius: 8, marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                <img src={productoDetalle.foto_url} alt={productoDetalle.nombre} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>CÓDIGO</span><br/>{productoDetalle.codigo}</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>CÓDIGO DE BARRAS</span><br/>{productoDetalle.codigo_barras || '—'}</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>FAMILIA</span><br/>{productoDetalle.familia}</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>DESCRIPCIÓN</span><br/>{productoDetalle.descripcion || '—'}</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>PRESENTACIÓN</span><br/>{productoDetalle.presentacion}</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>TIPO DE RECETA</span><br/>{productoDetalle.receta_tipo === 'libre' ? 'Libre (se registra por producción)' : 'Fija'}</div>
              <div>
                <span style={{ color: '#9A8E85', fontSize: 11 }}>PRECIOS</span><br/>
                {[productoDetalle.precio_kg, productoDetalle.precio2, productoDetalle.precio3, productoDetalle.precio4, productoDetalle.precio5]
                  .map((pr, i) => pr ? `P${i + 1}: $${pr.toLocaleString('es-CO')}` : null)
                  .filter(Boolean).join('   ·   ') || '—'}
              </div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>STOCK</span><br/>{productoDetalle.stock_actual} (mínimo: {productoDetalle.stock_minimo})</div>
              <div><span style={{ color: '#9A8E85', fontSize: 11 }}>CADUCIDAD</span><br/>{productoDetalle.fecha_caducidad || '—'}</div>
              {productoDetalle.informacion_adicional && (
                <div><span style={{ color: '#9A8E85', fontSize: 11 }}>NOTAS</span><br/>{productoDetalle.informacion_adicional}</div>
              )}
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>🌭 Producto Terminado</div>
          <div style={{ fontSize: 13, color: '#5A4F47', marginTop: 4, fontWeight: 500 }}>
            {productosFiltrados.length} productos registrados
            {filtroFamilia !== 'todos' && ` · filtrando por ${filtroFamilia}`}
            {soloLectura && ' · solo consulta'}
          </div>
        </div>
        {!soloLectura && (
          <button onClick={() => setMostrarForm(true)} style={{ background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, padding: '9px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            ＋ Nuevo producto
          </button>
        )}
      </div>

      {/* Filtros por familia */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {['todos', ...familias].map(fam => (
          <button key={fam} onClick={() => setFiltroFamilia(fam)} style={{
            padding: '6px 16px', borderRadius: 20, fontSize: 12, fontWeight: 500,
            cursor: 'pointer', border: 'none',
            background: filtroFamilia === fam ? '#B22222' : '#fff',
            color: filtroFamilia === fam ? '#fff' : '#5A4F47',
            boxShadow: '0 1px 3px rgba(0,0,0,0.08)'
          }}>
            {fam === 'todos' ? 'Todos' : fam}
          </button>
        ))}
      </div>

      {mostrarForm && !soloLectura && (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>
            {editando ? 'Editar producto terminado' : 'Nuevo producto terminado'}
          </div>

          {/* Foto */}
          <div style={{ display: 'flex', gap: 20, marginBottom: 16, alignItems: 'flex-start' }}>
            <div style={{ width: 120, height: 120, border: '2px dashed #DDD8CF', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F4F1ED', overflow: 'hidden', flexShrink: 0 }}>
              {fotoPreview
                ? <img src={fotoPreview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <div style={{ textAlign: 'center', color: '#9A8E85', fontSize: 12 }}><div style={{ fontSize: 28, marginBottom: 4 }}>📷</div><div>Sin foto</div></div>
              }
            </div>
            <div style={{ flex: 1 }}>
              <label style={lbl}>FOTO DEL PRODUCTO</label>
              <input type="file" accept="image/*" onChange={seleccionarFoto} style={{ ...inp, padding: '6px' }} />
              <div style={{ fontSize: 11, color: '#9A8E85', marginTop: 4 }}>
                {editando ? 'Deja este campo vacío para conservar la foto actual.' : 'Formatos: JPG, PNG. Máx 2MB'}
              </div>
            </div>
          </div>

          {/* Campos obligatorios */}
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#9A8E85', fontWeight: 600, marginBottom: 12 }}>CAMPOS OBLIGATORIOS</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>CÓDIGO *</label>
                <input value={nuevo.codigo_manual} onChange={e => setNuevo({...nuevo, codigo_manual: e.target.value.toUpperCase()})} placeholder="Ej. TEK01" style={{ ...inp, ...(editando ? { opacity: 0.6, cursor: 'not-allowed' } : {}) }} maxLength={20} disabled={!!editando} />
              </div>
              <div>
                <label style={lbl}>CÓDIGO DE BARRAS <span style={{ fontSize: 9, color: '#9A8E85' }}>(escanea con el lector, la cámara o escribe)</span></label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={nuevo.codigo_barras}
                    onChange={e => setNuevo({...nuevo, codigo_barras: e.target.value})}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } }}
                    placeholder="Escanea o escribe el código"
                    style={inp}
                  />
                  <button type="button" onClick={() => setMostrarEscaner(true)} title="Escanear con cámara" style={{ flexShrink: 0, padding: '0 12px', background: '#E8F0FB', color: '#1A5FA8', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 16 }}>
                    📷
                  </button>
                </div>
              </div>
              <div>
                <label style={lbl}>FAMILIA *</label>
                <input value={nuevo.familia} onChange={e => setNuevo({...nuevo, familia: e.target.value.toUpperCase()})} placeholder="Ej. TOCINETA" style={inp} list="familias-list" />
                <datalist id="familias-list">
                  {familias.map(f => <option key={f} value={f} />)}
                </datalist>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>NOMBRE *</label>
                <input value={nuevo.nombre} onChange={e => setNuevo({...nuevo, nombre: e.target.value})} placeholder="Ej. Tocineta Entera M&Y" style={inp} maxLength={100} />
                <div style={{ fontSize: 10, color: '#9A8E85', marginTop: 3, textAlign: 'right' }}>{nuevo.nombre.length}/100</div>
              </div>
              <div>
                <label style={lbl}>PRESENTACIÓN *</label>
                <select value={nuevo.presentacion} onChange={e => setNuevo({...nuevo, presentacion: e.target.value})} style={inp}>
                  <option value="Kg">Kilogramo (Kg)</option>
                  <option value="Lb">Libra (Lb)</option>
                  <option value="Und">Unidad (Und)</option>
                  <option value="g">Gramo (g)</option>
                  <option value="Lt">Litro (Lt)</option>
                </select>
              </div>
              <div>
                <label style={lbl}>DESCRIPCIÓN</label>
                <input value={nuevo.descripcion} onChange={e => setNuevo({...nuevo, descripcion: e.target.value})} placeholder="Ej. Cortes selectos" style={inp} />
              </div>
            </div>
          </div>

          {/* Tipo de receta */}
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#9A8E85', fontWeight: 600, marginBottom: 12 }}>TIPO DE RECETA</div>
            <div style={{ display: 'flex', gap: 20 }}>
              <label style={{ fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="radio" checked={nuevo.receta_tipo === 'fija'} onChange={() => setNuevo({...nuevo, receta_tipo: 'fija'})} />
                Fija <span style={{ fontSize: 11, color: '#9A8E85' }}>(autocompleta el consumo desde la receta)</span>
              </label>
              <label style={{ fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="radio" checked={nuevo.receta_tipo === 'libre'} onChange={() => setNuevo({...nuevo, receta_tipo: 'libre'})} />
                Libre <span style={{ fontSize: 11, color: '#9A8E85' }}>(materias primas variables por producción)</span>
              </label>
            </div>
          </div>

          {/* Precios */}
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#9A8E85', fontWeight: 600, marginBottom: 12 }}>PRECIOS</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 12 }}>
              {[
                { key: 'precio_kg', label: 'PRECIO 1 *' },
                { key: 'precio2', label: 'PRECIO 2' },
                { key: 'precio3', label: 'PRECIO 3' },
                { key: 'precio4', label: 'PRECIO 4' },
                { key: 'precio5', label: 'PRECIO 5' },
              ].map(p => (
                <div key={p.key}>
                  <label style={lbl}>{p.label}</label>
                  <input type="number" value={nuevo[p.key]} onChange={e => setNuevo({...nuevo, [p.key]: e.target.value})} placeholder="0" style={inp} />
                </div>
              ))}
            </div>
          </div>

          {/* Stock */}
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#9A8E85', fontWeight: 600, marginBottom: 12 }}>STOCK</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <div>
                <label style={lbl}>STOCK {editando ? 'ACTUAL' : 'INICIAL'}</label>
                <input type="number" value={nuevo.stock_actual} onChange={e => setNuevo({...nuevo, stock_actual: e.target.value})} placeholder="0" style={inp} />
                {editando
                  ? <div style={{ fontSize: 10, color: '#C07D00', marginTop: 3 }}>⚠️ Cambiarlo aquí no ajusta los lotes. Para sumar producto usa Producción.</div>
                  : <div style={{ fontSize: 10, color: '#9A8E85', marginTop: 3 }}>Si pones una cantidad, se crea un lote inicial para poder venderla.</div>}
              </div>
              <div>
                <label style={lbl}>STOCK MÍNIMO</label>
                <input type="number" value={nuevo.stock_minimo} onChange={e => setNuevo({...nuevo, stock_minimo: e.target.value})} placeholder="0" style={inp} />
              </div>
              <div>
                <label style={lbl}>FECHA CADUCIDAD</label>
                <input type="date" value={nuevo.fecha_caducidad} onChange={e => setNuevo({...nuevo, fecha_caducidad: e.target.value})} style={inp} />
              </div>
            </div>
          </div>

          {/* Ingredientes — solo para receta fija */}
          {nuevo.receta_tipo === 'fija' ? (
            <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 14, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 11, color: '#9A8E85', fontWeight: 600 }}>🧂 INGREDIENTES / MATERIAS PRIMAS</div>
                <button onClick={agregarIngrediente} style={{ background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  ＋ Agregar
                </button>
              </div>
              {materiasPrimas.length === 0 && (
                <div style={{ padding: 12, background: '#FEF3DC', borderRadius: 7, fontSize: 12, color: '#C07D00' }}>
                  ⚠️ Primero registra materias primas en el módulo de Materia Prima e Insumos.
                </div>
              )}
              {ingredientes.length === 0 && materiasPrimas.length > 0 && (
                <div style={{ padding: 12, background: '#fff', borderRadius: 7, fontSize: 12, color: '#9A8E85', textAlign: 'center' }}>
                  Haz clic en "＋ Agregar" para seleccionar ingredientes
                </div>
              )}
              {ingredientes.map((ing, index) => (
                <div key={index} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 10, marginBottom: 10, alignItems: 'end' }}>
                  <div>
                    <label style={lbl}>MATERIA PRIMA</label>
                    <select value={ing.materia_prima_id} onChange={e => actualizarIngrediente(index, 'materia_prima_id', e.target.value)} style={inp}>
                      <option value="">Selecciona...</option>
                      {Object.entries(mpPorCategoria).map(([cat, items]) => (
                        <optgroup key={cat} label={cat === 'materia_prima' ? 'MATERIA PRIMA' : cat === 'insumos' ? 'INSUMOS' : 'EMPAQUES'}>
                          {items.map(mp => (
                            <option key={mp.id} value={mp.id}>
                              {mp.nombre} — Stock: {mp.stock_actual} {mp.unidad}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={lbl}>CANTIDAD</label>
                    <input type="number" value={ing.cantidad} onChange={e => actualizarIngrediente(index, 'cantidad', e.target.value)} placeholder="0" style={inp} />
                  </div>
                  <div>
                    <label style={lbl}>UNIDAD</label>
                    <select value={ing.unidad} onChange={e => actualizarIngrediente(index, 'unidad', e.target.value)} style={inp}>
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                      <option value="lt">lt</option>
                      <option value="und">und</option>
                      <option value="lb">lb</option>
                    </select>
                  </div>
                  <button onClick={() => eliminarIngrediente(index)} style={{ padding: '8px 12px', background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 14 }}>✕</button>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ background: '#FFF8EC', border: '1px solid #F0DFB8', borderRadius: 8, padding: 14, marginBottom: 16, fontSize: 12, color: '#5A4F47' }}>
              ℹ️ Este producto usa <b>receta libre</b> — no se define una fórmula fija aquí. Las materias primas y cantidades usadas se registran directamente en cada producción, dentro del módulo de Manufactura.
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={cerrarForm} style={{ padding: '8px 16px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
            <button onClick={guardar} disabled={guardando} style={{ padding: '8px 16px', background: '#B22222', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {guardando ? 'Guardando...' : editando ? 'Actualizar producto' : 'Guardar producto'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85' }}>Cargando...</div>
      ) : productosFiltrados.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#9A8E85', background: '#fff', borderRadius: 9, border: '1px solid #DDD8CF' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🌭</div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>No hay productos terminados</div>
          {!soloLectura && <div style={{ fontSize: 12, marginTop: 4 }}>Haz clic en "Nuevo producto" para agregar el primero</div>}
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table style={{ width: '100%', minWidth: 1150, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F4F1ED' }}>
                  {['Foto','Código','Nombre','Familia','Presentación','Precio 1','Precio 2','Precio 3','Stock','Receta','Estado','Acciones'].map(h => (
                    <th key={h} style={{ padding: '9px 16px', fontSize: 10, color: '#9A8E85', textAlign: 'left', borderBottom: '1px solid #DDD8CF', fontWeight: 500, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {productosFiltrados.map(p => {
                  const estado = estadoStock(p.stock_actual, p.stock_minimo)
                  return (
                    <tr key={p.id} style={{ borderBottom: '1px solid #DDD8CF' }}>
                      <td style={{ padding: '8px 16px' }}>
                        {p.foto_url
                          ? <img src={p.foto_url} alt={p.nombre} style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover' }} />
                          : <div style={{ width: 40, height: 40, borderRadius: 6, background: '#F4F1ED', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🌭</div>
                        }
                      </td>
                      <td style={{ padding: '11px 16px', fontSize: 11, color: '#9A8E85', fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}>{p.codigo}</td>
                      <td style={{ padding: '11px 16px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{p.nombre}</td>
                      <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: '#FCEAEA', color: '#B22222', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600 }}>{p.familia}</span>
                      </td>
                      <td style={{ padding: '11px 16px', fontSize: 13, whiteSpace: 'nowrap' }}>{p.presentacion}</td>
                      <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>${p.precio_kg?.toLocaleString('es-CO')}</td>
                      <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{p.precio2 ? '$' + p.precio2?.toLocaleString('es-CO') : '—'}</td>
                      <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{p.precio3 ? '$' + p.precio3?.toLocaleString('es-CO') : '—'}</td>
                      <td style={{ padding: '11px 16px', fontSize: 13, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{p.stock_actual}</td>
                      <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: p.receta_tipo === 'libre' ? '#E8F0FB' : '#F0ECE5', color: p.receta_tipo === 'libre' ? '#1A5FA8' : '#5A4F47', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500 }}>
                          {p.receta_tipo === 'libre' ? 'Libre' : 'Fija'}
                        </span>
                      </td>
                      <td style={{ padding: '11px 16px', whiteSpace: 'nowrap' }}>
                        <span style={{ background: estado.bg, color: estado.color, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500 }}>{estado.texto}</span>
                      </td>
                      <td style={{ padding: '8px 16px' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => setProductoDetalle(p)} style={{ background: '#E8F0FB', color: '#1A5FA8', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                            👁️
                          </button>
                          {!soloLectura && (
                            <>
                              <button onClick={() => abrirEditar(p)} style={{ background: '#FEF3DC', color: '#C07D00', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                                ✏️
                              </button>
                              <button onClick={() => setProductoAEliminar(p)} style={{ background: '#FCEAEA', color: '#B22222', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 500 }}>
                                🗑️
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}