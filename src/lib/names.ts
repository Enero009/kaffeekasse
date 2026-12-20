export type Named = { first_name: string; last_name: string }

/** Anzeige "Marcel Aigner" */
export const fullName = (e: Named) => `${e.first_name} ${e.last_name}`.trim()

/** Sortierung nach Vorname (Standard) oder Nachname, deutsche Collation */
export function compareNames(a: Named, b: Named, by: 'vorname' | 'nachname' = 'vorname') {
  const key = (e: Named) => (by === 'vorname' ? [e.first_name, e.last_name] : [e.last_name, e.first_name])
  const [a1, a2] = key(a), [b1, b2] = key(b)
  return a1.localeCompare(b1, 'de', { sensitivity: 'base' }) || a2.localeCompare(b2, 'de', { sensitivity: 'base' })
}
