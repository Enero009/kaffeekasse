import { useMemo, useState } from 'react'
import { History, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Choice } from '@/components/AmountPicker'
import { BookingGroupRow, BookingRow } from '@/components/BookingList'
import { groupBookings } from '@/lib/grouping'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BOOKING_LABELS, formatDateTime, formatDay, occasion } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { Booking, BookingType, RoundOverview } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

type Tab = 'buchungen' | 'besonderes'

export function HistoryPage() {
  const [tab, setTab] = useState<Tab>('buchungen')
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Verlauf</h1>
      <Choice
        value={tab}
        onChange={setTab}
        cols={2}
        options={[
          { value: 'buchungen', label: 'Buchungen' },
          { value: 'besonderes', label: '🎉 Besonderes' },
        ]}
      />
      {tab === 'buchungen' ? <BookingsTab /> : <SpecialTab />}
    </div>
  )
}

function useRounds() {
  return useQuery(() => supabase.from('round_overview').select('*').order('created_at', { ascending: false }).returns<RoundOverview[]>())
}

/** Runde stornieren (mit Rückfrage). Gibt true zurück, wenn es geklappt hat. */
async function reverseRound(r: RoundOverview) {
  if (!window.confirm(`„Kaffee ausgeben“ vom ${formatDay(r.day)} stornieren? Bei „vom Guthaben“ bekommt die Person den Betrag zurück, bei „bar“ sinkt der Kassenstand.`)) return false
  const { error } = await supabase.rpc('reverse_round', { p_round_id: r.id })
  if (error) {
    toast.error('Storno fehlgeschlagen: ' + error.message)
    return false
  }
  toast.success('Runde storniert')
  return true
}

function UndoButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={onClick} aria-label={label}>
      <Undo2 />
    </Button>
  )
}

/** „Kaffee ausgeben“ als goldene Zeile zwischen den Buchungen. */
function RoundRow({ r, onChange }: { r: RoundOverview; onChange: () => void }) {
  const { isAdmin } = useAuth()
  const o = occasion(r.occasion)
  const reversed = r.reversed_at !== null
  return (
    <li className={cn('flex items-center gap-3 border-gold/40 bg-gold/15 px-3 py-2.5', reversed && 'opacity-55')}>
      <span className="text-xl" aria-hidden>{o.emoji}</span>
      <div className={cn('min-w-0 flex-1', reversed && 'line-through')}>
        <div className="text-sm font-medium leading-snug">
          {fullName({ first_name: r.sponsor_first_name, last_name: r.sponsor_last_name })} gibt Kaffee aus
        </div>
        <div className="text-xs text-muted-foreground">
          {o.label} · {formatDay(r.day)} · {r.paid_cash ? 'bar bezahlt' : 'vom Guthaben'}
          {r.note && ` · ${r.note}`}
        </div>
      </div>
      <span className={cn('tabular shrink-0 text-sm font-semibold', !r.paid_cash && 'text-destructive', reversed && 'line-through')}>
        {formatCents(r.paid_cash ? r.amount_cents : -r.amount_cents)}
      </span>
      {isAdmin && !reversed && <UndoButton label="Runde stornieren" onClick={async () => (await reverseRound(r)) && onChange()} />}
      {reversed && <span className="shrink-0 text-xs font-medium text-muted-foreground">storniert</span>}
    </li>
  )
}

type Filter = Exclude<BookingType, 'runde'> | 'alle' | 'ausgegeben'
// „runde“-Buchungen (Abbuchung beim Sponsor) stecken in der goldenen Runden-Zeile
const FILTERS: Filter[] = ['alle', 'kaffee', 'tee', 'ausgegeben', 'einzahlung', 'spende', 'korrektur', 'uebertrag']

function filterLabel(f: Filter) {
  if (f === 'alle') return 'Alle'
  if (f === 'ausgegeben') return '🎉 Kaffee ausgegeben'
  return `${BOOKING_LABELS[f].emoji} ${BOOKING_LABELS[f].label}`
}

const LIMIT = 300

function BookingsTab() {
  const [filter, setFilter] = useState<Filter>('alle')
  const bookings = useQuery(() => {
    if (filter === 'ausgegeben') return Promise.resolve({ data: [] as Booking[], error: null })
    let query = supabase.from('bookings').select('*, employees(first_name, last_name)').neq('type', 'runde').order('created_at', { ascending: false }).limit(LIMIT)
    if (filter !== 'alle') query = query.eq('type', filter)
    return query.returns<Booking[]>()
  }, [filter])
  const rounds = useRounds()
  const reload = () => {
    void bookings.reload()
    void rounds.reload()
  }

  const items = useMemo(() => {
    const b = bookings.data ?? []
    const list: ({ kind: 'b'; at: string; b: Booking } | { kind: 'r'; at: string; r: RoundOverview })[] = b.map((x) => ({ kind: 'b', at: x.created_at, b: x }))
    if (filter === 'alle' || filter === 'ausgegeben') {
      // Bei voller Liste nur Runden im gezeigten Zeitraum, sonst stünden alte Runden zwischen neuen Buchungen
      const oldest = filter === 'alle' && b.length >= LIMIT ? b[b.length - 1].created_at : ''
      for (const r of rounds.data ?? []) if (r.created_at >= oldest) list.push({ kind: 'r', at: r.created_at, r })
    }
    return list.sort((x, y) => y.at.localeCompare(x.at))
  }, [bookings.data, rounds.data, filter])

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn('h-9 shrink-0 rounded-full border px-3 text-sm', filter === f ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}
          >
            {filterLabel(f)}
          </button>
        ))}
      </div>
      {bookings.loading || rounds.loading ? (
        <Skeleton className="h-60" />
      ) : items.length ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {groupBookings(items, (i) => (i.kind === 'b' ? i.b : null)).map((g) =>
            g.kind === 'many' ? (
              <BookingGroupRow key={g.key} bookings={g.bookings} showName onChange={reload} />
            ) : g.item.kind === 'b' ? (
              <BookingRow key={g.item.b.id} b={g.item.b} showName onChange={reload} />
            ) : (
              <RoundRow key={g.item.r.id} r={g.item.r} onChange={reload} />
            ),
          )}
        </ul>
      ) : (
        <EmptyState icon={<History />} title={filter === 'ausgegeben' ? 'Noch niemand hat Kaffee ausgegeben' : 'Keine Buchungen'} />
      )}
    </>
  )
}

/** „Besonderes“: wer Kaffee ausgegeben oder gespendet hat. */
function SpecialTab() {
  const { isAdmin } = useAuth()
  const donations = useQuery(() =>
    supabase.from('bookings').select('*, employees(first_name, last_name)').eq('type', 'spende').is('reversed_at', null)
      .order('created_at', { ascending: false }).returns<Booking[]>(),
  )
  const rounds = useRounds()

  const items = useMemo(() => {
    const list: { key: string; date: string; emoji: string; text: string; sub: string; round?: RoundOverview }[] = []
    for (const d of donations.data ?? []) {
      const o = occasion(d.occasion)
      list.push({
        key: d.id,
        date: d.created_at,
        emoji: o.emoji,
        text: `${d.employees ? d.employees.first_name : 'Jemand'} hat ${formatCents(d.amount_cents, { sign: false })} ${o.value === 'sonstiges' ? '' : `zum ${o.label} `}gespendet`,
        sub: formatDateTime(d.created_at) + (d.note ? ` · „${d.note}“` : ''),
      })
    }
    for (const r of rounds.data ?? []) {
      const o = occasion(r.occasion)
      list.push({
        key: r.id,
        date: r.day,
        emoji: o.emoji,
        text: `${r.sponsor_first_name} hat Kaffee ausgegeben`,
        sub: [o.value === 'sonstiges' ? null : o.label, formatDay(r.day), r.reversed_at ? 'storniert' : `${formatCents(r.amount_cents, { sign: false })} ${r.paid_cash ? 'bar' : 'vom Guthaben'}`, r.note ? `„${r.note}“` : null]
          .filter(Boolean)
          .join(' · '),
        round: r,
      })
    }
    return list.sort((a, b) => b.date.localeCompare(a.date))
  }, [donations.data, rounds.data])

  if (donations.loading || rounds.loading) return <Skeleton className="h-60" />
  if (!items.length) return <EmptyState icon={<History />} title="Noch keine Spenden oder Runden">Hier steht, wer Kaffee ausgegeben oder gespendet hat.</EmptyState>
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {items.map((i) => {
        const reversed = !!i.round?.reversed_at
        return (
          <li key={i.key} className={cn('flex items-center gap-3 px-3 py-3', reversed && 'opacity-55')}>
            <span className="text-2xl" aria-hidden>{i.emoji}</span>
            <div className="min-w-0 flex-1">
              <div className={cn('font-medium', reversed && 'line-through')}>{i.text}</div>
              <div className="text-xs text-muted-foreground">{i.sub}</div>
            </div>
            {isAdmin && i.round && !reversed && (
              <UndoButton label="Runde stornieren" onClick={async () => (await reverseRound(i.round!)) && void rounds.reload()} />
            )}
          </li>
        )
      })}
    </ul>
  )
}
