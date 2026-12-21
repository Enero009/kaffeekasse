import type { Offer, OfferCategory, Product } from './types'

export const OFFER_CATEGORIES: { value: OfferCategory; label: string; emoji: string }[] = [
  { value: 'bohnen', label: 'Kaffeebohnen', emoji: '☕' },
  { value: 'milch', label: 'Milch', emoji: '🥛' },
  { value: 'zucker', label: 'Zucker', emoji: '🍬' },
  { value: 'tee', label: 'Tee', emoji: '🍵' },
  { value: 'sonstiges', label: 'Sonstiges', emoji: '📦' },
]

/** Händler als farbiges Text-Abzeichen (keine Logos). */
const RETAILER_STYLES: [RegExp, string][] = [
  [/rewe/i, 'bg-red-600 text-white'],
  [/edeka/i, 'bg-yellow-300 text-blue-900'],
  [/kaufland/i, 'bg-red-700 text-white'],
  [/lidl/i, 'bg-blue-700 text-yellow-300'],
  [/netto/i, 'bg-yellow-400 text-red-700'],
  [/aldi/i, 'bg-sky-700 text-white'],
  [/penny/i, 'bg-red-500 text-white'],
  [/norma/i, 'bg-blue-900 text-white'],
]
export const retailerStyle = (name: string) => RETAILER_STYLES.find(([re]) => re.test(name))?.[1] ?? 'bg-secondary text-secondary-foreground'

/** Links zu den Prospekten – falls keine Angebote da sind oder man selbst schauen will. */
export const PROSPECT_LINKS: { name: string; url: string }[] = [
  { name: 'REWE', url: 'https://www.rewe.de/angebote/' },
  { name: 'EDEKA', url: 'https://www.edeka.de/' },
  { name: 'Kaufland', url: 'https://www.kaufland.de/angebote/' },
  { name: 'Lidl', url: 'https://www.lidl.de/' },
  { name: 'Netto', url: 'https://www.netto-online.de/angebote' },
  { name: 'Marktguru (alle Märkte)', url: 'https://www.marktguru.de/' },
  { name: 'kaufDA (alle Prospekte)', url: 'https://www.kaufda.de/' },
]

const wd = new Intl.DateTimeFormat('de-DE', { weekday: 'short' })
const dm = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
/** "2026-12-24" → "Do. 24.12." */
export const shortDay = (iso: string) => {
  const d = toDate(iso)
  return `${wd.format(d)} ${dm.format(d)}`
}

/**
 * Gültigkeit kurz: „nur Sa. 27.12.“, „ab Do. 24.12. – Sa. 27.12.“, „Mo. 22.12. – Sa. 27.12.“
 * upcoming = gilt erst ab einem späteren Tag.
 */
export function validity(o: Pick<Offer, 'valid_from' | 'valid_to'>, today: string): { text: string; upcoming: boolean } {
  const { valid_from: from, valid_to: to } = o
  const upcoming = Boolean(from && from > today)
  if (!from && !to) return { text: '', upcoming }
  if (from && to && from === to) return { text: `nur ${shortDay(from)}`, upcoming }
  if (!from) return { text: `bis ${shortDay(to!)}`, upcoming }
  if (!to) return { text: `ab ${shortDay(from)}`, upcoming }
  return { text: `${upcoming ? 'ab ' : ''}${shortDay(from)} – ${shortDay(to)}`, upcoming }
}

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4)

/** Passt ein Angebot zu einem beobachteten Produkt aus dem Vorrat? (gleiche Kategorie + Marke bzw. Name) */
export function matchesWatched(offer: Offer, product: Product): boolean {
  if (offer.category !== product.category) return false
  const hay = `${offer.brand ?? ''} ${offer.title}`.toLowerCase()
  if (product.brand && hay.includes(product.brand.toLowerCase())) return true
  const nameWords = words(product.name)
  return nameWords.length > 0 && nameWords.every((w) => hay.includes(w))
}
