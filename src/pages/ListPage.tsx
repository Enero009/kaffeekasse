import { useMemo, useState, type FormEvent } from 'react'
import { Plus, Search, Users, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCents } from '@/lib/money'
import { compareNames, fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { EmployeeBalance, Settings } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

export function ListPage() {
  const balances = useQuery(() =>
    supabase.from('employee_balances').select('*').eq('active', true).returns<EmployeeBalance[]>(),
  )
  const cash = useQuery(() => supabase.from('cash_balance').select('cash_cents').single<{ cash_cents: number }>())
  const settings = useQuery(() => supabase.from('settings').select('sort_by').single<Pick<Settings, 'sort_by'>>())

  const [search, setSearch] = useState('')
  const [onlyNegative, setOnlyNegative] = useState(false)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (balances.data ?? [])
      .filter((e) => !q || fullName(e).toLowerCase().includes(q))
      .filter((e) => !onlyNegative || e.balance_cents < 0)
      .sort((a, b) => compareNames(a, b, settings.data?.sort_by ?? 'vorname'))
  }, [balances.data, search, onlyNegative, settings.data])

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Wallet className="size-5 text-primary" />
            <div>
              <div className="text-xs text-muted-foreground">Kassenstand</div>
              <div className="tabular text-lg font-semibold">
                {cash.loading ? <Skeleton className="h-6 w-20" /> : formatCents(cash.data?.cash_cents ?? 0, { sign: false })}
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Users className="size-5 text-primary" />
            <div>
              <div className="text-xs text-muted-foreground">Mitarbeiter</div>
              <div className="tabular text-lg font-semibold">{balances.data?.length ?? '–'}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Name suchen" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Button variant={onlyNegative ? 'destructive' : 'outline'} className="h-11" onClick={() => setOnlyNegative((v) => !v)}>
          Nur Minus
        </Button>
      </div>

      <AdminOnly>
        <AddEmployeeForm onAdded={balances.reload} />
      </AdminOnly>

      {balances.loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Users />} title={balances.data?.length ? 'Keine Treffer' : 'Noch keine Mitarbeiter'}>
          {balances.data?.length ? 'Suche oder Filter anpassen.' : 'Ein Admin kann oben Mitarbeiter anlegen.'}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((e) => (
            <li
              key={e.employee_id}
              className={cn(
                'flex items-center gap-3 rounded-xl border bg-card px-4 py-3',
                e.balance_cents < 0 && 'border-destructive/30 bg-negative-bg',
              )}
            >
              <span className={cn('tabular w-24 shrink-0 font-semibold', e.balance_cents < 0 && 'text-destructive')}>
                {formatCents(e.balance_cents)}
              </span>
              <span className="truncate">{fullName(e)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-center text-xs text-muted-foreground">Strichliste und Schnellbuchung folgen in Phase 2.</p>
    </div>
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
