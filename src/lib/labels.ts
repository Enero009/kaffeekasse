import type { BookingType, Occasion } from './types'

export const OCCASIONS: { value: Occasion; label: string; emoji: string }[] = [
  { value: 'geburtstag', label: 'Geburtstag', emoji: '🎂' },
  { value: 'einstand', label: 'Einstand', emoji: '🎉' },
  { value: 'abschied', label: 'Abschied', emoji: '👋' },
  { value: 'sonstiges', label: 'Sonstiges', emoji: '☕' },
]
export const occasion = (o: Occasion | null) => OCCASIONS.find((x) => x.value === o) ?? OCCASIONS[3]

export const BOOKING_LABELS: Record<BookingType, { label: string; emoji: string }> = {
  kaffee: { label: 'Kaffee', emoji: '☕' },
  tee: { label: 'Tee', emoji: '🍵' },
  einzahlung: { label: 'Einzahlung', emoji: '💶' },
  spende: { label: 'Spende', emoji: '🎁' },
  korrektur: { label: 'Korrektur', emoji: '✏️' },
  uebertrag: { label: 'Übertrag Papierliste', emoji: '📋' },
  runde: { label: 'Kaffee ausgegeben', emoji: '🎉' },
}

const dt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const d = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
export const formatDateTime = (iso: string) => dt.format(new Date(iso))
const tm = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
/** "14:35" */
export const formatTime = (iso: string) => tm.format(new Date(iso))
const short = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
/** "2026-12-21T…" → "21.12." */
export const formatShortDate = (iso: string) => short.format(new Date(iso))
/** "2026-12-20" → "So., 20.12.2026" (ohne Zeitzonen-Verschiebung) */
export const formatDay = (day: string) => {
  const [y, m, dd] = day.split('-').map(Number)
  return d.format(new Date(y, m - 1, dd))
}
