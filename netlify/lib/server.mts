// Gemeinsame Hilfen für die Netlify-Funktionen (laufen auf dem Server, nie im Browser).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const env = (name: string) => process.env[name]?.trim() || undefined

const supabaseUrl = () => env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
const anonKey = () => env('SUPABASE_ANON_KEY') ?? env('VITE_SUPABASE_ANON_KEY')
// Geheimer Schlüssel aus Supabase (Project Settings → API Keys). Nur hier auf dem Server!
const secretKey = () => env('SUPABASE_SECRET_KEY') ?? env('SUPABASE_SERVICE_ROLE_KEY')

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

export class SetupError extends Error {}

/** Server-Zugang mit vollen Rechten. */
export function serverClient(): SupabaseClient {
  const url = supabaseUrl()
  const key = secretKey()
  if (!url) throw new SetupError('In Netlify fehlt VITE_SUPABASE_URL.')
  if (!key) throw new SetupError('In Netlify fehlt der geheime Schlüssel SUPABASE_SECRET_KEY.')
  return createClient(url, key, noSession)
}

/** Prüft, ob der Aufruf von einem eingeloggten Admin der App kommt. */
export async function requireAdmin(req: Request): Promise<void> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const url = supabaseUrl()
  const key = anonKey()
  if (!token || !url || !key) throw new Response('Nicht angemeldet', { status: 401 })
  const asUser = createClient(url, key, { ...noSession, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await asUser.rpc('is_admin')
  if (error || data !== true) throw new Response('Nur für Admins', { status: 403 })
}

/** Ergebnis eines automatischen Abrufs in der Datenbank festhalten (für Hinweise in der App). */
export async function reportJob(db: SupabaseClient, name: 'angebote' | 'wachhalten', ok: boolean, error?: string, count?: number) {
  const res = await db.rpc('report_job', { p_name: name, p_ok: ok, p_error: error ?? null, p_count: count ?? null })
  if (res.error) throw new Error('Status konnte nicht gespeichert werden: ' + res.error.message)
}

/** Datenbank anstupsen, damit Supabase das kostenlose Projekt nicht pausiert. */
export async function keepAlive(): Promise<void> {
  const db = serverClient()
  await reportJob(db, 'wachhalten', true)
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
