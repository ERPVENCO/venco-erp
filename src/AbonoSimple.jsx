// AbonoSimple.jsx — Formulario de abono de UNA factura (botón "Abonar"), como el de antes pero con los
// métodos de pago nuevos (efectivo, transferencia, efectivo + transferencia, transferencia + transferencia).
// Sirve para Cuentas por Cobrar (tipo="cxc") y Cuentas por Pagar (tipo="cxp").
// Para varias facturas marcadas con las casillas se usa AbonoGeneral.jsx.
//
// factura: { id, folio, tercero, total, pagado, saldo, deudaTercero }
//   deudaTercero = lo que se le debe / debe en TODAS sus facturas pendientes (se muestra solo si es distinto al saldo de esta)
import { useState } from 'react'
import { supabase } from './supabase'
import PagoMultiple, { pagoVacio, partesDePago, errorDePago, fmtCOP, nombreCuentaPago } from './PagoMultiple'

const COLOR_ROJO = '#B22222'
const COLOR_FONDO = '#F4F1ED'

const CONFIG = {
  cxc: { fn: 'registrar_abono_cxc', param: 'p_ventas', pagado: 'Ya cobrado', debe: 'Debe en esta factura', deudaTotal: 'Deuda total del cliente (todas sus facturas)', verbo: 'Entró a la cuenta', tabla: 'ingresos' },
  cxp: { fn: 'registrar_abono_cxp', param: 'p_compras', pagado: 'Ya pagado', debe: 'Se debe en esta factura', deudaTotal: 'Deuda total con el proveedor (todas sus facturas)', verbo: 'Salió de la cuenta', tabla: 'egresos' },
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

export default function AbonoSimple({ tipo, factura, onClose, onGuardado }) {
  const cfg = CONFIG[tipo]
  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState(ahoraBogotaDatetimeLocal())
  const [pago, setPago] = useState(pagoVacio())
  const [concepto, setConcepto] = useState(`Abono factura ${factura.folio}`)
  const [guardando, setGuardando] = useState(false)
  const [errorServidor, setErrorServidor] = useState('')

  const montoN = r2(num(monto))
  const saldoDespues = r2(factura.saldo - montoN)

  let error = ''
  if (montoN <= 0) error = 'Ingresa un monto válido'
  else if (fecha > ahoraBogotaDatetimeLocal()) error = 'La fecha y hora del abono no pueden ser futuras'
  else if (montoN > factura.saldo + 0.005) error = `El abono (${fmtCOP(montoN)}) es mayor al saldo pendiente (${fmtCOP(factura.saldo)})`
  else error = errorDePago(pago, montoN)

  const guardar = async (e) => {
    e.preventDefault()
    if (error || guardando) return
    setGuardando(true)
    setErrorServidor('')
    const partes = partesDePago(pago, montoN)
    const { data, error: err } = await supabase.rpc(cfg.fn, {
      [cfg.param]: [factura.id],
      p_monto: montoN,
      p_fecha: fecha,
      p_nota: null,
      p_partes: partes,
      p_concepto: concepto.trim() || null,
    })
    setGuardando(false)
    if (err) { setErrorServidor(err.message); return }
    const resumenPago = partes.map((p) => `${nombreCuentaPago(p.metodo === 'efectivo' ? 'efectivo' : p.cuenta)} ${fmtCOP(p.monto)}`).join(' + ')
    await auditar('ABONO', cfg.tabla, `${factura.tercero} — ${factura.folio} — ${fmtCOP(montoN)} (${resumenPago})`)
    onGuardado(data, montoN)
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form onSubmit={guardar} style={{ background: COLOR_FONDO, borderRadius: 14, padding: 24, width: 440, maxWidth: '90vw', maxHeight: '85vh', overflowY: 'auto' }}>
        <h2 style={{ color: COLOR_ROJO, marginTop: 0 }}>Registrar abono</h2>
        <p style={{ color: '#555', fontSize: 14, margin: '0 0 10px' }}>
          {factura.tercero} — Folio {factura.folio}
        </p>

        <div style={{ background: '#fff', border: '1px solid #DDD8CF', borderRadius: 9, padding: 12, marginBottom: 14, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ color: '#777' }}>Total de la factura</span>
            <span>{fmtCOP(factura.total)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ color: '#777' }}>{cfg.pagado}</span>
            <span style={{ color: '#1e7e34' }}>{fmtCOP(factura.pagado)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid #eee', paddingTop: 6, marginTop: 6 }}>
            <span>{cfg.debe}</span>
            <span style={{ color: COLOR_ROJO }}>{fmtCOP(factura.saldo)}</span>
          </div>
          {montoN > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 6 }}>
              <span>{saldoDespues < 0 ? 'Abono mayor al saldo por' : 'Quedaría debiendo'}</span>
              <span style={{ color: saldoDespues <= 0 ? '#1e7e34' : '#b8860b' }}>{fmtCOP(Math.abs(saldoDespues))}</span>
            </div>
          )}
          {factura.deudaTercero != null && Math.abs(factura.deudaTercero - factura.saldo) > 0.5 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#777', marginTop: 8 }}>
              <span>{cfg.deudaTotal}</span>
              <span>{fmtCOP(factura.deudaTercero)}</span>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={etiqueta}>Monto del abono</label>
          <input type="number" inputMode="decimal" min="0" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} style={campo} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={etiqueta}>Fecha y hora</label>
          <input type="datetime-local" required max={ahoraBogotaDatetimeLocal()} value={fecha} onChange={(e) => setFecha(e.target.value)} style={campo} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <PagoMultiple total={montoN} value={pago} onChange={setPago} inp={campo} lbl={etiqueta} verbo={cfg.verbo} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={etiqueta}>Concepto</label>
          <input type="text" value={concepto} onChange={(e) => setConcepto(e.target.value)} style={campo} />
        </div>

        {(error && monto !== '') || errorServidor ? (
          <div style={{ background: '#fdecea', color: COLOR_ROJO, padding: '8px 12px', borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
            {errorServidor || error}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" style={btnSecundario} onClick={onClose}>Cancelar</button>
          <button type="submit" style={{ ...btnRojo, opacity: error || guardando ? 0.5 : 1, cursor: error || guardando ? 'not-allowed' : 'pointer' }} disabled={!!error || guardando}>
            {guardando ? 'Guardando...' : 'Guardar abono'}
          </button>
        </div>
      </form>
    </div>
  )
}
