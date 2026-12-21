// Läuft jeden Donnerstag früh automatisch (Netlify „Scheduled Function“).
// Supabase pausiert kostenlose Projekte nach 7 Tagen ohne Nutzung – dieser kleine Abruf verhindert das.
import { keepAlive } from '../lib/server.mts'

export default async () => {
  try {
    await keepAlive()
    console.log('Wachhalten: ok')
  } catch (e) {
    console.error('Wachhalten fehlgeschlagen:', e)
  }
  return new Response('ok')
}

// Donnerstag 05:00 UTC = 6 Uhr (Winter) bzw. 7 Uhr (Sommer) deutscher Zeit
export const config = { schedule: '0 5 * * 4' }
