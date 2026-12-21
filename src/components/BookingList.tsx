import { useState } from 'react'
import { ListChecks, Undo2, X } from 'lucide-react'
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
export function BookingRow({
  b,
  showName = false,
  onChange,
  selected,
  onSelect,
}: {
  b: Booking
  showName?: boolean
  onChange: () => void
  /** Auswahl-Modus: Häkchen statt Storno-Knopf */
  selected?: boolean
  onSelect?: () => void
}) {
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
  const selectable = onSelect !== undefined && !reversed && b.type !== 'runde'
  return (
    <li
      className={cn('flex items-center gap-3 px-3 py-2.5', reversed && 'opacity-55', selectable && 'cursor-pointer', selected && 'bg-primary/10')}
      onClick={selectable ? onSelect : undefined}
    >
      {onSelect !== undefined && (
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-primary)]"
          checked={!!selected}
          disabled={!selectable}
          onChange={() => {}}
          aria-label="Auswählen"
        />
      )}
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
      {isAdmin && !reversed && b.type !== 'runde' && onSelect === undefined && (
        <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={reverse} aria-label="Stornieren">
          <Undo2 />
        </Button>
      )}
      {reversed && <span className="shrink-0 text-xs font-medium text-muted-foreground">storniert</span>}
    </li>
  )
}

/** Buchungsliste; stornierte Buchungen bleiben sichtbar (durchgestrichen). Admins können mehrere auf einmal stornieren. */
export function BookingList({ bookings, showName = false, onChange }: { bookings: Booking[]; showName?: boolean; onChange: () => void }) {
  const { isAdmin } = useAuth()
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const canSelect = isAdmin && bookings.some((b) => b.reversed_at === null && b.type !== 'runde')

  function toggle(id: string) {
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  function stop() {
    setSelecting(false)
    setPicked(new Set())
  }

  async function reverseSelected() {
    const ids = [...picked]
    const sum = bookings.filter((b) => picked.has(b.id)).reduce((s, b) => s + b.amount_cents, 0)
    if (!window.confirm(`${ids.length} ${ids.length === 1 ? 'Buchung' : 'Buchungen'} über zusammen ${formatCents(sum)} wirklich stornieren?`)) return
    setBusy(true)
    const { error } = await supabase.from('bookings').update({ reversed_at: new Date().toISOString() }).in('id', ids).is('reversed_at', null)
    setBusy(false)
    if (error) return toast.error('Storno fehlgeschlagen: ' + error.message)
    toast.success(`${ids.length} ${ids.length === 1 ? 'Buchung' : 'Buchungen'} storniert`)
    stop()
    onChange()
  }

  return (
    <div className="flex flex-col gap-2">
      {canSelect &&
        (selecting ? (
          <div className="sticky top-14 z-10 flex items-center gap-2 rounded-xl border bg-card p-2 shadow-sm">
            <Button variant="ghost" size="icon" className="size-9" onClick={stop} aria-label="Auswahl beenden">
              <X />
            </Button>
            <span className="text-sm">{picked.size} ausgewählt</span>
            <Button variant="destructive" className="ml-auto" disabled={!picked.size || busy} onClick={reverseSelected}>
              <Undo2 /> Stornieren
            </Button>
          </div>
        ) : (
          <Button variant="outline" size="sm" className="self-end" onClick={() => setSelecting(true)}>
            <ListChecks /> Mehrere stornieren
          </Button>
        ))}
      <ul className="divide-y rounded-xl border bg-card">
        {bookings.map((b) => (
          <BookingRow
            key={b.id}
            b={b}
            showName={showName}
            onChange={onChange}
            selected={picked.has(b.id)}
            onSelect={selecting ? () => toggle(b.id) : undefined}
          />
        ))}
      </ul>
    </div>
  )
}
