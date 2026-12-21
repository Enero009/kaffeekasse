// Ordnet ein Angebot einer Vorrats-Kategorie zu – vor allem: Sind es ganze Kaffeebohnen?
// Grundlage sind Produktname, Marke und Beschreibung aus dem Prospekt.

export type OfferKind = 'bohnen' | 'kaffee_unklar' | 'milch' | 'zucker' | 'tee' | null

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')
const has = (text: string, words: RegExp) => words.test(text)

// Eindeutig KEINE ganzen Bohnen
const NOT_BEANS = /\b(gemahlen\w*|pads?|kapseln?|caps|capsules|löslich\w*|instant|sticks?|filterkaffee|pulver|cappuccino|latte|eiskaffee|cold brew|kaffeesahne|kaffeeweißer|kaffeemaschine|vollautomat|tassen?|becher|likör|schokolade|bonbons?|kekse?|getränk|drink|dose|senseo|dolce gusto|nespresso|tassimo|k-fee|cafissimo)\b/i
// Eindeutig ganze Bohnen
const BEANS = /\b(ganze bohnen?|ganze bohne|bohnenkaffee ganz|whole beans?|in bohnen|kaffeebohnen|espressobohnen|bohnen)\b/i
// Typische Bohnen-Sorten, wenn eine 1-kg-Packung dabei ist
const BEAN_STYLE = /\b(crema|espresso|caffè|caffe|barista|arabica|lungo)\b/i

/** Packungsgröße in Gramm aus dem Text, z. B. "1 kg", "1000 g", "500-g-Packung" */
export function gramsIn(text: string): number | null {
  const m = norm(text).match(/(\d+(?:[.,]\d+)?)\s*-?\s*(kg|g)\b/)
  if (!m) return null
  const n = Number(m[1].replace(',', '.'))
  return m[2] === 'kg' ? n * 1000 : n
}

export function classifyCoffee(text: string): 'bohnen' | 'kaffee_unklar' | null {
  const t = norm(text)
  if (!/kaffee|espresso|crema|caff|coffee|bohne/.test(t)) return null
  if (has(t, NOT_BEANS)) {
    // "gemahlen oder ganze Bohne" → unklar statt weg
    return has(t, BEANS) ? 'kaffee_unklar' : null
  }
  if (has(t, BEANS)) return 'bohnen'
  const g = gramsIn(t)
  if (g !== null && g >= 1000 && has(t, BEAN_STYLE)) return 'bohnen'
  return 'kaffee_unklar'
}

const NOT_MILK = /\b(schokolade|milchreis|milchschnitte|brötchen|shake|joghurt|quark|eis|kaffee|reis|pudding|creme|brot|seife|dusch|milka|kinder)\b/i
const NOT_SUGAR = /\b(zuckerfrei|ohne zucker|zuckerwatte|schoko|bonbons?|kaugummi|gummi|zero)\b/i

export function classify(text: string): OfferKind {
  const t = norm(text)
  const coffee = classifyCoffee(t)
  if (coffee) return coffee
  if (/\b(h-milch|haltbare milch|vollmilch|fettarme milch|frischmilch|milch)\b/.test(t) && !has(t, NOT_MILK)) return 'milch'
  if (/\b(zucker|würfelzucker|feinzucker|rohrzucker|kristallzucker)\b/.test(t) && !has(t, NOT_SUGAR)) return 'zucker'
  if (/\b(tee|teebeutel|früchtetee|kräutertee|schwarztee|grüntee|grüner tee)\b/.test(t) && !/eistee|tee-?maschine/.test(t)) return 'tee'
  return null
}
