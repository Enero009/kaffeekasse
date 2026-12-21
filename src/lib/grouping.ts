import type { Booking } from '@/lib/types'

/** Schlüssel, unter dem gleiche Striche zusammengefasst werden (null = nie zusammenfassen). */
function groupKey(b: Booking) {
  if (b.type !== 'kaffee' && b.type !== 'tee') return null
  const day = new Date(b.created_at).toDateString()
  return [b.employee_id, b.type, b.amount_cents, b.round_id ?? '', b.reversed_at ? 'storno' : 'ok', day].join('|')
}

export type Grouped<T> = { kind: 'one'; item: T } | { kind: 'many'; key: string; bookings: Booking[] }

/**
 * Fasst direkt aufeinanderfolgende gleiche Striche zusammen (gleiche Person, gleiches Getränk, gleicher Tag,
 * beide gültig oder beide storniert), damit z. B. 20 stornierte Kaffees nur eine Zeile sind.
 */
export function groupBookings<T>(items: T[], asBooking: (t: T) => Booking | null): Grouped<T>[] {
  const out: Grouped<T>[] = []
  let run: Booking[] = []
  let runItems: T[] = []
  let runKey: string | null = null
  const flush = () => {
    if (run.length > 1) out.push({ kind: 'many', key: run[0].id, bookings: run })
    else for (const t of runItems) out.push({ kind: 'one', item: t })
    run = []
    runItems = []
    runKey = null
  }
  for (const t of items) {
    const b = asBooking(t)
    const k = b ? groupKey(b) : null
    if (k === null || k !== runKey) flush()
    if (k === null || !b) {
      out.push({ kind: 'one', item: t })
      continue
    }
    runKey = k
    run.push(b)
    runItems.push(t)
  }
  flush()
  return out
}

