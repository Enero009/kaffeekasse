import type { Category } from './types'

export type OffProduct = {
  name: string
  brand: string | null
  package_size: string | null
  image_url: string | null
  category: Category
}

/** Kategorie aus den Open-Food-Facts-Tags raten; der Admin kann sie danach ändern. */
function guessCategory(tags: string[]): Category {
  const t = tags.join(' ')
  if (/coffee|kaffee|espresso/.test(t)) return 'bohnen'
  if (/sugar|zucker/.test(t) && !/chocolate|candies|confectioner/.test(t)) return 'zucker'
  if (/(^|[ :-])milks?($| )|en:milk|h-milch|uht-milk/.test(t) && !/chocolate|milk-chocolate|desserts/.test(t)) return 'milch'
  return 'sonstiges'
}

/**
 * Produkt zu einer EAN bei Open Food Facts suchen (kostenlos, kein Schlüssel).
 * Gibt null zurück, wenn nichts gefunden wurde oder die Abfrage scheitert.
 */
export async function lookupBarcode(ean: string): Promise<OffProduct | null> {
  const fields = 'product_name,product_name_de,brands,quantity,image_front_small_url,categories_tags'
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}?fields=${fields}&app_name=Kaffeekasse`,
      { signal: AbortSignal.timeout(8000) },
    )
    if (!res.ok) return null
    const json = await res.json()
    if (json.status !== 1 || !json.product) return null
    const p = json.product
    const name: string = (p.product_name_de || p.product_name || '').trim()
    if (!name) return null
    return {
      name,
      brand: (p.brands || '').split(',')[0]?.trim() || null,
      package_size: p.quantity?.trim() || null,
      image_url: p.image_front_small_url || null,
      category: guessCategory(p.categories_tags ?? []),
    }
  } catch {
    return null
  }
}
