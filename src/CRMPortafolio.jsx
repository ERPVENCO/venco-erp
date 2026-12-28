import { useState, useMemo, useRef } from 'react'
import { supabase } from './supabase'
import { precioLista, nombreLista } from './CRMCatalogo'
import { M, sumaDias, Hd, Seg } from './crmComun'

// =========================================================
// PORTAFOLIO + CATÁLOGO PARA DISTRIBUIDORES (portal del vendedor)
//  · Portafolio: copia del documento Word de la empresa (Portafolio_Distribuidores_AhumadosMY):
//    logo con línea azul, título, presentación, familias (Tocineta Ahumada, Chuzo de Cerdo…), productos
//    con viñeta, color, presentaciones, precio, características y fotos; ingredientes y empaque por familia;
//    condiciones comerciales y contacto. Los textos de ese Word ya vienen cargados y se pueden editar.
//  · Catálogo: formato aparte, con portada blanca y cuadrícula de fotos grandes con nombre y precio.
// Los precios salen de la lista que Gerencia autorizó al vendedor (permitidas / permDe).
// El envío es por PDF: se genera el archivo (html2canvas + jsPDF → npm install html2canvas jspdf) y se comparte por WhatsApp u otra app.
// =========================================================

// El logo va incrustado (es el mismo del Word). Si prefieres otro, cambia esta constante.
const LOGO = 'data:image/jpeg;base64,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'
// Bucket de Supabase Storage, solo si foto_url guarda una ruta y no una URL completa
const BUCKET_FOTOS = 'productos'

// Devuelve la URL de la foto del producto (acepta URL completa o ruta dentro del bucket)
const urlFoto = p => {
  const v = String(p.foto_url || p.foto || p.imagen_url || p.imagen || '').trim()
  if (!v) return ''
  if (/^(https?:|data:|blob:|\/)/.test(v)) return v
  try { return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(v).data.publicUrl || '' } catch (e) { return '' }
}

// Foto con respaldo: si la imagen no carga, muestra un recuadro en su lugar
function Foto({ src, alt = '', letra = '', cls = '' }) {
  const [mal, setMal] = useState(false)
  if (!src || mal) return <div className={'pf-sf ' + cls}>{letra}</div>
  return <img className={cls} src={src} alt={alt} onError={() => setMal(true)} />
}

// ---------- Textos del Word de la empresa (editables en pantalla) ----------
const PRESENTACION = 'Somos AHUMADOS M&Y, una empresa dedicada a la producción y distribución de alimentos cárnicos derivados del cerdo, elaborados con la mejor calidad. Nuestro compromiso es ofrecer productos desarrollados bajo altos estándares, garantizando sabor, frescura y confianza en cada entrega. Más que un proveedor, nos convertimos en un aliado estratégico para las distribuidoras, brindando un portafolio confiable y un acompañamiento cercano que les permite fortalecer su oferta, diferenciarse en el mercado y generar mayor valor para sus clientes. Nuestra misión es crecer junto a nuestros socios, construyendo relaciones sólidas basadas en calidad, servicio y compromiso.'

const CONDICIONES = '- Pedido mínimo: A convenir\n- Frecuencia de entrega: Según acuerdo\n- Métodos de pago: Transferencia, efectivo'
// El contacto que sale en el documento es el del asesor / vendedor que lo genera
const contactoInicial = v => {
  const tel = v.telefono || v.celular || v.whatsapp || v.cel || ''
  const dir = v.direccion || ''
  return [v.nombre ? `Asesor comercial: ${v.nombre}` : '', tel ? `Teléfono y WhatsApp: ${tel}` : '', dir ? `Dirección: ${dir}` : ''].filter(Boolean).join('\n')
}

const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Familias: nombre con que se muestran y textos que trae el Word (se reconocen por el nombre de la familia)
const PLANT_FAM = [
  { t: 'tocineta', nombre: 'Tocineta Ahumada',
    texto: 'Manejamos la tocineta en diferentes presentaciones para ajustarnos a las necesidades del mercado: entera, recorte y premium.',
    ing: '',
    emp: 'Producto empacado al vacío y congelado para mayor duración.' },
  { t: 'chuzo', nombre: 'Chuzo de Cerdo',
    texto: 'Ofrecemos chuzos de cerdo en presentaciones diseñadas para satisfacer la demanda del mercado.',
    ing: 'Cerdo 100%, condimentos naturales, sales, sin conservantes.',
    emp: 'Producto congelado para conservar la frescura y el sabor.' },
]
const plantFam = f => { const n = sinTildes(f); return PLANT_FAM.find(x => n.includes(x.t)) || null }

// Productos: título de la viñeta, detalle y características que trae el Word (se reconocen por el nombre)
const PLANT_PROD = [
  { t: ['tocineta', 'entera'], titulo: 'Tocineta Entera',
    detalle: 'Disponible en color Caramelo y Rojo\nPresentaciones: Paquete de 500 g y 950 g',
    car: 'Piezas completas de carne seleccionada con vetas naturales de grasa, perfectas para cortes a la medida y preparaciones.' },
  { t: ['tocineta', 'recorte'], titulo: 'Tocineta Recorte',
    detalle: 'Presentaciones: Paquete de 500 g y 950 g',
    car: 'Trozos seleccionados de tocineta ahumada, prácticos, versátiles y de alta rotación, ideales para comidas rápidas, rellenos y acompañamientos.' },
  { t: ['tocineta', 'premium'], titulo: 'Tocineta Premium',
    detalle: 'Presentaciones: Paquete de 500 g y 1.000 g',
    car: 'Selección especial con mayor porcentaje de carne magra y un ahumado más uniforme, ideal para preparaciones gourmet.' },
  { t: ['chuzo'], titulo: 'Chuzo de Cerdo', detalle: '', car: '' },
]
const plantProd = p => { const n = sinTildes(p.nombre); return PLANT_PROD.find(x => x.t.every(w => n.includes(w))) || null }

const famDe = p => (p.familia || p.categoria || '').trim() || 'Otros productos'

// "… 180g X 10 UNI": cuántas unidades trae el paquete y cuánto pesa cada una (se leen del nombre)
const nUnidades = p => {
  const m = String(p.nombre || '').match(/\bx\s*(\d+)\s*(?:uni(?:dades?)?|und?s?|u)\b/i)
  const n = m ? parseInt(m[1], 10) : 1
  return n > 1 ? n : 1
}
const pesoG = p => {
  const m = String(p.nombre || '').match(/(\d+(?:[.,]\d+)?)\s*(kgs?|grs?|g)\b/i)
  if (!m) return 0
  const v = parseFloat(m[1].replace(',', '.'))
  return /^kg/i.test(m[2]) ? v * 1000 : v
}
const esUnd = s => /^(und?|uni|unidad(es)?)$/i.test(String(s || '').trim())
// Presentación a mostrar: "2.500 g (10 unidades)" si el nombre trae peso y unidades; si no, la de la base (ignora "Und")
const etiquetaPres = (p, n) => {
  const g = pesoG(p)
  if (g && n > 1) return `${Math.round(g * n).toLocaleString('es-CO')} g (${n} unidades)`
  if (p.presentacion && !esUnd(p.presentacion)) return p.presentacion
  return g ? `${Math.round(g).toLocaleString('es-CO')} g` : ''
}

const fechaLarga = iso => {
  if (!iso) return ''
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`)
  return d.toLocaleDateString('es-CO', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
}

// "Paquete de 500 g" + "Paquete de 950 g" → "Paquete de 500 g y 950 g"
const unirPresentaciones = vals => {
  const u = [...new Set(vals.map(v => v.trim()).filter(Boolean))]
  if (u.length <= 1) return u[0] || ''
  const pal = u.map(v => v.split(/\s+/))
  let k = 0
  while (pal.every(w => w.length > k + 1 && w[k] === pal[0][k])) k++
  const pref = k ? pal[0].slice(0, k).join(' ') + ' ' : ''
  const resto = pal.map(w => w.slice(k).join(' '))
  const lista = resto.length > 1 ? resto.slice(0, -1).join(', ') + ' y ' + resto[resto.length - 1] : resto[0]
  return pref + lista
}

const SANS = "Calibri,Carlito,'Segoe UI',Arial,sans-serif"
const SERIF = "Cambria,'Times New Roman',Georgia,serif"

const CSS = `
.pf-sf{background:#ececec;color:#9a9a9a;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700}

/* ---------- PORTAFOLIO: hoja tamaño carta con los márgenes del Word ---------- */
.pf-pg{container-type:inline-size;max-width:816px;margin:12px auto}
.pf-w{--u:1px;background:#fff;color:#000;border:1px solid #d9d9d9;box-shadow:0 1px 6px rgba(0,0,0,.08);
  padding:calc(48*var(--u)) 14.7% calc(48*var(--u));font-family:${SERIF};font-size:calc(14.67*var(--u));line-height:1.15;text-align:left}
@supports (width:1cqw){.pf-w{--u:calc(100cqw/816)}}
.pf-w .hd{text-align:center;padding-bottom:calc(10*var(--u));border-bottom:1px solid #4f81bd;margin-bottom:calc(34*var(--u))}
.pf-w .hd img{width:calc(168*var(--u));height:auto;display:inline-block}
.pf-w .tit{font-family:${SANS};font-size:calc(34.67*var(--u));font-weight:300;color:#262626;margin:0 0 calc(14*var(--u));padding-bottom:calc(6*var(--u));border-bottom:1px solid #4f81bd;line-height:1.15}
.pf-w .emp{margin:0 0 calc(10*var(--u))}
.pf-w .fec{margin:0 0 calc(10*var(--u));font-size:calc(12.5*var(--u));color:#555}
.pf-w h2{font-family:${SANS};font-size:calc(18.67*var(--u));font-weight:700;margin:calc(26*var(--u)) 0 calc(6*var(--u));color:#000}
.pf-w h3{font-family:${SANS};font-size:calc(16*var(--u));font-weight:700;margin:calc(22*var(--u)) 0 calc(4*var(--u));color:#000}
.pf-w p{margin:0 0 calc(10*var(--u));white-space:pre-line}
.pf-w p.j{text-align:justify}
.pf-w .blk{margin:calc(24*var(--u)) 0 0;break-inside:avoid;page-break-inside:avoid}
.pf-w .prod{display:flex;align-items:center;gap:calc(8*var(--u));margin:0 0 calc(12*var(--u))}
.pf-w .prod i{font-style:normal;color:#f0a030;font-size:calc(11*var(--u));line-height:1}
.pf-w .prod b{font-size:calc(14.67*var(--u))}
.pf-w .fotos{display:flex;flex-wrap:nowrap;gap:calc(14*var(--u));margin:calc(6*var(--u)) 0 calc(8*var(--u))}
.pf-w .fotos img,.pf-w .fotos .pf-sf{flex:1 1 0;min-width:0;max-width:calc(202*var(--u));aspect-ratio:3/4;height:auto;object-fit:contain;background:#fff}
.pf-w .fotos .pf-sf{background:#ececec}
.pf-w .fam-fin{margin-top:calc(14*var(--u))}

/* ---------- CATÁLOGO ---------- */
.pf-c{background:#fff;color:#111;border:1px solid #d9d9d9;border-radius:10px;margin:12px 0;font-family:${SANS};overflow:hidden}
.pf-c .cab{background:#fff;display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:26px 28px 20px;border-bottom:3px solid #111}
.pf-c .cab img{width:190px;height:auto;flex:none;mix-blend-mode:multiply}
.pf-c .cab h1{margin:0;font-size:30px;font-weight:700;color:#111;line-height:1.1}
.pf-c .cab span{display:block;color:#111;font-size:15px;font-weight:600;margin-top:6px;letter-spacing:.4px}
.pf-c .sub{padding:8px 28px;background:#f2f2f2;font-size:12.5px;color:#444;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.pf-c .cu{padding:4px 28px 22px}
.pf-c h2{margin:22px 0 10px;font-size:15px;letter-spacing:1.2px;text-transform:uppercase;color:#111;border-bottom:3px solid #111;padding-bottom:4px}
.pf-c .gr{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.pf-c .it{break-inside:avoid;page-break-inside:avoid}
.pf-c .it img,.pf-c .it .pf-sf{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;display:block}
.pf-c .it b{display:block;margin-top:7px;font-size:14px}
.pf-c .it span{display:block;font-size:12px;color:#6b6b6b}
.pf-c .it .p{margin-top:2px;font-size:16px;font-weight:700;color:#b22222}
.pf-c .it .p small{font-weight:400;color:#777;font-size:11px}
.pf-c .pie{padding:10px 28px 16px;border-top:1px solid #e3e3e3;font-size:12px;color:#444;white-space:pre-line}

.pf-ed label{display:block;margin:8px 0 2px;font-size:12px}
.pf-fila{padding:6px 0;border-bottom:1px solid #eee5d8}
.pf-fila .f1{display:flex;align-items:center;gap:6px}
.pf-fila .n{flex:1;min-width:0;font-size:13px}
.pf-fila input[type=number]{width:92px}
.pf-fila details{margin:4px 0 0 28px;font-size:12px}
.pf-mv{padding:1px 7px;font-size:12px}
@media (max-width:700px){
  .pf-w{--u:.84px;padding:26px 18px}
  .pf-c .gr{grid-template-columns:repeat(2,1fr)}
  .pf-c .cab{padding:16px 14px 14px;gap:8px}.pf-c .cab img{width:130px}.pf-c .cab h1{font-size:21px}
  .pf-c .cu{padding:2px 14px 14px}
}
@media print{
  @page{size:letter;margin:25.4mm 31.75mm}
  body *{visibility:hidden!important}
  .pf-pg,.pf-pg *,.pf-c,.pf-c *{visibility:visible!important}
  .pf-pg,.pf-c{position:absolute;left:0;top:0;width:100%;max-width:none;margin:0}
  .pf-w{--u:1px!important;padding:0!important;border:0;box-shadow:none}
  .pf-c{border:0;border-radius:0}
  .pf-c .gr{grid-template-columns:repeat(3,1fr)}
  .pf-w i,.pf-w .hd,.pf-w .tit,.pf-c .cab,.pf-c .sub,.pf-c h2,.pf-sf{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`

export default function CRMPortafolio({ productos, permitidas, permDe, vendedor, hoy, onVolver }) {
  const [modo, setModo] = useState('portafolio')             // 'portafolio' | 'catalogo'
  const [tituloP, setTituloP] = useState('Portafolio para Distribuidores')
  const [tituloC, setTituloC] = useState('Catálogo de Productos')
  const [para, setPara] = useState('')                       // "Preparado para" (opcional)
  const [fecha, setFecha] = useState(hoy)
  const [conFecha, setConFecha] = useState(false)
  const [vigencia, setVigencia] = useState(sumaDias(hoy, 15))
  const [lista, setLista] = useState(permitidas[0] || 1)
  const [ajuste, setAjuste] = useState(0)                    // % general sobre la lista
  const [conPrecios, setConPrecios] = useState(true)
  const [conFotos, setConFotos] = useState(true)
  const [presentacion, setPresentacion] = useState(PRESENTACION)
  const [condiciones, setCondiciones] = useState(CONDICIONES)
  const [contacto, setContacto] = useState(() => contactoInicial(vendedor))
  const [fuera, setFuera] = useState({})                     // ids que el vendedor desmarcó
  const [ov, setOv] = useState({})                           // precios cambiados a mano por producto (precio del paquete)
  const [mu, setMu] = useState({})                           // unidades por paquete cambiadas a mano
  const [det, setDet] = useState({})                         // detalle (color, presentaciones) por producto
  const [car, setCar] = useState({})                         // características por producto
  const [tit, setTit] = useState({})                         // "Mostrar como": mismo título = misma viñeta
  const [famTxt, setFamTxt] = useState({})                   // texto de cada familia
  const [famIng, setFamIng] = useState({})                   // ingredientes de cada familia
  const [famEmp, setFamEmp] = useState({})                   // empaque de cada familia
  const [famNom, setFamNom] = useState({})                   // nombre con que se muestra cada familia
  const [orden, setOrden] = useState([])                     // orden de productos (ids)
  const [ordenFam, setOrdenFam] = useState([])               // orden de familias
  const [msg, setMsg] = useState('')
  const [pdf, setPdf] = useState(null)                       // PDF ya generado { blob, nombre, firma }
  const [generando, setGenerando] = useState(false)
  const docRef = useRef(null)                                // el documento que se convierte en PDF

  const esP = modo === 'portafolio'
  const titulo = esP ? tituloP : tituloC
  const toast = t => { setMsg(t); setTimeout(() => setMsg(''), 2500) }

  const cambiarModo = m => { setModo(m); setConFecha(m === 'catalogo') }

  // Orden de productos: el que fijó el vendedor y, al final, los demás
  const idsOrden = useMemo(() => {
    const ex = new Set(productos.map(p => String(p.id)))
    const a = orden.filter(id => ex.has(String(id)))
    const ya = new Set(a.map(String))
    return [...a, ...productos.filter(p => !ya.has(String(p.id))).map(p => p.id)]
  }, [productos, orden])

  const famsOrden = useMemo(() => {
    const todas = [...new Set(productos.map(famDe))].sort((a, b) => a.localeCompare(b))
    const a = ordenFam.filter(f => todas.includes(f))
    return [...a, ...todas.filter(f => !a.includes(f))]
  }, [productos, ordenFam])

  const mover = (id, d) => {
    const p = productos.find(x => String(x.id) === String(id))
    const f = famDe(p)
    const mismos = idsOrden.filter(i => famDe(productos.find(x => String(x.id) === String(i))) === f)
    const k = mismos.findIndex(i => String(i) === String(id)), j = k + d
    if (j < 0 || j >= mismos.length) return
    const arr = [...idsOrden]
    const a = arr.findIndex(i => String(i) === String(mismos[k])), b = arr.findIndex(i => String(i) === String(mismos[j]))
    ;[arr[a], arr[b]] = [arr[b], arr[a]]
    setOrden(arr)
  }
  const moverFam = (f, d) => {
    const k = famsOrden.indexOf(f), j = k + d
    if (j < 0 || j >= famsOrden.length) return
    const arr = [...famsOrden]; [arr[k], arr[j]] = [arr[j], arr[k]]
    setOrdenFam(arr)
  }

  // Valores por producto: lo que editó el vendedor, si no lo del Word de la empresa, si no lo de la base
  const tituloDe = p => (tit[p.id] || '').trim() || plantProd(p)?.titulo || p.nombre
  const detalleDe = p => det[p.id] !== undefined ? det[p.id]
    : (plantProd(p)?.detalle || (etiquetaPres(p, nUnidades(p)) ? `Presentaciones: ${etiquetaPres(p, nUnidades(p))}` : ''))
  const carDe = p => car[p.id] !== undefined ? car[p.id] : (plantProd(p)?.car || p.descripcion || '')

  // Valores por familia
  const nomFam = f => (famNom[f] || '').trim() || plantFam(f)?.nombre || f
  const textoFam = f => famTxt[f] !== undefined ? famTxt[f] : (plantFam(f)?.texto || '')
  const ingFam = f => famIng[f] !== undefined ? famIng[f] : (plantFam(f)?.ing || '')
  const empFam = f => famEmp[f] !== undefined ? famEmp[f] : (plantFam(f)?.emp || '')

  // Todas las filas posibles con su precio final, en el orden elegido
  const filas = useMemo(() => {
    const porId = {}
    productos.forEach(p => { porId[String(p.id)] = p })
    return idsOrden.map(id => porId[String(id)]).filter(Boolean).map(p => {
      const base = precioLista(p, lista)
      const autorizado = permDe(p.id).includes(Number(lista)) && base > 0
      const manual = ov[p.id] !== undefined && ov[p.id] !== '' ? Number(ov[p.id]) : null
      const nAuto = nUnidades(p)
      const n = mu[p.id] !== undefined && mu[p.id] !== '' ? Math.max(1, parseInt(mu[p.id], 10) || 1) : nAuto
      const unit = autorizado ? Math.round(base * (1 + (Number(ajuste) || 0) / 100)) : 0   // precio por unidad (de la lista)
      const precio = manual !== null ? manual : unit * n                                    // precio del paquete
      return { p, base, unit, n, nAuto, precio, autorizado, incluido: !fuera[p.id], foto: urlFoto(p) }
    })
  }, [productos, idsOrden, lista, ajuste, ov, mu, fuera, permDe])

  // Familias → viñetas (productos con el mismo título se juntan en una sola)
  const grupos = useMemo(() => {
    const porFam = {}
    filas.filter(f => f.incluido).forEach(f => {
      const fam = famDe(f.p)
      const g = (porFam[fam] = porFam[fam] || { fam, filas: [], entradas: [], idx: {} })
      g.filas.push(f)
      const nombre = tituloDe(f.p)
      const clave = nombre.toLowerCase()
      if (g.idx[clave] === undefined) { g.idx[clave] = g.entradas.length; g.entradas.push({ key: clave, nombre, filas: [] }) }
      g.entradas[g.idx[clave]].filas.push(f)
    })
    return famsOrden.filter(f => porFam[f]).map(f => ({ ...porFam[f], nombre: nomFam(f) }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, tit, famsOrden, famNom])

  // Detalle de una viñeta: junta los detalles de sus productos y combina las "Presentaciones"
  const detalleEntrada = en => {
    const otras = [], pres = []
    en.filas.forEach(f => detalleDe(f.p).split('\n').map(s => s.trim()).filter(Boolean).forEach(l => {
      const m = l.match(/^presentaci[oó]n(?:es)?\s*:\s*(.*)$/i)
      if (m) pres.push(m[1]); else if (!otras.includes(l)) otras.push(l)
    }))
    const p = unirPresentaciones(pres)
    return [...otras, p ? `Presentaciones: ${p}` : ''].filter(Boolean).join('\n')
  }
  const carEntrada = en => [...new Set(en.filas.map(f => carDe(f.p).trim()).filter(Boolean))].join(' ')
  const fotosEntrada = en => {
    const u = [...new Set(en.filas.map(f => f.foto).filter(Boolean))].slice(0, 3)
    return u.length ? u : ['']
  }
  const precioTxt = f => (f.precio > 0 ? M(f.precio) : 'Consultar')
  const preciosEntrada = (en, sinTitulo) => {
    if (sinTitulo) return en.filas.map(f => `- ${etiquetaPres(f.p, f.n) || f.p.nombre} = Precio por paquete ${precioTxt(f)}`)
    if (en.filas.length === 1) {
      const f = en.filas[0]
      return [`Precio: ${f.precio > 0 ? (f.n > 1 ? `${M(f.precio)} el paquete de ${f.n} unidades` : `${M(f.precio)} / ${f.p.unidad || 'kg'}`) : 'Consultar'}`]
    }
    return [`Precio: ${en.filas.map(f => `${precioTxt(f)}${etiquetaPres(f.p, f.n) ? ` (${etiquetaPres(f.p, f.n)})` : ''}`).join(' · ')}`]
  }

  const nIncl = filas.filter(f => f.incluido).length
  const conFoto = productos.filter(p => urlFoto(p)).length
  const firma = JSON.stringify([modo, tituloP, tituloC, para, fecha, conFecha, vigencia, lista, ajuste, conPrecios, conFotos, presentacion, condiciones, contacto, fuera, ov, mu, det, car, tit, famTxt, famIng, famEmp, famNom, idsOrden, famsOrden])
  const pdfVigente = !!pdf && pdf.firma === firma
  const subFecha = [conFecha ? fechaLarga(fecha) : '', para ? `Preparado para ${para}` : ''].filter(Boolean).join(' · ')
  const lineaVig = conPrecios && vigencia ? `Precios vigentes hasta el ${fechaLarga(vigencia)}` : ''
  const pieTexto = [condiciones.trim(), contacto.trim()].filter(Boolean).join('\n\n')

  const nombreArchivo = () =>
    `${esP ? 'Portafolio' : 'Catalogo'}_AhumadosMY${para ? '_' + para.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_') : ''}.pdf`

  // Convierte el documento en un PDF tamaño carta. Los cortes de página se hacen entre productos / familias, no a mitad de uno.
  const generarPDF = async () => {
    const el = docRef.current
    if (!el) return
    setGenerando(true); setPdf(null)
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
      const ESC = 2
      let cortes = []
      const canvas = await html2canvas(el, {
        scale: ESC, useCORS: true, backgroundColor: '#ffffff', windowWidth: 900, logging: false,
        onclone: (_d, clon) => {
          clon.style.border = '0'; clon.style.boxShadow = 'none'; clon.style.borderRadius = '0'
          const base = clon.getBoundingClientRect().top
          const set = new Set()
          const add = n => set.add(Math.round((n.getBoundingClientRect().top - base) * ESC))
          clon.querySelectorAll(':scope > h2').forEach(add)
          const fams = [...clon.querySelectorAll(esP ? ':scope > div:not(.hd)' : ':scope > .cu > div')]
          fams.forEach((fam, i) => {
            if (i > 0) add(fam)
            fam.querySelectorAll('.blk').forEach((b, k) => { if (k > 0) add(b) })
            const items = [...fam.querySelectorAll('.gr > .it')]
            if (items.length) {
              const t0 = items[0].getBoundingClientRect().top
              items.forEach(n => { if (Math.abs(n.getBoundingClientRect().top - t0) > 2) add(n) })
            }
          })
          cortes = [...set].sort((a, b) => a - b)
        },
      })
      const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' })
      const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight()
      const mLat = esP ? 0 : 6, mSup = 10
      const wmm = PW - 2 * mLat
      const pxPorMm = canvas.width / wmm
      const pagPx = Math.floor((PH - 2 * mSup) * pxPorMm)
      let y = 0, pag = 0
      while (y < canvas.height - 2) {
        let fin = Math.min(y + pagPx, canvas.height)
        if (fin < canvas.height) {
          const c = cortes.filter(v => v > y + pagPx * 0.35 && v <= fin).pop()
          if (c) fin = c
        }
        const alto = fin - y
        const rebanada = document.createElement('canvas')
        rebanada.width = canvas.width; rebanada.height = alto
        const ctx = rebanada.getContext('2d')
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, rebanada.width, rebanada.height)
        ctx.drawImage(canvas, 0, y, canvas.width, alto, 0, 0, canvas.width, alto)
        if (pag > 0) doc.addPage()
        doc.addImage(rebanada.toDataURL('image/jpeg', 0.92), 'JPEG', mLat, mSup, wmm, alto / pxPorMm)
        y = fin; pag++
      }
      setPdf({ blob: doc.output('blob'), nombre: nombreArchivo(), firma })
    } catch (e) {
      const m = String((e && e.message) || e)
      toast('No se pudo generar el PDF: ' + m + (/import|module|resolve/i.test(m) ? ' (¿ya corriste npm install html2canvas jspdf?)' : ''))
    } finally {
      setGenerando(false)
    }
  }

  const descargarPDF = () => {
    if (!pdf) return
    const url = URL.createObjectURL(pdf.blob)
    const a = document.createElement('a')
    a.href = url; a.download = pdf.nombre
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  // Comparte el PDF con el menú del celular (WhatsApp, correo…); si el navegador no puede, lo descarga
  const enviarPDF = async () => {
    if (!pdf) return
    const file = new File([pdf.blob], pdf.nombre, { type: 'application/pdf' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: titulo, text: `${titulo} · Ahumados M&Y` }); return } catch (e) { if (e && e.name === 'AbortError') return }
    }
    descargarPDF()
    toast('Se descargó el PDF. Adjúntalo en WhatsApp (en el PC, arrástralo a WhatsApp Web).')
  }

  return (
    <>
      <style>{CSS}</style>
      <div className="noprint">
        <button onClick={onVolver}>← Volver</button>
        <Hd t="📘 Portafolio y catálogo" />
        <Seg value={modo} onChange={cambiarModo} opts={[['portafolio', '📘 Portafolio'], ['catalogo', '🛍️ Catálogo']]} />
        <div className="mut" style={{ margin: '4px 0 8px' }}>
          {esP ? 'Copia del portafolio de la empresa: presentación, familias, productos con su detalle, precio y fotos, condiciones y contacto.'
            : 'Catálogo con portada y fotos grandes de cada producto, con su precio.'}
        </div>

        <div className="card pf-ed">
          <div className="cap">DATOS DEL DOCUMENTO</div>
          <label>Título</label>
          <input value={titulo} onChange={e => (esP ? setTituloP : setTituloC)(e.target.value)} />
          <label>Preparado para (opcional)</label>
          <input value={para} onChange={e => setPara(e.target.value)} placeholder="Ej. Distribuidora La Central" />
          <label className="row" style={{ cursor: 'pointer' }}>
            <span>Mostrar fecha</span>
            <input type="checkbox" style={{ width: 20, height: 20 }} checked={conFecha} onChange={e => setConFecha(e.target.checked)} />
          </label>
          {conFecha && <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />}
        </div>

        <div className="card pf-ed">
          <div className="cap">QUÉ MOSTRAR</div>
          <label className="row" style={{ cursor: 'pointer' }}>
            <span>Mostrar precios</span>
            <input type="checkbox" style={{ width: 20, height: 20 }} checked={conPrecios} onChange={e => setConPrecios(e.target.checked)} />
          </label>
          <label className="row" style={{ cursor: 'pointer' }}>
            <span>Mostrar fotos de los productos</span>
            <input type="checkbox" style={{ width: 20, height: 20 }} checked={conFotos} onChange={e => setConFotos(e.target.checked)} />
          </label>
          <div className="mut">📷 {conFoto} de {productos.length} productos tienen foto cargada.</div>
          {conPrecios && (
            <>
              <label>Precios vigentes hasta</label>
              <input type="date" value={vigencia} onChange={e => setVigencia(e.target.value)} />
              <label>Lista de precio</label>
              <select value={lista} onChange={e => { setLista(Number(e.target.value)); setOv({}) }}>
                {permitidas.map(n => <option key={n} value={n}>{nombreLista(n)}</option>)}
              </select>
              <label>Ajuste general (%): sube o baja todos los precios</label>
              <input type="number" value={ajuste} min="-50" max="50" onChange={e => setAjuste(e.target.value)} />
              <div className="mut">Solo ves las listas que Gerencia te autorizó. Abajo puedes cambiar el precio de un producto en particular.</div>
            </>
          )}
        </div>

        <details className="card pf-ed" open>
          <summary><b>🥓 Productos incluidos ({nIncl} de {filas.length})</b></summary>
          <div className="acts" style={{ margin: '8px 0' }}>
            <button onClick={() => setFuera({})}>✅ Marcar todos</button>
            <button onClick={() => setFuera(Object.fromEntries(filas.map(f => [f.p.id, true])))}>⬜ Quitar todos</button>
          </div>
          <div className="mut" style={{ margin: '6px 0' }}>
            Marca los productos que quieres mostrar. Usa ▲ ▼ para ordenar dentro de su familia.
            {conPrecios && ' Si un producto no tiene precio en la lista elegida, sale «Consultar» (o escríbele el precio a mano).'}
            {esP && ' En cada producto, el selector «🔗 Viñeta» dice con cuáles sale junto: la misma viñeta = un solo bloque, con las fotos lado a lado. Los recortes déjalos en su propia viñeta.'}
          </div>
          {famsOrden.map(fm => {
            const fs = filas.filter(f => famDe(f.p) === fm)
            if (!fs.length) return null
            const tits = []
            fs.forEach(x => { const k = tituloDe(x.p); const e = tits.find(y => y.t.toLowerCase() === k.toLowerCase()); if (e) e.n++; else tits.push({ t: k, n: 1 }) })
            const opciones = [...new Set([...tits.map(y => y.t), ...fs.map(x => x.p.nombre)])]
            return (
              <div key={fm}>
                <div className="row" style={{ margin: '12px 0 2px' }}>
                  <b>{nomFam(fm)}</b>
                  <span>
                    <button className="pf-mv" onClick={() => setFuera(s => { const n = { ...s }; fs.forEach(f => { delete n[f.p.id] }); return n })}>✅ todos</button>{' '}
                    <button className="pf-mv" onClick={() => setFuera(s => { const n = { ...s }; fs.forEach(f => { n[f.p.id] = true }); return n })}>⬜ ninguno</button>
                  </span>
                </div>
                {esP && <div className="mut" style={{ margin: '0 0 4px' }}>🔗 Viñetas: {tits.map(y => `${y.t} (${y.n})`).join(' · ')}</div>}
                {fs.map(f => (
                  <div className="pf-fila" key={f.p.id}>
                    <div className="f1">
                      <input type="checkbox" style={{ width: 20, height: 20 }} checked={f.incluido}
                        onChange={e => setFuera(s => ({ ...s, [f.p.id]: !e.target.checked }))} aria-label={f.p.nombre} />
                      <span className="n">{f.p.nombre}{conPrecios && !f.autorizado ? <span className="mut"> · sin precio en esta lista</span> : null}</span>
                      <button className="pf-mv" onClick={() => mover(f.p.id, -1)} aria-label="Subir">▲</button>
                      <button className="pf-mv" onClick={() => mover(f.p.id, 1)} aria-label="Bajar">▼</button>
                      {conPrecios && (
                        <input type="number" inputMode="numeric" value={ov[f.p.id] ?? ''} placeholder={f.precio > 0 ? String(f.precio) : 'precio'}
                          onChange={e => setOv(s => ({ ...s, [f.p.id]: e.target.value }))} aria-label={'Precio de ' + f.p.nombre} />
                      )}
                    </div>
                    {esP && (
                      <div className="mut" style={{ margin: '4px 0 0 28px' }}>
                        🔗 Viñeta{' '}
                        <select value={tituloDe(f.p)} onChange={e => setTit(s => ({ ...s, [f.p.id]: e.target.value }))} aria-label={'Viñeta de ' + f.p.nombre} style={{ maxWidth: '70%' }}>
                          {!opciones.includes(tituloDe(f.p)) && <option value={tituloDe(f.p)}>{tituloDe(f.p)}</option>}
                          {opciones.map(o => <option key={o} value={o}>{o === f.p.nombre ? `Solo: ${o}` : `Junto en «${o}»`}</option>)}
                        </select>
                      </div>
                    )}
                    {conPrecios && (f.nAuto > 1 || mu[f.p.id] !== undefined) && (
                      <div className="mut" style={{ margin: '4px 0 0 28px' }}>
                        📦 Unidades por paquete{' '}
                        <input type="number" min="1" style={{ width: 60 }} value={mu[f.p.id] ?? ''} placeholder={String(f.nAuto)}
                          onChange={e => setMu(s => ({ ...s, [f.p.id]: e.target.value }))} aria-label={'Unidades por paquete de ' + f.p.nombre} />
                        {' '}· {M(f.unit)} c/u × {f.n} = <b>{M(f.unit * f.n)}</b>
                      </div>
                    )}
                    {esP && (
                      <details>
                        <summary>✏️ Título, detalle y características</summary>
                        <label>Mostrar como</label>
                        <input value={tit[f.p.id] ?? ''} placeholder={tituloDe(f.p)} onChange={e => setTit(s => ({ ...s, [f.p.id]: e.target.value }))} />
                        <label>Detalle (color, presentaciones…)</label>
                        <textarea rows={3} value={detalleDe(f.p)} onChange={e => setDet(s => ({ ...s, [f.p.id]: e.target.value }))}
                          placeholder={'Disponible en color Caramelo y Rojo\nPresentaciones: Paquete de 500 g y 950 g'} />
                        <label>Características</label>
                        <textarea rows={3} value={carDe(f.p)} onChange={e => setCar(s => ({ ...s, [f.p.id]: e.target.value }))} />
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )
          })}
          <div className="mut" style={{ marginTop: 6 }}>Deja el precio vacío para usar el de la lista (con el ajuste general).</div>
        </details>

        <details className="card pf-ed">
          <summary><b>🗂️ Familias, orden y textos</b></summary>
          {famsOrden.map(fm => (
            <div key={fm} className="pf-fila">
              <div className="f1">
                <b className="n">{fm}</b>
                <button className="pf-mv" onClick={() => moverFam(fm, -1)} aria-label="Subir familia">▲</button>
                <button className="pf-mv" onClick={() => moverFam(fm, 1)} aria-label="Bajar familia">▼</button>
              </div>
              <label>Mostrar la familia como</label>
              <input value={famNom[fm] ?? ''} placeholder={nomFam(fm)} onChange={e => setFamNom(s => ({ ...s, [fm]: e.target.value }))} />
              {esP && (
                <>
                  <label>Texto bajo el título</label>
                  <textarea rows={2} value={textoFam(fm)} onChange={e => setFamTxt(s => ({ ...s, [fm]: e.target.value }))} />
                  <label>Ingredientes</label>
                  <textarea rows={2} value={ingFam(fm)} onChange={e => setFamIng(s => ({ ...s, [fm]: e.target.value }))} />
                  <label>Empaque</label>
                  <textarea rows={2} value={empFam(fm)} onChange={e => setFamEmp(s => ({ ...s, [fm]: e.target.value }))} />
                </>
              )}
            </div>
          ))}
          {esP && (
            <>
              <label>Presentación de la empresa</label>
              <textarea rows={7} value={presentacion} onChange={e => setPresentacion(e.target.value)} />
            </>
          )}
          <label>Condiciones comerciales</label>
          <textarea rows={3} value={condiciones} onChange={e => setCondiciones(e.target.value)} />
          <label>Contacto (por defecto, tu nombre y teléfono)</label>
          <textarea rows={3} value={contacto} onChange={e => setContacto(e.target.value)} />
        </details>

        <div className="acts">
          <button className="pri" disabled={!nIncl || generando} onClick={generarPDF}>
            {generando ? '⏳ Generando PDF…' : pdfVigente ? '🔄 Volver a generar PDF' : '📄 Generar PDF'}
          </button>
          <button disabled={!nIncl || generando} onClick={() => window.print()}>🖨️ Imprimir</button>
        </div>
        {pdfVigente && (
          <div className="card">
            <b>✅ PDF listo</b> <span className="mut">{pdf.nombre} · {Math.max(1, Math.round(pdf.blob.size / 1024))} KB</span>
            <div className="acts">
              <button className="pri" onClick={enviarPDF}>📲 Enviar PDF</button>
              <button onClick={descargarPDF}>⬇️ Descargar</button>
            </div>
          </div>
        )}
        {msg && <div className="al">{msg}</div>}
        <div className="mut">«Enviar PDF» abre el menú de compartir del celular (WhatsApp, correo…); si el navegador no lo permite, descarga el archivo. Si cambias algo, vuelve a generar el PDF.</div>
      </div>

      {/* ---------- DOCUMENTO (lo que se imprime) ---------- */}
      {esP ? (
        <div className="pf-pg">
          <div className="pf-w" ref={docRef}>
            <div className="hd"><img src={LOGO} alt="Ahumados M&Y" /></div>
            <h1 className="tit">{titulo}</h1>
            <p className="emp">AHUMADOS M&amp;Y<br />100% Sabor.</p>
            {subFecha && <p className="fec">{subFecha}</p>}

            <h2>Presentación de la Empresa</h2>
            <p className="j">{presentacion}</p>

            <h2>Productos</h2>
            {lineaVig && <p><b>{lineaVig}</b></p>}
            {grupos.map(g => {
              const ing = ingFam(g.fam).trim(), emp = empFam(g.fam).trim()
              return (
                <div key={g.fam}>
                  <h3>{g.nombre}</h3>
                  {textoFam(g.fam).trim() && <p>{textoFam(g.fam)}</p>}
                  {g.entradas.map(en => {
                    const sinTitulo = g.entradas.length === 1 && en.nombre.toLowerCase() === g.nombre.toLowerCase()
                    const d = detalleEntrada(en).trim(), c = carEntrada(en)
                    const precios = conPrecios ? preciosEntrada(en, sinTitulo) : []
                    return (
                      <div className="blk" key={en.key}>
                        {!sinTitulo && <div className="prod"><i>◆</i><b>{en.nombre}</b></div>}
                        {sinTitulo && conPrecios
                          ? <p>{'Presentaciones:\n' + precios.join('\n')}</p>
                          : (
                            <>
                              {d && <p>{d}</p>}
                              {precios.length > 0 && <p>{precios.join('\n')}</p>}
                            </>
                          )}
                        {c && <p>{'Características: ' + c}</p>}
                        {conFotos && (
                          <div className="fotos">
                            {fotosEntrada(en).map((u, i) => <Foto key={i} src={u} alt={en.nombre} letra={(en.nombre || '?')[0]} />)}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {(ing || emp) && (
                    <div className="fam-fin">
                      {ing && <p>{'Ingredientes: ' + ing}</p>}
                      {emp && <p>{'Empaque: ' + emp}</p>}
                    </div>
                  )}
                </div>
              )
            })}
            {!grupos.length && <p>Selecciona al menos un producto.</p>}

            {condiciones.trim() && (<><h2>Condiciones Comerciales</h2><p>{condiciones}</p></>)}
            {contacto.trim() && (<><h2>Contacto</h2><p>{contacto}</p></>)}
          </div>
        </div>
      ) : (
        <div className="pf-c" ref={docRef}>
          <div className="cab">
            <img src={LOGO} alt="Ahumados M&Y" />
            <div><h1>{titulo}</h1><span>AHUMADOS M&amp;Y · 100% Sabor.</span></div>
          </div>
          {(subFecha || lineaVig) && (
            <div className="sub"><span>{subFecha}</span><b>{lineaVig}</b></div>
          )}
          <div className="cu">
            {grupos.map(g => (
              <div key={g.fam}>
                <h2>{g.nombre}</h2>
                <div className="gr">
                  {g.filas.map(f => (
                    <div className="it" key={f.p.id}>
                      {conFotos && <Foto src={f.foto} alt={f.p.nombre} letra={(f.p.nombre || '?')[0]} />}
                      <b>{f.p.nombre}</b>
                      {etiquetaPres(f.p, f.n) ? <span>{etiquetaPres(f.p, f.n)}</span> : null}
                      {conPrecios ? (f.precio > 0 ? <div className="p">{M(f.precio)} <small>{f.n > 1 ? `/ paquete de ${f.n}` : `/ ${f.p.unidad || 'kg'}`}</small></div> : <div className="p"><small>Consultar precio</small></div>) : null}
                      {conPrecios && f.n > 1 && f.unit > 0 && (ov[f.p.id] === undefined || ov[f.p.id] === '') ? <span>{M(f.unit)} c/u</span> : null}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!grupos.length && <p>Selecciona al menos un producto.</p>}
          </div>
          {pieTexto && <div className="pie">{pieTexto}</div>}
        </div>
      )}
    </>
  )
}