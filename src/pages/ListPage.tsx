import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Coffee, Leaf, PartyPopper, Plus, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly, useAuth } from '@/auth/AuthProvider'
import { JobWarnings } from '@/components/JobWarnings'
import { RoundBanner } from '@/components/RoundBanner'
import { RoundDialog } from '@/components/RoundDialog'
import { Tally } from '@/components/Tally'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCents } from '@/lib/money'
import { compareNames, fullName } from '@/lib/names'
import { formatDateTime, formatShortDate } from '@/lib/labels'
import { todayISO } from '@/lib/period'
import { supabase } from '@/lib/supabase'
import type { Booking, EmployeeBalance, RoundOverview, Settings } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

type Counts = { kaffee: number; kaffeeFree: number; tee: number; teeFree: number }
const emptyCounts: Counts = { kaffee: 0, kaffeeFree: 0, tee: 0, teeFree: 0 }

export function ListPage() {
  const { isAdmin } = useAuth()
  const settings = useQuery(() => supabase.from('settings').select('*').single<Settings>())
  // Striche zählen seit Beginn der aktuellen Papierliste
  const listStart = settings.data?.list_started_at ?? null

  const balances = useQuery(() =>
    supabase.from('employee_balances').select('*').eq('active', true).returns<EmployeeBalance[]>(),
  )
  const drinks = useQuery(
    () =>
      listStart === null
        ? Promise.resolve({ data: null, error: null })
        : supabase
            .from('bookings')
            .select('employee_id, type, quantity, round_id')
            .in('type', ['kaffee', 'tee'])
            .is('reversed_at', null)
            .gte('created_at', listStart)
            .returns<Pick<Booking, 'employee_id' | 'type' | 'quantity' | 'round_id'>[]>(),
    [listStart],
  )
  const lastUpdate = useQuery(() => supabase.rpc('last_update'))
  const round = useQuery(() =>
    supabase.from('round_overview').select('*').eq('day', todayISO()).is('reversed_at', null).maybeSingle<RoundOverview>(),
  )
  // Kassenstand nur für Admins (die Datenbank liefert dem Team-Konto ohnehin nichts)
  const cash = useQuery(
    () =>
      isAdmin
        ? supabase.from('cash_balance').select('cash_cents').maybeSingle<{ cash_cents: number }>()
        : Promise.resolve({ data: null, error: null }),
    [isAdmin],
  )

  const [search, setSearch] = useState('')
  const [onlyNegative, setOnlyNegative] = useState(false)
  const [roundOpen, setRoundOpen] = useState(false)

  const counts = useMemo(() => {
    const m = new Map<string, Counts>()
    for (const b of drinks.data ?? []) {
      if (!b.employee_id) continue
      const c = m.get(b.employee_id) ?? { ...emptyCounts }
      const free = b.round_id !== null
      const key: keyof Counts = b.type === 'kaffee' ? (free ? 'kaffeeFree' : 'kaffee') : free ? 'teeFree' : 'tee'
      c[key] += b.quantity
      m.set(b.employee_id, c)
    }
    return m
  }, [drinks.data])

  const coffeeTotal = useMemo(() => [...counts.values()].reduce((s, c) => s + c.kaffee + c.kaffeeFree, 0), [counts])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (balances.data ?? [])
      .filter((e) => !q || fullName(e).toLowerCase().includes(q))
      .filter((e) => !onlyNegative || e.balance_cents < 0)
      .sort((a, b) => compareNames(a, b, settings.data?.sort_by ?? 'vorname'))
  }, [balances.data, search, onlyNegative, settings.data])

  const reloadMoney = () => {
    void balances.reload()
    void drinks.reload()
    void cash.reload()
    void lastUpdate.reload()
  }

  // Schnell hintereinander gebuchte Striche (gleiche Person, gleiches Getränk) lassen sich auf einmal zurücknehmen
  const batches = useRef(new Map<string, { ids: string[]; timer: number }>())

  async function undoBatch(key: string) {
    const batch = batches.current.get(key)
    if (!batch) return
    batches.current.delete(key)
    window.clearTimeout(batch.timer)
    const { error } = await supabase.from('bookings').update({ reversed_at: new Date().toISOString() }).in('id', batch.ids).is('reversed_at', null)
    if (error) toast.error('Rückgängig fehlgeschlagen: ' + error.message)
    else toast.success(batch.ids.length > 1 ? `${batch.ids.length} Buchungen storniert` : 'Buchung storniert')
    reloadMoney()
  }

  async function book(e: EmployeeBalance, item: 'kaffee' | 'tee') {
    // An einem Runden-Tag macht niemand Striche. Wer trotzdem bucht, zahlt normal.
    if (round.data) {
      const sponsor = round.data.sponsor_first_name
      const ok = window.confirm(
        `Heute gibt ${sponsor} Kaffee aus – es werden keine Striche gemacht.\n\nTrotzdem ${item === 'kaffee' ? 'Kaffee' : 'Tee'} für ${e.first_name} buchen? Wird normal berechnet.`,
      )
      if (!ok) return
    }
    const { data, error } = await supabase.rpc('book_drink', { p_employee_id: e.employee_id, p_item: item }).single<Booking>()
    if (error || !data) return toast.error('Buchung fehlgeschlagen: ' + (error?.message ?? 'unbekannt'))
    if ('vibrate' in navigator) navigator.vibrate(30)
    reloadMoney()
    const key = `${e.employee_id}-${item}`
    const batch = batches.current.get(key) ?? { ids: [], timer: 0 }
    batch.ids.push(data.id)
    window.clearTimeout(batch.timer)
    // Solange die Meldung zu sehen ist, zählen weitere Striche zur selben Gruppe
    batch.timer = window.setTimeout(() => batches.current.delete(key), 8000)
    batches.current.set(key, batch)
    const n = batch.ids.length
    const what = item === 'kaffee' ? '☕ Kaffee' : '🍵 Tee'
    toast(`${n > 1 ? `${n}× ` : ''}${what} für ${e.first_name} gebucht`, {
      id: `book-${key}`,
      duration: 8000,
      action: { label: n > 1 ? 'Alle rückgängig' : 'Rückgängig', onClick: () => void undoBatch(key) },
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {round.data && <RoundBanner round={round.data} />}

      <JobWarnings />


      <Card className="overflow-hidden shadow-none">
        <div className={cn('grid divide-x', isAdmin ? 'grid-cols-2' : 'grid-cols-1')}>
          <AdminOnly>
            <Stat label="Kassenstand" loading={cash.loading}>
              {formatCents(cash.data?.cash_cents ?? 0, { sign: false })}
            </Stat>
          </AdminOnly>
          <Stat label={listStart ? `Kaffees seit ${formatShortDate(listStart)}` : 'Kaffees'} loading={drinks.loading || settings.loading}>
            {coffeeTotal}
          </Stat>
        </div>
        {lastUpdate.data && (
          <div className="border-t px-4 py-2 text-xs text-muted-foreground">
            Letzter Stand {formatDateTime(lastUpdate.data as unknown as string)} Uhr
          </div>
        )}
      </Card>

      <AdminOnly>
        {!round.data && (
          <Button variant="secondary" size="lg" onClick={() => setRoundOpen(true)}>
            <PartyPopper /> Kaffee ausgeben
          </Button>
        )}
        <RoundDialog
          open={roundOpen}
          onOpenChange={setRoundOpen}
          employees={[...(balances.data ?? [])].sort((a, b) => compareNames(a, b, settings.data?.sort_by))}
          amountCents={settings.data?.round_amount_cents ?? 1000}
          onDone={() => {
            void round.reload()
            reloadMoney()
          }}
        />
      </AdminOnly>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Name suchen" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Button variant={onlyNegative ? 'destructive' : 'outline'} className="h-11" onClick={() => setOnlyNegative((v) => !v)}>
          Nur Minus
        </Button>
      </div>

      {balances.loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Users />} title={balances.data?.length ? 'Keine Treffer' : 'Noch keine Mitarbeiter'}>
          {balances.data?.length ? 'Suche oder Filter anpassen.' : 'Ein Admin kann unten Mitarbeiter anlegen oder in den Einstellungen eine Liste importieren.'}
        </EmptyState>
      ) : (
        <Card className="overflow-hidden shadow-none">
        <ul className="divide-y">
          {rows.map((e) => {
            const c = counts.get(e.employee_id) ?? emptyCounts
            const negative = e.balance_cents < 0
            return (
              <li key={e.employee_id} className={cn('relative grid grid-cols-[4.5rem_1fr_auto] items-center gap-x-3 gap-y-1 py-3 pl-3 pr-3', negative && 'bg-negative-bg')}>
                {negative && <span className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-destructive" />}
                <span data-testid="balance" className={cn('tabular text-right font-medium', negative && 'text-destructive')}>
                  {formatCents(e.balance_cents)}
                </span>
                {isAdmin ? (
                  <Link to={`/mitarbeiter/${e.employee_id}`} className="truncate font-medium hover:underline">
                    {fullName(e)}
                  </Link>
                ) : (
                  <span className="truncate font-medium">{fullName(e)}</span>
                )}
                {isAdmin ? (
                  <div className="flex gap-1.5">
                    <DrinkButton icon={<Coffee />} onClick={() => book(e, 'kaffee')} label={`Kaffee für ${e.first_name}`} />
                    <DrinkButton icon={<Leaf />} onClick={() => book(e, 'tee')} label={`Tee für ${e.first_name}`} />
                  </div>
                ) : <span />}
                <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  <span className="flex items-center gap-1.5">
                    <Coffee className="size-3.5 text-muted-foreground" aria-hidden />
                    <Tally label="Kaffee" paid={c.kaffee} free={c.kaffeeFree} />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Leaf className="size-3.5 text-muted-foreground" aria-hidden />
                    <Tally label="Tee" paid={c.tee} free={c.teeFree} />
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
        </Card>
      )}

      <AdminOnly>
        <AddEmployeeForm onAdded={balances.reload} />
      </AdminOnly>
    </div>
  )
}

function Stat({ label, loading, children }: { label: string; loading: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="tabular mt-0.5 text-xl font-medium">{loading ? <Skeleton className="h-7 w-16" /> : children}</div>
    </div>
  )
}

function DrinkButton({ icon, onClick, label }: { icon: ReactNode; onClick: () => void; label: string }) {
  return (
    <Button variant="outline" className="relative h-12 w-12 px-0 text-primary [&_svg]:size-5" onClick={onClick} aria-label={label}>
      {icon}
      <Plus className="absolute right-1.5 top-1.5 !size-3 text-muted-foreground" strokeWidth={2.5} />
    </Button>
  )
}

function AddEmployeeForm({ onAdded }: { onAdded: () => void }) {
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('employees').insert({ first_name: first.trim(), last_name: last.trim() })
    setBusy(false)
    if (error) return toast.error('Konnte nicht speichern: ' + error.message)
    toast.success(`${first.trim()} ${last.trim()} angelegt`)
    setFirst('')
    setLast('')
    onAdded()
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <Input placeholder="Vorname" required value={first} onChange={(e) => setFirst(e.target.value)} />
      <Input placeholder="Nachname" value={last} onChange={(e) => setLast(e.target.value)} />
      <Button type="submit" className="h-11" disabled={busy} aria-label="Mitarbeiter anlegen">
        <Plus />
      </Button>
    </form>
  )
}
