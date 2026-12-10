import { useState } from 'react'
import { supabase } from './supabase'

// Crea el usuario de acceso (o cambia su contraseña) desde el ERP, sin entrar al panel de Supabase.
// Usa la función "crear-usuario" (ver crear-usuario.ts). Sirve para Vendedores, Empleados o donde haga falta:
//   <CrearAccesoUsuario email={correo} />
const generar = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const b = new Uint32Array(10)
  crypto.getRandomValues(b)
  return Array.from(b, n => abc[n % abc.length]).join('')
}

export default function CrearAccesoUsuario({ email }) {
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState(null)    // { ok, texto, datos }

  const correo = String(email || '').trim().toLowerCase()

  const crear = async () => {
    if (clave.length < 8) return setMsg({ ok: false, texto: 'La contraseña debe tener al menos 8 caracteres.' })
    setOcupado(true); setMsg(null)
    const { data, error } = await supabase.functions.invoke('crear-usuario', { body: { email: correo, password: clave } })
    setOcupado(false)
    if (error || data?.error) {
      let texto = data?.error || error?.message || 'No se pudo crear el acceso.'
      try {
        if (error?.context?.status === 404) texto = 'La función crear-usuario no está desplegada en este proyecto de Supabase.'
        else if (error?.context) { const j = await error.context.json(); if (j?.error) texto = j.error }
      } catch (e) { /* se queda con el mensaje general */ }
      return setMsg({ ok: false, texto })
    }
    setMsg({ ok: true, texto: data.creado ? 'Acceso creado.' : 'Ese correo ya tenía usuario: se cambió su contraseña.', datos: `Correo: ${correo}\nContraseña: ${clave}` })
  }

  const copiar = async () => {
    try { await navigator.clipboard.writeText(msg.datos); setMsg(m => ({ ...m, texto: m.texto + ' Datos copiados.' })) } catch (e) { /* sin permiso para copiar */ }
  }

  const inp = { flex: 1, minWidth: 0, padding: '8px 11px', border: '1px solid #DDD8CF', borderRadius: 7, fontSize: 13, boxSizing: 'border-box', background: '#fff' }
  const btn = { padding: '8px 12px', border: '1px solid #DDD8CF', borderRadius: 7, background: '#fff', cursor: 'pointer', fontSize: 12 }

  return (
    <div style={{ background: '#E8F0FB', borderRadius: 8, padding: 14, marginBottom: 16 }}>
      <div style={{ fontSize: 11, color: '#1A5FA8', fontWeight: 600, marginBottom: 8 }}>🔑 CREAR EL ACCESO DE {correo || 'ESTE USUARIO'}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="text" value={clave} onChange={e => { setClave(e.target.value); setMsg(null) }} placeholder="Contraseña (mínimo 8 caracteres)" style={inp} autoComplete="new-password" />
        <button type="button" onClick={() => { setClave(generar()); setMsg(null) }} style={btn}>🎲 Generar</button>
        <button type="button" onClick={crear} disabled={ocupado || !correo} style={{ ...btn, background: '#1A5FA8', color: '#fff', border: 'none', fontWeight: 600 }}>
          {ocupado ? 'Creando…' : 'Crear acceso / cambiar contraseña'}
        </button>
      </div>
      <div style={{ fontSize: 11, color: '#5A4F47', marginTop: 8 }}>
        Crea el usuario aquí mismo, sin entrar a Supabase. Después pulsa <b>Guardar</b> para que el correo quede en el vendedor. Entrégale el correo y la contraseña.
      </div>
      {msg && (
        <div style={{ marginTop: 8, fontSize: 12, color: msg.ok ? '#1A9156' : '#B22222', fontWeight: 600 }}>
          {msg.ok ? '✅ ' : '⚠️ '}{msg.texto}
          {msg.ok && <button type="button" onClick={copiar} style={{ ...btn, marginLeft: 8, padding: '3px 9px' }}>📋 Copiar correo y contraseña</button>}
        </div>
      )}
    </div>
  )
}
