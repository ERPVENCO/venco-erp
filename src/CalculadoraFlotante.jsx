import { useEffect, useRef, useState } from 'react'

const ROJO = '#B22222'
const FONDO = '#F4F1ED'

// ---- Tamaños (ajústalos aquí si la quieres aún más pequeña o más grande) ----
const BOTON_FLOTANTE = 34   // diámetro del botón 🧮
const ANCHO_PANEL = 196     // ancho de la ventanita
const ALTO_TECLA = 30       // alto de cada tecla
const AUMENTO = 1.4         // cuánto crece la ventana al darle "A+"

// Unidades: f = cuánto vale 1 unidad en la unidad base (kg para masa, L para volumen)
const MASA = {
  kg:     { n: 'Kilogramo (kg)',          c: 'kg',       f: 1 },
  g:      { n: 'Gramo (g)',               c: 'g',        f: 0.001 },
  lb:     { n: 'Libra (500 g)',           c: 'lb',       f: 0.5 },
  lbi:    { n: 'Libra inglesa (453,6 g)', c: 'lb ingl.', f: 0.45359237 },
  oz:     { n: 'Onza (oz)',               c: 'oz',       f: 0.028349523125 },
  arroba: { n: 'Arroba (12,5 kg)',        c: '@',        f: 12.5 },
}
const VOL = {
  l:   { n: 'Litro (L)',       c: 'L',   f: 1 },
  ml:  { n: 'Mililitro (ml)',  c: 'ml',  f: 0.001 },
  gal: { n: 'Galón (3,785 L)', c: 'gal', f: 3.785411784 },
}

const fmtNum = (n) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 4 })

// Muestra el número que se está tecleando con formato colombiano (1.234,5)
function fmtDisplay(s) {
  if (s === 'Error' || /e/i.test(s)) return s
  const neg = s.startsWith('-')
  const [ent, dec] = s.replace('-', '').split('.')
  const entFmt = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return (neg ? '-' : '') + entFmt + (dec !== undefined ? ',' + dec : '')
}

function aplicar(a, b, op) {
  let r
  if (op === '+') r = a + b
  else if (op === '−') r = a - b
  else if (op === '×') r = a * b
  else if (op === '÷') { if (b === 0) return null; r = a / b }
  return Number(r.toPrecision(12))
}

// lado: 'izquierda' | 'derecha' → esquina del botón flotante (para no chocar con el icono de Veya)
export default function CalculadoraFlotante({ lado = 'izquierda' }) {
  const [abierta, setAbierta] = useState(false)
  const [minimizada, setMinimizada] = useState(false)
  const [grande, setGrande] = useState(false)
  const [tab, setTab] = useState('calc')
  const [pos, setPos] = useState(null) // null = esquina inferior

  const panelRef = useRef(null)
  const drag = useRef(null)

  // Solo una ventana flotante abierta a la vez (calculadora o notas)
  useEffect(() => {
    const h = (e) => { if (e.detail !== 'calc') setAbierta(false) }
    window.addEventListener('flotante-abierto', h)
    return () => window.removeEventListener('flotante-abierto', h)
  }, [])
  const alternar = () => {
    const nueva = !abierta
    setAbierta(nueva); setMinimizada(false)
    if (nueva) window.dispatchEvent(new CustomEvent('flotante-abierto', { detail: 'calc' }))
  }

  // Al agrandar o achicar, si la ventana fue movida, se mantiene dentro de la pantalla
  useEffect(() => {
    if (!pos || !panelRef.current) return
    const w = panelRef.current.offsetWidth
    const h = panelRef.current.offsetHeight
    setPos((p) => p && ({
      left: Math.min(p.left, Math.max(0, window.innerWidth - w)),
      top: Math.min(p.top, Math.max(0, window.innerHeight - h)),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grande, minimizada])

  // ---------- Calculadora ----------
  const [cur, setCur] = useState('0')
  const [prev, setPrev] = useState(null)
  const [op, setOp] = useState(null)
  const [nuevo, setNuevo] = useState(true)
  const [hist, setHist] = useState('')

  const reset = () => { setCur('0'); setPrev(null); setOp(null); setNuevo(true); setHist('') }

  const digito = (d) => {
    if (cur === 'Error') { setCur(d); setNuevo(false); setHist(''); return }
    if (nuevo) { setCur(d); setNuevo(false); return }
    if (cur.replace(/[-.]/g, '').length >= 15) return
    setCur(cur === '0' ? d : cur + d)
  }
  const punto = () => {
    if (cur === 'Error' || nuevo) { setCur('0.'); setNuevo(false); return }
    if (!cur.includes('.')) setCur(cur + '.')
  }
  const operador = (o) => {
    if (cur === 'Error') return
    const c = parseFloat(cur)
    if (prev !== null && op && !nuevo) {
      const r = aplicar(prev, c, op)
      if (r === null) { setCur('Error'); setPrev(null); setOp(null); setNuevo(true); setHist('No se divide por 0'); return }
      setPrev(r); setCur(String(r)); setHist(fmtDisplay(String(r)) + ' ' + o)
    } else {
      setPrev(c); setHist(fmtDisplay(String(c)) + ' ' + o)
    }
    setOp(o); setNuevo(true)
  }
  const igual = () => {
    if (!op || prev === null || cur === 'Error') return
    const c = parseFloat(cur)
    const r = aplicar(prev, c, op)
    if (r === null) { setCur('Error'); setHist('No se divide por 0') }
    else { setHist(`${fmtDisplay(String(prev))} ${op} ${fmtDisplay(String(c))} =`); setCur(String(r)) }
    setPrev(null); setOp(null); setNuevo(true)
  }
  const porcentaje = () => {
    if (cur === 'Error') return
    const c = parseFloat(cur)
    const r = prev !== null && (op === '+' || op === '−') ? (prev * c) / 100 : c / 100
    setCur(String(Number(r.toPrecision(12)))); setNuevo(false)
  }
  const signo = () => {
    if (cur === 'Error' || cur === '0') return
    setCur(cur.startsWith('-') ? cur.slice(1) : '-' + cur)
  }
  const borrar = () => {
    if (cur === 'Error' || nuevo) return
    if (cur.length <= 1 || (cur.length === 2 && cur.startsWith('-'))) setCur('0')
    else setCur(cur.slice(0, -1))
  }

  // Teclado (solo cuando la calculadora está abierta y no se escribe en un campo)
  const teclaRef = useRef(null)
  teclaRef.current = (e) => {
    const t = e.target
    if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
    let usada = true
    if (/^[0-9]$/.test(e.key)) digito(e.key)
    else if (e.key === '.' || e.key === ',') punto()
    else if (e.key === '+') operador('+')
    else if (e.key === '-') operador('−')
    else if (e.key === '*') operador('×')
    else if (e.key === '/') operador('÷')
    else if (e.key === '%') porcentaje()
    else if (e.key === 'Enter' || e.key === '=') igual()
    else if (e.key === 'Backspace') borrar()
    else if (e.key === 'Escape') reset()
    else usada = false
    if (usada) e.preventDefault()
  }
  useEffect(() => {
    if (!abierta || minimizada || tab !== 'calc') return
    const h = (e) => teclaRef.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [abierta, minimizada, tab])

  // ---------- Arrastrar ----------
  const onDown = (e) => {
    if (e.target.closest('button')) return
    const r = panelRef.current.getBoundingClientRect()
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e) => {
    if (!drag.current) return
    const w = panelRef.current.offsetWidth
    const h = panelRef.current.offsetHeight
    const x = Math.min(Math.max(0, e.clientX - drag.current.dx), Math.max(0, window.innerWidth - w))
    const y = Math.min(Math.max(0, e.clientY - drag.current.dy), Math.max(0, window.innerHeight - h))
    setPos({ left: x, top: y })
  }
  const onUp = () => { drag.current = null }

  // ---------- Botones ----------
  const filas = [
    [['C', reset, 'f'], ['⌫', borrar, 'f'], ['%', porcentaje, 'f'], ['÷', () => operador('÷'), 'o']],
    [['7', () => digito('7')], ['8', () => digito('8')], ['9', () => digito('9')], ['×', () => operador('×'), 'o']],
    [['4', () => digito('4')], ['5', () => digito('5')], ['6', () => digito('6')], ['−', () => operador('−'), 'o']],
    [['1', () => digito('1')], ['2', () => digito('2')], ['3', () => digito('3')], ['+', () => operador('+'), 'o']],
    [['±', signo, 'f'], ['0', () => digito('0')], [',', punto], ['=', igual, 'e']],
  ]
  const estiloBoton = (t, activo) => ({
    height: ALTO_TECLA, border: 'none', borderRadius: 7, fontSize: 14, fontWeight: 600, cursor: 'pointer', padding: 0,
    background: t === 'e' ? ROJO : t === 'o' ? (activo ? ROJO : '#F3DADA') : t === 'f' ? '#E8E2DA' : '#fff',
    color: t === 'e' ? '#fff' : t === 'o' ? (activo ? '#fff' : ROJO) : '#2b2b2b',
    boxShadow: '0 1px 0 rgba(0,0,0,0.12)',
  })
  const btnCab = { background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', borderRadius: 5, minWidth: 20, height: 18, cursor: 'pointer', fontSize: 10.5, padding: '0 4px', fontWeight: 700 }

  const k = Math.min(grande ? AUMENTO : 1, (window.innerWidth - 12) / ANCHO_PANEL)
  const ladoCss = lado === 'derecha' ? 'right' : 'left'
  const posStyle = pos ? { left: pos.left, top: pos.top } : { [ladoCss]: 16, bottom: 100 }

  return (
    <>
      <button
        onClick={alternar}
        aria-label={abierta ? 'Cerrar calculadora' : 'Abrir calculadora'}
        title="Calculadora y conversor"
        style={{
          position: 'fixed', [ladoCss]: 16, bottom: 16, width: BOTON_FLOTANTE, height: BOTON_FLOTANTE, borderRadius: '50%',
          border: 'none', background: ROJO, color: '#fff', fontSize: 16, cursor: 'pointer', padding: 0,
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)', zIndex: 9998, opacity: 0.92,
        }}
      >
        {abierta ? '✕' : '🧮'}
      </button>

      {abierta && (
        <div
          ref={panelRef}
          style={{
            position: 'fixed', ...posStyle, width: ANCHO_PANEL * k, background: FONDO, borderRadius: 10,
            boxShadow: '0 6px 20px rgba(0,0,0,0.35)', zIndex: 9999, overflow: 'hidden',
            fontFamily: 'inherit', border: '1px solid #d9d2c8',
          }}
        >
          <div style={{ zoom: k }}>
          <div
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{
              background: ROJO, color: '#fff', padding: '4px 8px', display: 'flex', alignItems: 'center',
              justifyContent: 'space-between', cursor: 'grab', touchAction: 'none', userSelect: 'none',
            }}
          >
            <strong style={{ fontSize: 11 }}>🧮 Calculadora</strong>
            <span style={{ display: 'flex', gap: 4 }}>
              <button onClick={() => setGrande(!grande)} aria-label={grande ? 'Achicar' : 'Agrandar'} title={grande ? 'Achicar' : 'Agrandar'} style={btnCab}>{grande ? 'A−' : 'A+'}</button>
              <button onClick={() => setMinimizada(!minimizada)} aria-label="Minimizar" style={btnCab}>{minimizada ? '▢' : '–'}</button>
              <button onClick={() => setAbierta(false)} aria-label="Cerrar" style={btnCab}>✕</button>
            </span>
          </div>

          {!minimizada && (
            <div style={{ padding: 6 }}>
              <div style={{ display: 'flex', gap: 4, marginBottom: 5 }}>
                {[['calc', 'Calculadora'], ['conv', 'Conversor']].map(([k, t]) => (
                  <button key={k} onClick={() => setTab(k)}
                    style={{
                      flex: 1, padding: '3px 0', borderRadius: 6, border: `1px solid ${tab === k ? ROJO : '#cfc7bb'}`,
                      background: tab === k ? ROJO : '#fff', color: tab === k ? '#fff' : '#444', fontWeight: 600, cursor: 'pointer', fontSize: 10.5,
                    }}>
                    {t}
                  </button>
                ))}
              </div>

              {tab === 'calc' ? (
                <>
                  <div style={{ background: '#fff', borderRadius: 7, padding: '3px 8px', marginBottom: 5, textAlign: 'right', minHeight: 38 }}>
                    <div style={{ fontSize: 9.5, color: '#888', minHeight: 11 }}>{hist}</div>
                    <div style={{ fontSize: cur.length > 10 ? 14 : 19, fontWeight: 700, color: '#222', wordBreak: 'break-all' }}>
                      {fmtDisplay(cur)}
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                    {filas.flat().map(([t, fn, tipo]) => (
                      <button key={t} onClick={fn} style={estiloBoton(tipo, tipo === 'o' && op === t && nuevo)}>{t}</button>
                    ))}
                  </div>
                </>
              ) : (
                <Conversor />
              )}
            </div>
          )}
          </div>
        </div>
      )}
    </>
  )
}

function Conversor() {
  const [cat, setCat] = useState('masa')
  const [valor, setValor] = useState('1')
  const [de, setDe] = useState('kg')
  const [a, setA] = useState('lb')

  const tabla = cat === 'masa' ? MASA : VOL
  const cambiarCat = (c) => {
    const t = c === 'masa' ? MASA : VOL
    const ks = Object.keys(t)
    setCat(c); setDe(ks[0]); setA(ks[1])
  }
  const v = parseFloat(String(valor).replace(',', '.'))
  const base = isNaN(v) ? null : v * tabla[de].f
  const conv = (u) => (base === null ? '—' : fmtNum(base / tabla[u].f))

  const campo = {
    width: '100%', padding: '4px 5px', borderRadius: 6, border: '1px solid #cfc7bb',
    fontSize: 11.5, background: '#fff', color: '#222', boxSizing: 'border-box',
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 5 }}>
        {[['masa', '⚖️ Peso'], ['vol', '🧴 Volumen']].map(([k, t]) => (
          <button key={k} onClick={() => cambiarCat(k)}
            style={{
              flex: 1, padding: '3px 0', borderRadius: 6, border: '1px solid #cfc7bb', cursor: 'pointer', fontSize: 10.5,
              background: cat === k ? '#E8D9D9' : '#fff', color: cat === k ? ROJO : '#555', fontWeight: 600,
            }}>
            {t}
          </button>
        ))}
      </div>

      <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal"
        placeholder="Cantidad" style={{ ...campo, fontSize: 15, fontWeight: 700, marginBottom: 5 }} />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 3, alignItems: 'center', marginBottom: 5 }}>
        <select value={de} onChange={(e) => setDe(e.target.value)} style={campo}>
          {Object.entries(tabla).map(([k, u]) => <option key={k} value={k}>{u.c}</option>)}
        </select>
        <button onClick={() => { setDe(a); setA(de) }} aria-label="Invertir"
          style={{ border: 'none', background: '#E8E2DA', borderRadius: 6, width: 22, height: 24, cursor: 'pointer', fontSize: 12, padding: 0 }}>⇄</button>
        <select value={a} onChange={(e) => setA(e.target.value)} style={campo}>
          {Object.entries(tabla).map(([k, u]) => <option key={k} value={k}>{u.c}</option>)}
        </select>
      </div>

      <div style={{ background: '#fff', borderRadius: 7, padding: '4px 8px', textAlign: 'center', marginBottom: 5 }}>
        <div style={{ fontSize: 17, fontWeight: 700, color: ROJO }}>{conv(a)}</div>
        <div style={{ fontSize: 9.5, color: '#777' }}>{tabla[a].n}</div>
      </div>

      <div style={{ maxHeight: 84, overflowY: 'auto', background: '#fff', borderRadius: 7 }}>
        {Object.entries(tabla).filter(([k]) => k !== de).map(([k, u]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 8px', fontSize: 10.5, borderBottom: '1px solid #f0ece6' }}>
            <span style={{ color: '#666' }}>{u.c}</span>
            <strong>{conv(k)}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}