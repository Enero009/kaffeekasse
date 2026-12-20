import type { Category, Product } from './types'

export const CATEGORIES: { value: Category; label: string; emoji: string }[] = [
  { value: 'bohnen', label: 'Kaffeebohnen', emoji: '☕' },
  { value: 'milch', label: 'Milch', emoji: '🥛' },
  { value: 'zucker', label: 'Zucker', emoji: '🍬' },
  { value: 'sonstiges', label: 'Sonstiges', emoji: '📦' },
]
export const category = (c: Category) => CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[3]

export type StockStatus = 'ok' | 'nachkaufen' | 'leer'

/** Unter Mindestbestand → nachkaufen (orange), leer → rot. */
export function stockStatus(p: Pick<Product, 'stock' | 'min_stock'>): StockStatus {
  if (p.stock >= p.min_stock) return 'ok'
  return p.stock <= 0 ? 'leer' : 'nachkaufen'
}

export const packs = (n: number) => `${n} ${n === 1 ? 'Packung' : 'Packungen'}`

/** Datenbank-Fehler bei Lagerbewegungen verständlich machen. */
export function stockErrorText(message: string) {
  if (message.includes('products_stock_not_negative')) return 'Der Bestand kann nicht unter 0 fallen.'
  if (message.includes('Bereits storniert')) return 'Diese Buchung ist schon storniert.'
  if (message.includes('products_barcode_key')) return 'Ein Produkt mit diesem Barcode gibt es schon.'
  return message
}
