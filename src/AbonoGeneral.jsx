// AbonoGeneral.jsx — Ventana de abono para Cuentas por Cobrar (tipo="cxc") y Cuentas por Pagar (tipo="cxp").
//
// Sirve para una factura ("Abonar") o para varias del mismo cliente/proveedor (casillas marcadas → "Abono general").
//  - El valor del abono se reparte desde la factura más antigua. Si alcanza, las cancela todas.
//  - El pago puede ir con varios métodos (efectivo, transferencia, efectivo + transferencia, transferencia + transferencia).
//  - Antes de guardar muestra cómo se va a aplicar. Todo se guarda de una vez en la base de datos (función
//    registrar_abono_cxc / registrar_abono_cxp): si algo falla, no queda nada a medias.
//
// facturas: [{ id, folio, tercero, fecha, total, pagado, saldo }]  (fecha: texto que ordena de más antigua a más nueva)
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import PagoMultiple, { pagoVacio, partesDePago, errorDePago, repartirAbono, repartirMetodos, fmtCOP, nombreCuentaPago } from './PagoMultiple'

const COLOR_ROJO = '#B22222'
const COLOR_FONDO = '#F4F1ED'

const CONFIG = {
  cxc: { fn: 'registrar_abono_cxc', param: 'p_ventas', tercero: 'Cliente', pagado: 'Ya cobrado', verbo: 'Entró a la cuenta', tabla: 'ingresos' },
  cxp: { fn: 'registrar_abono_cxp', param: 'p_compras', tercero: 'Proveedor', pagado: 'Ya pagado', verbo: 'Salió de la cuenta', tabla: 'egresos' },
}

const num = (v) => parseFloat(v) || 0
const r2 = (n) => Math.round(n * 100) / 100

// "YYYY-MM-DDTHH:mm" en hora de Bogotá, listo para <input type="datetime-local">
const ahoraBogotaDatetimeLocal = () => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const o = (t) => partes.find((p) => p.type === t)?.value
  return `${o('year')}-${o('month')}-${o('day')}T${o('hour') === '24' ? '00' : o('hour')}:${o('minute')}`
}

const fechaCorta = (f) => { const s = String(f || '').slice(0, 10).split('-'); return s.length === 3 ? `${s[2]}/${s[1]}/${s[0]}` : '—' }

const auditar = async (accion, tabla, descripcion) => {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('auditoria').insert([{
      tabla, accion, descripcion, datos_anteriores: null,
      usuario_email: user?.email || 'desconocido', fecha: new Date().toISOString(),
    }])
  } catch (e) {
    console.error('Auditoría:', e)
  }
}

const campo = { padding: '8px 10px', borderRadius: 6, border: '1px solid #ccc', fontSize: 14, boxSizing: 'border-box', width: '100%' }
const etiqueta = { display: 'block', fontSize: 13, color: '#555', marginBottom: 4 }
const btnRojo = { background: COLOR_ROJO, color: '#fff', border: 'none', borderRadius: 8, padding: '10px 16px', cursor: 'pointer', fontWeight: 600 }
const btnSecundario = { background: '#fff', color: '#333', border: '1px solid #ccc', borderRadius: 8, padding: '10px 16px', cursor: 'pointer', fontWeight: 600 }
const th = { padding: '6px 8px', fontSize: 10, color: '#9A8E85', fontWeight: 500, textAlign: 'left', whiteSpace: 'nowrap', borderBottom: '1px solid #DDD8CF' }
const td = { padding: '6px 8px', fontSize: 12, whiteSpace: 'nowrap' }

export default function AbonoGeneral({ tipo, facturas, onClose, onGuardado }) {
  const cfg = CONFIG[tipo]
  const [marcadas, setMarcadas] = useState(() => new Set(facturas.map((f) => f.id)))
  const [monto, setMonto] = useState('')
  const [montoManual, setMontoManual] = useState(false)
  const [fecha, setFecha] = useState(ahoraBogotaDatetimeLocal())
  const [nota, setNota] = useState('')
  const [pago, setPago] = useState(pagoVacio())
  const [guardando, setGuardando] = useState(false)
  const [errorServidor, setErrorServidor] = useState('')

  const sel = facturas.filter((f) => marcadas.has(f.id))
  const saldoSel = r2(sel.reduce((s, f) => s + f.saldo, 0))

  // Mientras no escribas el valor, el abono es el saldo de lo que está marcado
  useEffect(() => {
    if (!montoManual) setMonto(saldoSel > 0 ? String(saldoSel) : '')
  }, [saldoSel, montoManual])

  const montoN = r2(num(monto))
  const reparto = repartirAbono(sel, montoN)
  const partes = partesDePago(pago, montoN)
  const usos = repartirMetodos(partes, reparto.map((r) => ({ id: r.id, aplicar: r.aplicar })))
  const usosDe = (id) => usos.find((u) => u.id === id)?.usos || []

  let error = ''
  if (sel.length === 0) error = 'Marca al menos una factura'
  else if (montoN <= 0) error = 'Ingresa el valor del abono'
  else if (montoN > saldoSel + 0.005) error = `El abono (${fmtCOP(montoN)}) supera el saldo de las facturas seleccionadas (${fmtCOP(saldoSel)})`
  else error = errorDePago(pago, montoN)

  const alternar = (id) => {
    setMarcadas((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id); else n.add(id)
      return n
    })
  }

  const guardar = async () => {
    if (error || guardando) return
    setGuardando(true)
    setErrorServidor('')
    const { data, error: e } = await supabase.rpc(cfg.fn, {
      [cfg.param]: sel.map((f) => f.id),
      p_monto: montoN,
      p_fecha: fecha,
      p_nota: nota.trim() || null,
      p_partes: partes,
    })
    setGuardando(false)
    if (e) { setErrorServidor(e.message); return }
    const resumenPago = partes.map((p) => `${nombreCuentaPago(p.metodo === 'efectivo' ? 'efectivo' : p.cuenta)} ${fmtCOP(p.monto)}`).join(' + ')
    await auditar(
      sel.length > 1 ? 'ABONO GENERAL' : 'ABONO',
      cfg.tabla,
      `${sel[0].tercero} — ${sel.map((f) => f.folio).join(', ')} — ${fmtCOP(montoN)} (${resumenPago})`
    )
    onGuardado(data, montoN)
  }

  const esGeneral = facturas.length > 1

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: COLOR_FONDO, borderRadius: 14, padding: 24, width: 640, maxWidth: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 style={{ color: COLOR_ROJO, marginTop: 0, marginBottom: 4 }}>{esGeneral ? 'Abono general' : 'Registrar abono'}</h2>
        <p style={{ color: '#555', fontSize: 14, margin: '0 0 12px' }}>
          {cfg.tercero}: <b>{facturas[0].tercero}</b>{!esGeneral && <> — Folio {facturas[0].folio}</>}
        </p>

        {/* Facturas */}
        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, marginBottom: 14, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {esGeneral && <th style={th}></th>}
                <th style={th}>Folio</th>
                <th style={th}>Fecha</th>
                <th style={{ ...th, textAlign: 'right' }}>Total</th>
                <th style={{ ...th, textAlign: 'right' }}>{cfg.pagado}</th>
                <th style={{ ...th, textAlign: 'right' }}>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {[...facturas].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0)).map((f) => (
                <tr key={f.id} style={{ borderTop: '1px solid #eee', opacity: marcadas.has(f.id) ? 1 : 0.45 }}>
                  {esGeneral && (
                    <td style={td}><input type="checkbox" checked={marcadas.has(f.id)} onChange={() => alternar(f.id)} /></td>
                  )}
                  <td style={td}>{f.folio}</td>
                  <td style={td}>{fechaCorta(f.fecha)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{fmtCOP(f.total)}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#1e7e34' }}>{fmtCOP(f.pagado)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: COLOR_ROJO }}>{fmtCOP(f.saldo)}</td>
                </tr>
              ))}
            </tbody>
            {esGeneral && (
              <tfoot>
                <tr style={{ background: COLOR_FONDO, borderTop: '2px solid #DDD8CF' }}>
                  <td style={{ ...td, fontWeight: 700 }} colSpan={5}>Saldo de las {sel.length} facturas marcadas</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: COLOR_ROJO }}>{fmtCOP(saldoSel)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Valor y fecha */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <div>
            <label style={etiqueta}>Valor del abono</label>
            <input type="number" inputMode="decimal" min="0" autoFocus value={monto}
              onChange={(e) => { setMonto(e.target.value); setMontoManual(true) }} style={campo} />
          </div>
          <div>
            <label style={etiqueta}>Fecha y hora</label>
            <input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} style={campo} />
          </div>
        </div>

        {/* Forma de pago (uno o varios métodos) */}
        <div style={{ marginBottom: 12 }}>
          <PagoMultiple total={montoN} value={pago} onChange={setPago} inp={campo} lbl={etiqueta} verbo={cfg.verbo} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={etiqueta}>Nota (opcional)</label>
          <input type="text" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. Pago de la semana" style={campo} />
        </div>

        {/* Vista previa de cómo se aplica */}
        {sel.length > 0 && montoN > 0 && (
          <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 12, marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Así se aplica el abono (de la factura más antigua a la más nueva)</div>
            {reparto.map((r) => (
              <div key={r.id} style={{ padding: '5px 0', borderTop: '1px solid #f0f0f0', fontSize: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span><b>{r.folio}</b> · saldo {fmtCOP(r.saldo)}</span>
                  <span style={{ fontWeight: 700, color: r.aplicar <= 0 ? '#999' : r.queda < 1 ? '#1e7e34' : '#b8860b' }}>
                    {r.aplicar <= 0 ? 'Sin abono' : r.queda < 1 ? `Se cancela (${fmtCOP(r.aplicar)})` : `Abono ${fmtCOP(r.aplicar)} · queda ${fmtCOP(r.queda)}`}
                  </span>
                </div>
                {usosDe(r.id).length > 0 && (
                  <div style={{ color: '#777', marginTop: 2 }}>
                    {usosDe(r.id).map((u) => `${nombreCuentaPago(u.metodo === 'efectivo' ? 'efectivo' : u.cuenta)} ${fmtCOP(u.monto)}`).join(' + ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {(error || errorServidor) && (
          <div style={{ background: '#fdecea', color: COLOR_ROJO, padding: '8px 12px', borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
            {errorServidor || error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <button type="button" style={btnSecundario} onClick={onClose}>Cancelar</button>
          <button type="button" style={{ ...btnRojo, opacity: error || guardando ? 0.5 : 1, cursor: error || guardando ? 'not-allowed' : 'pointer' }} disabled={!!error || guardando} onClick={guardar}>
            {guardando ? 'Guardando...' : esGeneral ? 'Guardar abono general' : 'Guardar abono'}
          </button>
        </div>
      </div>
    </div>
  )
}
