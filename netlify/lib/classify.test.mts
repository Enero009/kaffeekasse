// Test der Erkennungsregeln: node netlify/lib/classify.test.mts
import { classify } from './classify.mts'
const cases: [string, string | null][] = [
  ['Lavazza Crema e Aroma ganze Bohne 1 kg', 'bohnen'],
  ['Dallmayr Crema d\'Oro Kaffeebohnen 1000 g', 'bohnen'],
  ['Tchibo Barista Caffè Crema 1 kg', 'bohnen'],
  ['Jacobs Krönung gemahlen 500 g', null],
  ['Melitta Auslese Filterkaffee 500 g', null],
  ['Senseo Kaffeepads Classic 32 Stück', null],
  ['Nescafé Gold löslicher Kaffee 200 g', null],
  ['L\'OR Espresso Kapseln 20 Stück', null],
  ['Jacobs Kaffee versch. Sorten, gemahlen oder ganze Bohne, 500 g / 1 kg', 'kaffee_unklar'],
  ['Eduscho Kaffee versch. Sorten 500 g', 'kaffee_unklar'],
  ['Segafredo Intermezzo Espresso Bohnen 1 kg', 'bohnen'],
  ['Milbona H-Milch 1,5 % Fett 1 l', 'milch'],
  ['Milka Alpenmilch Schokolade 100 g', null],
  ['Müller Milchreis 200 g', null],
  ['Südzucker Feinzucker 1 kg', 'zucker'],
  ['Coca-Cola Zero Zucker 1,5 l', null],
  ['Teekanne Früchtetee 20 Beutel', 'tee'],
  ['Lipton Eistee Pfirsich 1,5 l', null],
  ['Kaffeesahne 10 % 10 x 10 g', null],
]
let bad = 0
for (const [text, want] of cases) {
  const got = classify(text)
  const ok = got === want
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text} → ${got}${ok ? '' : ` (erwartet ${want})`}`)
}
console.log(bad ? `${bad} FEHLER` : 'ALLES OK')
process.exit(bad ? 1 : 0)
