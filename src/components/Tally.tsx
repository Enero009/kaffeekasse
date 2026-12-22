/**
 * Zählstriche wie auf der Papierliste: 4 senkrechte + 1 querer Strich je 5er-Bündel,
 * leicht unregelmäßig wie von Hand gezogen. Daneben klein die Zahl.
 */
export function Tally({ paid, free = 0, label }: { paid: number; free?: number; label: string }) {
  const total = paid + free
  const strokes: ('paid' | 'free')[] = [...Array(paid).fill('paid'), ...Array(free).fill('free')]
  const bundles: (typeof strokes)[] = []
  for (let i = 0; i < strokes.length; i += 5) bundles.push(strokes.slice(i, i + 5))

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1" aria-label={`${label}: ${total}${free ? `, davon ${free} gratis` : ''}`}>
      {total === 0 ? (
        <span className="text-muted-foreground/60">–</span>
      ) : (
        <>
          {bundles.map((b, i) => <Bundle key={i} strokes={b} seed={i} />)}
          <span className="tabular text-xs text-muted-foreground">{total}</span>
        </>
      )}
    </span>
  )
}

const color = (s: 'paid' | 'free') => (s === 'free' ? 'var(--gold)' : 'var(--foreground)')
// kleine, gleichbleibende Abweichungen, damit es nach Stift aussieht
const wobble = (n: number) => (((n * 9301 + 49297) % 233280) / 233280 - 0.5) * 1.6

function Bundle({ strokes, seed }: { strokes: ('paid' | 'free')[]; seed: number }) {
  const verticals = strokes.slice(0, 4)
  const cross = strokes[4]
  const width = cross ? 24 : verticals.length * 5 + 2
  return (
    <svg width={width} height="18" viewBox={`0 0 ${width} 18`} aria-hidden className="shrink-0 overflow-visible">
      {verticals.map((s, i) => {
        const k = seed * 5 + i
        const x = 3.5 + i * 5
        return (
          <path
            key={i}
            d={`M${x + wobble(k)} ${2 + wobble(k + 7) * 0.6} Q${x + wobble(k + 3) * 0.7} 9 ${x - wobble(k + 1)} ${16 + wobble(k + 11) * 0.6}`}
            stroke={color(s)}
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
            opacity="0.85"
          />
        )
      })}
      {cross && (
        <path d={`M0.5 ${13.5 + wobble(seed)} Q12 ${9 + wobble(seed + 2)} 23.5 ${4.5 + wobble(seed + 4)}`} stroke={color(cross)} strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.85" />
      )}
    </svg>
  )
}
