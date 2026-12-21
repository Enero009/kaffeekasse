import type { Job } from './types'

const DAY = 24 * 60 * 60 * 1000
const daysSince = (iso: string, now: number) => Math.floor((now - new Date(iso).getTime()) / DAY)

export type JobWarning = { job: Job['name']; text: string }

/**
 * Hinweise für Admins, wenn ein automatischer Ablauf nicht (mehr) funktioniert.
 * Angebote: erst prüfen, sobald der Abruf einmal gelaufen ist.
 */
export function jobWarnings(jobs: Job[] | null, now = Date.now()): JobWarning[] {
  if (!jobs) return []
  const out: JobWarning[] = []
  for (const j of jobs) {
    const label = j.name === 'angebote' ? 'Angebote-Abruf' : 'Wachhalten der Datenbank'
    if (j.name === 'angebote' && !j.last_run_at) continue
    if (j.name === 'wachhalten' && !j.last_run_at) {
      out.push({ job: j.name, text: `${label} ist noch nicht eingerichtet.` })
      continue
    }
    if (j.last_error) {
      out.push({ job: j.name, text: `${label} fehlgeschlagen: ${j.last_error}` })
      continue
    }
    if (!j.last_ok_at || daysSince(j.last_ok_at, now) > 8) {
      out.push({ job: j.name, text: `${label} lief seit über einer Woche nicht mehr.` })
      continue
    }
    if (j.name === 'angebote' && j.last_count === 0) {
      out.push({ job: j.name, text: 'Der letzte Angebote-Abruf hat nichts gefunden – vielleicht hat sich die Quelle geändert.' })
    }
  }
  return out
}
