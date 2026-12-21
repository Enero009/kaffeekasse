// Knopf „Verbindung prüfen“ in den Einstellungen (nur Admins):
// testet, ob der Server die Datenbank erreicht, und stupst sie dabei gleich an.
import { json, keepAlive, requireAdmin, SetupError } from '../lib/server.mts'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'Nur POST' }, 405)
  try {
    await requireAdmin(req)
    await keepAlive()
    return json({ ok: true })
  } catch (e) {
    if (e instanceof Response) return json({ ok: false, error: await e.text() }, e.status)
    const msg = e instanceof Error ? e.message : String(e)
    return json({ ok: false, error: msg, setup: e instanceof SetupError }, 500)
  }
}
