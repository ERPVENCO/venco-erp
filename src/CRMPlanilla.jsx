import { useState } from 'react'
import { Logo, M, F, fechaCorta } from './crmComun'

// =========================================================
// Planilla de pago de comisiones (tipo hoja de Excel con logo)
// La usan el vendedor (solo lectura) y Gerencia (con botón Liquidar).
//
// facturas: [{ id, fecha, folio, cliente, total, kg, comision, liquidada, cobro }]
//   cobro: 'Pagada' | 'Pendiente' | 'Vencida'
// =========================================================

export default function CRMPlanilla({
  vendedor, facturas, periodo, nPlanilla, meta, vendido,
  pactada, ger = false, formaPago = '', onLiquidar,
}) {
  const [fl, setFl] = useState({ f: '', c: '', l: '', k: '' })

  const clientes = [...new Set(facturas.map(x => x.cliente))].sort()
  const rows = facturas.filter(x =>
    (!fl.f || String(x.folio).toLowerCase().includes(fl.f.toLowerCase())) &&
    (!fl.c || x.cliente === fl.c) &&
    (!fl.l || (fl.l === 'L' ? x.liquidada : !x.liquidada)) &&
    (!fl.k || x.cobro === fl.k)
  )
  const causada = rows.reduce((a, x) => a + (x.comision || 0), 0)
  const liquidado = rows.filter(x => x.liquidada).reduce((a, x) => a + (x.comision || 0), 0)
  // Solo se liquida la comisión de las facturas que el cliente YA pagó
  const pendientes = rows.filter(x => !x.liquidada && x.cobro === 'Pagada')
  const pendiente = pendientes.reduce((a, x) => a + (x.comision || 0), 0)
  const enEspera = rows.filter(x => !x.liquidada && x.cobro !== 'Pagada').reduce((a, x) => a + (x.comision || 0), 0)
  const cumpl = meta > 0 ? vendido / meta * 100 : 0
  const kgTotal = rows.reduce((a, x) => a + (x.kg || 0), 0)
  const hayKg = rows.some(x => x.kg != null)

  return (
    <div>
      <div className="card noprint">
        <div className="cap" style={{ marginBottom: 6 }}>🔎 Filtros</div>
        <div className="fl">
          <div>
            <label>Nº de factura</label>
            <input value={fl.f} placeholder="FAC-00…" onChange={e => setFl({ ...fl, f: e.target.value })} />
          </div>
          <div>
            <label>Cliente</label>
            <select value={fl.c} onChange={e => setFl({ ...fl, c: e.target.value })}>
              <option value="">Todos</option>
              {clientes.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label>Liquidación</label>
            <select value={fl.l} onChange={e => setFl({ ...fl, l: e.target.value })}>
              <option value="">Todas</option>
              <option value="L">Comisión liquidada</option>
              <option value="P">Comisión sin liquidar</option>
            </select>
          </div>
          <div>
            <label>Estado de cobro</label>
            <select value={fl.k} onChange={e => setFl({ ...fl, k: e.target.value })}>
              <option value="">Todos</option>
              <option value="Pagada">Pagadas</option>
              <option value="Pendiente">Venta pendiente de cobro</option>
              <option value="Vencida">Cartera vencida</option>
            </select>
          </div>
        </div>
        <button className="lk" onClick={() => setFl({ f: '', c: '', l: '', k: '' })}>Limpiar filtros</button>
      </div>

      <div className="sheet">
        <div className="hd" style={{ marginTop: 0 }}>
          <Logo />
          <div><div className="cap">Ahumados M&amp;Y</div><h1>💳 Planilla de pago de comisiones</h1></div>
        </div>

        <div className="info">
          <div><span>Planilla Nº</span>{nPlanilla}</div>
          <div><span>Período</span>{periodo}</div>
          <div><span>Vendedor</span>{vendedor.nombre}</div>
          <div><span>Meta del período</span>{meta > 0 ? M(meta) : 'Sin meta'}</div>
          <div><span>Cumplimiento</span>{meta > 0 ? F(cumpl) : '—'}</div>
          <div><span>Comisión pactada</span>{pactada}</div>
          {ger && <div><span>Vinculación</span>{vendedor.tipo === 'freelance' ? 'Freelance' : 'Vinculado'}</div>}
          {ger && <div><span>Forma de pago</span>{formaPago}</div>}
        </div>

        <div className="tw">
          <table className="xl">
            <thead>
              <tr>
                <th>#</th><th>Fecha</th><th>Factura</th><th>Cliente</th>
                <th className="n">Valor venta</th><th className="n">Kg</th><th className="n">Comisión pactada</th>
                <th className="n">Comisión</th><th>Liquidación</th><th>Cobro de la venta</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={10} style={{ textAlign: 'center', padding: 16 }}>Sin resultados con estos filtros.</td></tr>
              )}
              {rows.map((x, i) => (
                <tr key={x.id}>
                  <td>{i + 1}</td>
                  <td>{fechaCorta(x.fecha)}</td>
                  <td>{x.folio}</td>
                  <td>{x.cliente}</td>
                  <td className="n">{M(x.total)}</td>
                  <td className="n">{x.kg != null ? Math.round(x.kg * 10) / 10 : '—'}</td>
                  <td className="n">{pactada}</td>
                  <td className="n">{M(x.comision)}</td>
                  <td>{x.liquidada ? 'Liquidada' : x.cobro === 'Pagada' ? 'Por liquidar' : 'En espera de cobro'}</td>
                  <td>{x.cobro === 'Pendiente' ? 'Pendiente de cobro' : x.cobro}</td>
                </tr>
              ))}
              <tr className="tot">
                <td colSpan={4}>TOTAL ({rows.length} factura{rows.length === 1 ? '' : 's'})</td>
                <td className="n">{M(rows.reduce((a, x) => a + (x.total || 0), 0))}</td>
                <td className="n">{hayKg ? Math.round(kgTotal * 10) / 10 : '—'}</td>
                <td></td>
                <td className="n">{M(causada)}</td>
                <td colSpan={2}></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="sum">
          <div><span>Comisión causada</span><b>{M(causada)}</b></div>
          <div><span>Ya liquidado</span><b>{M(liquidado)}</b></div>
          <div><span>En espera de cobro del cliente</span><b>{M(enEspera)}</b></div>
          <div><span>Ajustes y descuentos</span><b>$0</b></div>
          <div className="f"><span>Neto por pagar (ya cobrado)</span><b>{M(pendiente)}</b></div>
        </div>

        <div className="firma">
          <div>Elaboró · Gerencia</div>
          <div>Recibí conforme · {vendedor.nombre}</div>
        </div>
      </div>

      <div className="acts noprint">
        <button onClick={() => window.print()}>🖨️ Imprimir / PDF</button>
        {ger ? (
          pendiente > 0
            ? <button className="pri" onClick={() => onLiquidar && onLiquidar(pendientes, pendiente)}>
                💸 Liquidar {pendientes.length} cobrada{pendientes.length === 1 ? '' : 's'}
              </button>
            : <button disabled>{enEspera > 0 ? 'Nada cobrado por liquidar' : 'Nada por liquidar'}</button>
        ) : (
          <span className={'tag ' + (pendiente > 0 ? 'warn' : 'ok')} style={{ alignSelf: 'center', justifySelf: 'center' }}>
            {pendiente > 0 ? 'Pendiente de pago por Gerencia' : enEspera > 0 ? 'En espera de que el cliente pague' : 'Al día'}
          </span>
        )}
      </div>
    </div>
  )
}