import { fullName } from '@/lib/names'
import { occasion } from '@/lib/labels'
import type { RoundOverview } from '@/lib/types'

export function RoundBanner({ round }: { round: RoundOverview }) {
  const o = occasion(round.occasion)
  return (
    <div className="rounded-xl border border-gold/50 bg-gold/15 px-4 py-3">
      <div className="font-semibold">
        ☕ Heute gibt {fullName({ first_name: round.sponsor_first_name, last_name: round.sponsor_last_name })} Kaffee aus –{' '}
        {o.emoji} {o.label}
      </div>
      <div className="text-sm text-muted-foreground">
        Kaffee und Tee sind heute frei – bitte keine Striche machen{round.note ? ` · ${round.note}` : ''}
      </div>
    </div>
  )
}
