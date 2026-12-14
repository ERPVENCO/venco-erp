import { supabase } from './supabase'

// Llama a la Edge Function "crear-usuario" y devuelve { ok, data } o { ok: false, error }.
// supabase.functions.invoke solo dice "non-2xx status code" cuando falla; aquí se lee el
// mensaje real que devuelve la función.
export async function llamarFuncionAccesos(body) {
  const { data, error } = await supabase.functions.invoke('crear-usuario', { body })
  if (data?.error) return { ok: false, error: data.error }
  if (error) {
    let msg = error.message
    try {
      const j = await error.context.json()
      if (j?.error) msg = j.error
    } catch (_) { /* se queda con el mensaje genérico */ }
    return { ok: false, error: msg }
  }
  return { ok: true, data }
}