// src/fechas.js

// Lee como UTC las fechas con hora que llegan sin zona
export const aDate = (v) => {
  if (v instanceof Date) return v
  let s = String(v).replace(' ', 'T')
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T12:00:00-05:00`)
  if (!/(Z|[+-]\d{2}(:?\d{2})?)$/i.test(s)) s += 'Z'
  return new Date(s)
}

// Marca con "Z" (UTC) las fechas con hora que devuelve Supabase sin zona
export const fetchConZona = async (url, options) => {
  const res = await fetch(url, options)
  const tipo = res.headers.get('content-type') || ''
  if (!String(url.url || url).includes('/rest/v1/') || !tipo.includes('json') || res.status === 204) return res
  const texto = await res.clone().text()
  if (!texto) return res
  const corregido = texto.replace(/"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?)"/g, '"$1Z"')
  return new Response(corregido, { status: res.status, statusText: res.statusText, headers: res.headers })
}
