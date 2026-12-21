import { useState } from 'react'
import { ChevronDown, ListChecks, Undo2, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { BOOKING_LABELS, formatDateTime, formatTime, occasion } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import { groupBookings } from '@/lib/grouping'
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
        {/* Mit Namen: oben der Name, darunter was und wann – so wird nichts abgeschnitten */}
        <div className="truncate text-sm font-medium">
          {showName && b.employees ? fullName(b.employees) : title}
          {!showName && b.round_id && (b.type === 'kaffee' || b.type === 'tee') && <span className="ml-1 text-gold">(Runde)</span>}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {showName && b.employees && <>{title} · </>}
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

/** Zusammengefasste Zeile „5× Kaffee“, antippen klappt die einzelnen Buchungen auf. */
export function BookingGroupRow({ bookings, showName = false, onChange }: { bookings: Booking[]; showName?: boolean; onChange: () => void }) {
  const { isAdmin } = useAuth()
  const [open, setOpen] = useState(false)
  const b = bookings[0]
  const l = BOOKING_LABELS[b.type]
  const reversed = b.reversed_at !== null
  const count = bookings.reduce((s, x) => s + x.quantity, 0)
  const sum = bookings.reduce((s, x) => s + x.amount_cents, 0)
  const newest = bookings[0].created_at
  const oldest = bookings[bookings.length - 1].created_at
  const time = formatTime(oldest) === formatTime(newest) ? formatDateTime(newest) : `${formatDateTime(oldest)}–${formatTime(newest)}`

  async function reverseAll(e: React.MouseEvent) {
    e.stopPropagation()
    if (!window.confirm(`Alle ${count}× ${l.label} über zusammen ${formatCents(sum)} stornieren?`)) return
    const { error } = await supabase.from('bookings').update({ reversed_at: new Date().toISOString() }).in('id', bookings.map((x) => x.id)).is('reversed_at', null)
    if (error) return toast.error('Storno fehlgeschlagen: ' + error.message)
    toast.success(`${bookings.length} Buchungen storniert`)
    onChange()
  }

  return (
    <li>
      <div className={cn('flex cursor-pointer items-center gap-3 px-3 py-2.5', reversed && 'opacity-55')} onClick={() => setOpen((o) => !o)}>
        <span className="text-xl" aria-hidden>{l.emoji}</span>
        <div className={cn('min-w-0 flex-1', reversed && 'line-through')}>
          <div className="truncate text-sm font-medium">
            {showName && b.employees ? fullName(b.employees) : `${count}× ${l.label}`}
            {!showName && b.round_id && <span className="ml-1 text-gold">(Runde)</span>}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {showName && b.employees && <>{count}× {l.label} · </>}
            {time}
          </div>
        </div>
        <span className={cn('tabular shrink-0 text-sm font-semibold', sum < 0 && 'text-destructive', reversed && 'line-through')}>{formatCents(sum)}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-label={open ? 'Zuklappen' : 'Aufklappen'} />
        {isAdmin && !reversed && (
          <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={reverseAll} aria-label="Alle stornieren">
            <Undo2 />
          </Button>
        )}
        {reversed && <span className="shrink-0 text-xs font-medium text-muted-foreground">storniert</span>}
      </div>
      {open && (
        <ul className="divide-y border-t bg-muted/40 pl-6">
          {bookings.map((x) => (
            <BookingRow key={x.id} b={x} onChange={onChange} />
          ))}
        </ul>
      )}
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
        {selecting
          ? bookings.map((b) => <BookingRow key={b.id} b={b} showName={showName} onChange={onChange} selected={picked.has(b.id)} onSelect={() => toggle(b.id)} />)
          : groupBookings(bookings, (b) => b).map((g) =>
              g.kind === 'many' ? (
                <BookingGroupRow key={g.key} bookings={g.bookings} showName={showName} onChange={onChange} />
              ) : (
                <BookingRow key={g.item.id} b={g.item} showName={showName} onChange={onChange} />
              ),
            )}
      </ul>
    </div>
  )
}
