import { parseEuroToCents } from './money'

export type ImportRow = { first_name: string; last_name: string; balance_cents: number | null; error?: string }

/**
 * Namensliste einlesen. Pro Zeile:
 *   Vorname;Nachname;Stand     (Semikolon oder Tab – so speichert Excel deutsch)
 *   Vorname Nachname           (ohne Stand)
 * Stand optional, z. B. -3,50 (Schulden) oder 2,00 (Guthaben). Kopfzeile wird erkannt.
 */
export function parseNameList(text: string): ImportRow[] {
  const rows: ImportRow[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (/vorname/i.test(line)) continue
    let parts: string[]
    if (/[;\t]/.test(line)) parts = line.split(/[;\t]/).map((p) => p.trim().replace(/^"|"$/g, ''))
    else {
      const [first, ...rest] = line.split(/\s+/)
      parts = [first, rest.join(' ')]
    }
    const [first_name = '', last_name = '', stand = ''] = parts
    const row: ImportRow = { first_name, last_name, balance_cents: null }
    if (!first_name) row.error = 'Vorname fehlt'
    if (stand) {
      const c = parseEuroToCents(stand.replace('−', '-'))
      if (c === null) row.error = `Stand „${stand}“ ist kein Betrag`
      else row.balance_cents = c
    }
    rows.push(row)
  }
  return rows
}
