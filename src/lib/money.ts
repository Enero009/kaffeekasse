const eur = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Cent → "+2,50 €" / "−1,80 €" / "0,00 €" (echtes Minuszeichen U+2212) */
export function formatCents(cents: number, { sign = true }: { sign?: boolean } = {}): string {
  const abs = eur.format(Math.abs(cents) / 100) + ' €'
  if (cents < 0) return '\u2212' + abs
  if (cents > 0 && sign) return '+' + abs
  return abs
}

/** "2,50" / "2.50" / "2" → 250 Cent; ungültig → null */
export function parseEuroToCents(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null
  const [whole, frac = ''] = s.replace('-', '').split('.')
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return s.startsWith('-') ? -cents : cents
}
