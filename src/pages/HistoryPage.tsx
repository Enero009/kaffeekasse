import { useMemo, useState } from 'react'
import { History, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Choice } from '@/components/AmountPicker'
import { BookingList } from '@/components/BookingList'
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

type Tab = 'buchungen' | 'spenden' | 'runden'

export function HistoryPage() {
  const [tab, setTab] = useState<Tab>('buchungen')
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Verlauf</h1>
      <Choice
        value={tab}
        onChange={setTab}
        cols={3}
        options={[
          { value: 'buchungen', label: 'Buchungen' },
          { value: 'spenden', label: 'Spenden & Runden' },
          { value: 'runden', label: 'Runden' },
        ]}
      />
      {tab === 'buchungen' && <BookingsTab />}
      {tab === 'spenden' && <DonationsTab />}
      {tab === 'runden' && <RoundsTab />}
    </div>
  )
}

const FILTERS: (BookingType | 'alle')[] = ['alle', 'kaffee', 'tee', 'einzahlung', 'spende', 'korrektur', 'uebertrag', 'runde']

function BookingsTab() {
  const [filter, setFilter] = useState<BookingType | 'alle'>('alle')
  const q = useQuery(() => {
    let query = supabase.from('bookings').select('*, employees(first_name, last_name)').order('created_at', { ascending: false }).limit(300)
    if (filter !== 'alle') query = query.eq('type', filter)
    return query.returns<Booking[]>()
  }, [filter])

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              'h-9 shrink-0 rounded-full border px-3 text-sm',
              filter === f ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
            )}
          >
            {f === 'alle' ? 'Alle' : `${BOOKING_LABELS[f].emoji} ${BOOKING_LABELS[f].label}`}
          </button>
        ))}
      </div>
      {q.loading ? (
        <Skeleton className="h-60" />
      ) : q.data?.length ? (
        <BookingList bookings={q.data} showName onChange={q.reload} />
      ) : (
        <EmptyState icon={<History />} title="Keine Buchungen" />
      )}
    </>
  )
}

function useRounds() {
  return useQuery(() => supabase.from('round_overview').select('*').order('day', { ascending: false }).returns<RoundOverview[]>())
}

/** "Spenden & Runden": alles, was Kollegen für die Allgemeinheit gegeben haben. */
function DonationsTab() {
  const donations = useQuery(() =>
    supabase.from('bookings').select('*, employees(first_name, last_name)').eq('type', 'spende').is('reversed_at', null)
      .order('created_at', { ascending: false }).returns<Booking[]>(),
  )
  const rounds = useRounds()

  const items = useMemo(() => {
    const list: { key: string; date: string; emoji: string; text: string; sub: string }[] = []
    for (const d of donations.data ?? []) {
      const o = occasion(d.occasion)
      list.push({
        key: d.id,
        date: d.created_at,
        emoji: o.emoji,
        text: `${d.employees ? d.employees.first_name : 'Jemand'} hat ${formatCents(d.amount_cents, { sign: false })} ${o.value === 'sonstiges' ? '' : `zum ${o.label} `}gespendet`,
        sub: formatDateTime(d.created_at) + (d.note ? ` · ${d.note}` : ''),
      })
    }
    for (const r of rounds.data ?? []) {
      if (r.reversed_at) continue
      const o = occasion(r.occasion)
      list.push({
        key: r.id,
        date: r.day,
        emoji: o.emoji,
        text: `${r.sponsor_first_name} hat Kaffee ausgegeben${o.value === 'sonstiges' ? '' : ` (${o.label})`}`,
        sub: `${formatDay(r.day)} · ${r.kaffee_count} ☕ ${r.tee_count} 🍵${r.note ? ` · ${r.note}` : ''}`,
      })
    }
    return list.sort((a, b) => b.date.localeCompare(a.date))
  }, [donations.data, rounds.data])

  if (donations.loading || rounds.loading) return <Skeleton className="h-60" />
  if (!items.length) return <EmptyState icon={<History />} title="Noch keine Spenden oder Runden" />
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-3 px-3 py-3">
          <span className="text-2xl" aria-hidden>{i.emoji}</span>
          <div className="min-w-0">
            <div className="font-medium">{i.text}</div>
            <div className="text-xs text-muted-foreground">{i.sub}</div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function RoundsTab() {
  const { isAdmin } = useAuth()
  const rounds = useRounds()

  async function reverse(r: RoundOverview) {
    if (!window.confirm(`Runde vom ${formatDay(r.day)} stornieren? Die schon gratis gebuchten Getränke bleiben gratis.`)) return
    const { error } = await supabase.rpc('reverse_round', { p_round_id: r.id })
    if (error) return toast.error('Storno fehlgeschlagen: ' + error.message)
    toast.success('Runde storniert')
    void rounds.reload()
  }

  if (rounds.loading) return <Skeleton className="h-60" />
  if (!rounds.data?.length) return <EmptyState icon={<History />} title="Noch keine Runden">Admins starten eine Runde auf der Liste mit „Kaffee ausgeben“.</EmptyState>
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rounds.data.map((r) => {
        const o = occasion(r.occasion)
        const reversed = r.reversed_at !== null
        return (
          <li key={r.id} className={cn('flex items-center gap-3 px-3 py-3', reversed && 'opacity-55')}>
            <span className="text-2xl" aria-hidden>{o.emoji}</span>
            <div className={cn('min-w-0 flex-1', reversed && 'line-through')}>
              <div className="font-medium">
                {fullName({ first_name: r.sponsor_first_name, last_name: r.sponsor_last_name })} · {o.label}
              </div>
              <div className="text-xs text-muted-foreground">
                {formatDay(r.day)} · {formatCents(r.amount_cents, { sign: false })} {r.paid_cash ? 'bar' : 'vom Guthaben'}
                {r.note && ` · ${r.note}`}
              </div>
            </div>
            <div className="tabular shrink-0 text-right text-sm">
              <div>{r.kaffee_count} ☕</div>
              <div>{r.tee_count} 🍵</div>
            </div>
            {isAdmin && !reversed && (
              <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={() => reverse(r)} aria-label="Runde stornieren">
                <Undo2 />
              </Button>
            )}
            {reversed && <span className="text-xs text-muted-foreground">storniert</span>}
          </li>
        )
      })}
    </ul>
  )
}
