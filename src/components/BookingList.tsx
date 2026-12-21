import { Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { BOOKING_LABELS, formatDateTime, occasion } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { Booking } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Eine Buchungszeile (für Listen mit `<ul className="divide-y …">`). */
export function BookingRow({ b, showName = false, onChange }: { b: Booking; showName?: boolean; onChange: () => void }) {
  const { isAdmin } = useAuth()

  async function reverse() {
    const label = BOOKING_LABELS[b.type].label
    if (!window.confirm(`${label} über ${formatCents(b.amount_cents)} wirklich stornieren?`)) return
    const { error } = await supabase.from('bookings').update({ reversed_at: new Date().toISOString() }).eq('id', b.id)
    if (error) return toast.error('Storno fehlgeschlagen: ' + error.message)
    toast.success('Buchung storniert')
    onChange()
  }

  const l = BOOKING_LABELS[b.type]
  const reversed = b.reversed_at !== null
  const title =
    b.type === 'spende' || b.type === 'runde'
      ? `${l.label} · ${occasion(b.occasion).emoji} ${occasion(b.occasion).label}`
      : b.quantity > 1
        ? `${b.quantity}× ${l.label}`
        : l.label
  return (
    <li className={cn('flex items-center gap-3 px-3 py-2.5', reversed && 'opacity-55')}>
      <span className="text-xl" aria-hidden>{l.emoji}</span>
      <div className={cn('min-w-0 flex-1', reversed && 'line-through')}>
        <div className="truncate text-sm font-medium">
          {showName && b.employees && <>{fullName(b.employees)} · </>}
          {title}
          {b.round_id && (b.type === 'kaffee' || b.type === 'tee') && <span className="ml-1 text-gold">(Runde)</span>}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {formatDateTime(b.created_at)}
          {b.note && ` · ${b.note}`}
        </div>
      </div>
      <span className={cn('tabular shrink-0 text-sm font-semibold', b.amount_cents < 0 && b.type !== 'spende' && 'text-destructive', reversed && 'line-through')}>
        {formatCents(b.amount_cents)}
      </span>
      {isAdmin && !reversed && b.type !== 'runde' && (
        <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={reverse} aria-label="Stornieren">
          <Undo2 />
        </Button>
      )}
      {reversed && <span className="shrink-0 text-xs font-medium text-muted-foreground">storniert</span>}
    </li>
  )
}

/** Buchungsliste; stornierte Buchungen bleiben sichtbar (durchgestrichen). */
export function BookingList({ bookings, showName = false, onChange }: { bookings: Booking[]; showName?: boolean; onChange: () => void }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {bookings.map((b) => (
        <BookingRow key={b.id} b={b} showName={showName} onChange={onChange} />
      ))}
    </ul>
  )
}
