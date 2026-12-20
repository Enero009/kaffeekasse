/**
 * Zählstriche wie auf der Papierliste: 4 senkrechte + 1 querer Strich je 5er-Bündel.
 * Bezahlte Striche in Textfarbe, gratis (Runde) in Gold. Daneben klein und blass die Zahl.
 */
export function Tally({ paid, free = 0, label }: { paid: number; free?: number; label: string }) {
  const total = paid + free
  const strokes: ('paid' | 'free')[] = [...Array(paid).fill('paid'), ...Array(free).fill('free')]
  const bundles: (typeof strokes)[] = []
  for (let i = 0; i < strokes.length; i += 5) bundles.push(strokes.slice(i, i + 5))

  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1"
      aria-label={`${label}: ${total}${free ? `, davon ${free} gratis` : ''}`}
    >
      {total === 0 ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        bundles.map((b, i) => <Bundle key={i} strokes={b} />)
      )}
      <span className="tabular text-xs text-muted-foreground/70">({total})</span>
    </span>
  )
}

const color = (s: 'paid' | 'free') => (s === 'free' ? 'var(--gold)' : 'currentColor')

function Bundle({ strokes }: { strokes: ('paid' | 'free')[] }) {
  const verticals = strokes.slice(0, 4)
  const cross = strokes[4]
  const width = cross ? 22 : verticals.length * 5 + 1
  return (
    <svg width={width} height="18" viewBox={`0 0 ${width} 18`} aria-hidden className="shrink-0">
      {verticals.map((s, i) => (
        <line key={i} x1={3 + i * 5} y1="2" x2={3 + i * 5} y2="16" stroke={color(s)} strokeWidth="2" strokeLinecap="round" />
      ))}
      {cross && <line x1="0.5" y1="14" x2="21.5" y2="4" stroke={color(cross)} strokeWidth="2" strokeLinecap="round" />}
    </svg>
  )
}
