/** Beginn des aktuellen Strich-Zeitraums in Ortszeit: Montag 0 Uhr bzw. Monatserster 0 Uhr. */
export function periodStart(period: 'woche' | 'monat', now = new Date()): Date {
  if (period === 'monat') return new Date(now.getFullYear(), now.getMonth(), 1)
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysSinceMonday = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - daysSinceMonday)
  return d
}

export const periodLabel = (period: 'woche' | 'monat') => (period === 'woche' ? 'Woche' : 'Monat')

/** Heutiges Datum als "YYYY-MM-DD" in Ortszeit */
export function todayISO(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}
