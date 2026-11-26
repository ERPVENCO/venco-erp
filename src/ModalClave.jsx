import { useState } from 'react'

// Pide la contraseña de autorización (la misma de ModalEliminar) antes de dejar editar algo.
// No registra nada: quien lo usa audita la edición cuando se guarda.
const CLAVE_AUTORIZACION = '1234'

export default function ModalClave({ titulo = 'Autorización', descripcion, onConfirm, onCancel }) {
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')

  const confirmar = () => {
    if (clave !== CLAVE_AUTORIZACION) {
      setError('Contraseña incorrecta')
      return
    }
    onConfirm()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1003 }}>
      <div style={{ background: '#fff', borderRadius: 12, padding: 28, width: 400, maxWidth: '95vw', boxShadow: '0 8px 28px rgba(0,0,0,0.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ width: 42, height: 42, background: '#E8F0FB', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>✎</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#18120E' }}>{titulo}</div>
            <div style={{ fontSize: 12, color: '#9A8E85', marginTop: 2 }}>Se registrará en el historial de auditoría</div>
          </div>
        </div>

        {descripcion && (
          <div style={{ background: '#F4F1ED', borderRadius: 8, padding: 12, marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#18120E' }}>{descripcion}</div>
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 11, color: '#9A8E85', display: 'block', marginBottom: 5 }}>🔐 CONTRASEÑA DE AUTORIZACIÓN</label>
          <input
            type="password"
            autoFocus
            value={clave}
            onChange={(e) => { setClave(e.target.value); setError('') }}
            placeholder="Ingresa la contraseña"
            onKeyDown={(e) => e.key === 'Enter' && confirmar()}
            style={{ width: '100%', padding: '9px 12px', border: `1px solid ${error ? '#B22222' : '#DDD8CF'}`, borderRadius: 7, fontSize: 13, background: '#F4F1ED', outline: 'none', boxSizing: 'border-box' }}
          />
          {error && <div style={{ fontSize: 12, color: '#B22222', marginTop: 5 }}>⚠️ {error}</div>}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} style={{ padding: '8px 18px', border: '1px solid #DDD8CF', borderRadius: 7, background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 500 }}>Cancelar</button>
          <button onClick={confirmar} disabled={!clave} style={{ padding: '8px 18px', background: !clave ? '#ccc' : '#1A5FA8', color: '#fff', border: 'none', borderRadius: 7, cursor: !clave ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600 }}>Continuar</button>
        </div>
      </div>
    </div>
  )
}
