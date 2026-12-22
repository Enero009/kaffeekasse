import { Cake, Coffee, Hand, PartyPopper } from 'lucide-react'
import { fullName } from '@/lib/names'
import { occasion } from '@/lib/labels'
import type { RoundOverview } from '@/lib/types'

const ICONS = { geburtstag: Cake, einstand: PartyPopper, abschied: Hand, sonstiges: Coffee } as const

export function RoundBanner({ round }: { round: RoundOverview }) {
  const o = occasion(round.occasion)
  const Icon = ICONS[o.value] ?? Coffee
  return (
    <div className="flex items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold/20 text-gold">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <div className="font-medium leading-snug">
          {fullName({ first_name: round.sponsor_first_name, last_name: round.sponsor_last_name })} gibt heute Kaffee aus
        </div>
        <div className="text-sm text-muted-foreground">
          {o.label} · heute keine Striche{round.note ? ` · ${round.note}` : ''}
        </div>
      </div>
    </div>
  )
}
