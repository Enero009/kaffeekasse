import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Coffee, PackageOpen, PartyPopper, Plus, Search, Users, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly, useAuth } from '@/auth/AuthProvider'
import { JobWarnings } from '@/components/JobWarnings'
import { RoundBanner } from '@/components/RoundBanner'
import { RoundDialog } from '@/components/RoundDialog'
import { Tally } from '@/components/Tally'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCents } from '@/lib/money'
import { compareNames, fullName } from '@/lib/names'
import { periodLabel, periodStart, todayISO } from '@/lib/period'
import { stockStatus } from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { Booking, EmployeeBalance, Product, RoundOverview, Settings } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

type Counts = { kaffee: number; kaffeeFree: number; tee: number; teeFree: number }
const emptyCounts: Counts = { kaffee: 0, kaffeeFree: 0, tee: 0, teeFree: 0 }

export function ListPage() {
  const { isAdmin } = useAuth()
  const settings = useQuery(() => supabase.from('settings').select('*').single<Settings>())
  const period = settings.data?.tally_period ?? 'woche'

  const balances = useQuery(() =>
    supabase.from('employee_balances').select('*').eq('active', true).returns<EmployeeBalance[]>(),
  )
  const drinks = useQuery(
    () =>
      supabase
        .from('bookings')
        .select('employee_id, type, quantity, round_id')
        .in('type', ['kaffee', 'tee'])
        .is('reversed_at', null)
        .gte('created_at', periodStart(period).toISOString())
        .returns<Pick<Booking, 'employee_id' | 'type' | 'quantity' | 'round_id'>[]>(),
    [period],
  )
  const round = useQuery(() =>
    supabase.from('round_overview').select('*').eq('day', todayISO()).is('reversed_at', null).maybeSingle<RoundOverview>(),
  )
  const cash = useQuery(() => supabase.from('cash_balance').select('cash_cents').single<{ cash_cents: number }>())
  const stock = useQuery(() =>
    supabase.from('products').select('name, stock, min_stock').eq('active', true).returns<Pick<Product, 'name' | 'stock' | 'min_stock'>[]>(),
  )
  const lowStock = (stock.data ?? []).filter((p) => stockStatus(p) !== 'ok')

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
    const what = item === 'kaffee' ? '☕ Kaffee' : '🍵 Tee'
    toast(`${what} für ${e.first_name} gebucht`, {
      duration: 5000,
      action: {
        label: 'Rückgängig',
        onClick: async () => {
          const { error } = await supabase.from('bookings').update({ reversed_at: new Date().toISOString() }).eq('id', data.id)
          if (error) toast.error('Rückgängig fehlgeschlagen: ' + error.message)
          else toast.success('Buchung storniert')
          reloadMoney()
        },
      },
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {round.data && <RoundBanner round={round.data} />}

      <JobWarnings />

      {lowStock.length > 0 && (
        <Link
          to="/vorrat"
          className="flex items-center gap-2 rounded-xl border border-orange-400/50 bg-orange-100 px-4 py-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200"
        >
          <PackageOpen className="size-5 shrink-0" />
          <span>
            <span className="font-semibold">Nachkaufen:</span> {lowStock.map((p) => p.name).join(', ')}
          </span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat icon={<Wallet />} label="Kassenstand" loading={cash.loading}>
          {formatCents(cash.data?.cash_cents ?? 0, { sign: false })}
        </Stat>
        <Stat icon={<Coffee />} label={`Kaffees (${periodLabel(period)})`} loading={drinks.loading}>
          {coffeeTotal}
        </Stat>
      </div>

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
        <ul className="flex flex-col gap-2">
          {rows.map((e) => {
            const c = counts.get(e.employee_id) ?? emptyCounts
            const negative = e.balance_cents < 0
            return (
              <li
                key={e.employee_id}
                className={cn('rounded-xl border bg-card px-3 py-2.5', negative && 'border-destructive/30 bg-negative-bg')}
              >
                <div className="flex items-center gap-3">
                  <span className={cn('tabular w-[4.75rem] shrink-0 font-semibold', negative && 'text-destructive')}>
                    {formatCents(e.balance_cents)}
                  </span>
                  <Link to={`/mitarbeiter/${e.employee_id}`} className="min-w-0 flex-1 break-words font-medium leading-tight hover:underline">
                    {fullName(e)}
                  </Link>
                  {isAdmin && (
                    <div className="flex shrink-0 gap-1.5">
                      <Button variant="outline" className="h-12 w-12 px-0 text-base" onClick={() => book(e, 'kaffee')} aria-label={`Kaffee für ${e.first_name}`}>
                        +☕
                      </Button>
                      <Button variant="outline" className="h-12 w-12 px-0 text-base" onClick={() => book(e, 'tee')} aria-label={`Tee für ${e.first_name}`}>
                        +🍵
                      </Button>
                    </div>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 pl-[5.5rem] text-sm">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden>☕</span>
                    <Tally label="Kaffee" paid={c.kaffee} free={c.kaffeeFree} />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden>🍵</span>
                    <Tally label="Tee" paid={c.tee} free={c.teeFree} />
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <AdminOnly>
        <AddEmployeeForm onAdded={balances.reload} />
      </AdminOnly>
    </div>
  )
}

function Stat({ icon, label, loading, children }: { icon: ReactNode; label: string; loading: boolean; children: ReactNode }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <span className="text-primary [&_svg]:size-5">{icon}</span>
        <div className="min-w-0">
          <div className="truncate text-xs text-muted-foreground">{label}</div>
          <div className="tabular text-lg font-semibold">{loading ? <Skeleton className="h-6 w-16" /> : children}</div>
        </div>
      </CardContent>
    </Card>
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
