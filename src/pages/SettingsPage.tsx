import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCents, parseEuroToCents } from '@/lib/money'
import { supabase } from '@/lib/supabase'
import type { Profile, Settings } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Einstellungen</h1>
      <GeneralSettings />
      <UsersCard />
    </div>
  )
}

function GeneralSettings() {
  const { data, loading, reload } = useQuery(() => supabase.from('settings').select('*').single<Settings>())
  const [opening, setOpening] = useState('')
  const [sortBy, setSortBy] = useState<Settings['sort_by']>('vorname')
  const [period, setPeriod] = useState<Settings['tally_period']>('woche')

  useEffect(() => {
    if (!data) return
    setOpening((data.opening_cash_cents / 100).toFixed(2).replace('.', ','))
    setSortBy(data.sort_by)
    setPeriod(data.tally_period)
  }, [data])

  async function save() {
    const cents = parseEuroToCents(opening)
    if (cents === null) return toast.error('Anfangsbestand ist kein gültiger Betrag.')
    const { error } = await supabase
      .from('settings')
      .update({ opening_cash_cents: cents, sort_by: sortBy, tally_period: period, updated_at: new Date().toISOString() })
      .eq('id', true)
    if (error) return toast.error('Speichern fehlgeschlagen: ' + error.message)
    toast.success('Einstellungen gespeichert')
    reload()
  }

  if (loading) return <Skeleton className="h-56" />

  return (
    <Card>
      <CardHeader>
        <CardTitle>Kasse & Liste</CardTitle>
        <CardDescription>Anfangsbestand = gezähltes Bargeld beim Start der digitalen Kasse.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="opening">Anfangsbestand Bargeld (€)</Label>
          <Input id="opening" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Sortierung</Label>
          <Segmented value={sortBy} onChange={setSortBy} options={[['vorname', 'Vorname'], ['nachname', 'Nachname']]} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Striche anzeigen für</Label>
          <Segmented value={period} onChange={setPeriod} options={[['woche', 'Aktuelle Woche'], ['monat', 'Aktueller Monat']]} />
        </div>
        <div className="text-sm text-muted-foreground">
          Betrag „Kaffee ausgeben“: {data ? formatCents(data.round_amount_cents, { sign: false }) : '–'}
        </div>
        <Button onClick={save}>Speichern</Button>
      </CardContent>
    </Card>
  )
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`h-9 rounded-md text-sm font-medium ${value === v ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function UsersCard() {
  const { session } = useAuth()
  const { data, loading, reload } = useQuery(() =>
    supabase.from('profiles').select('*').order('email').returns<Profile[]>(),
  )

  async function setRole(p: Profile, role: Profile['role']) {
    const { error } = await supabase.from('profiles').update({ role }).eq('user_id', p.user_id)
    if (error) return toast.error('Ändern fehlgeschlagen: ' + error.message)
    toast.success(`${p.email} ist jetzt ${role === 'admin' ? 'Admin' : 'Betrachter'}`)
    reload()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Benutzer & Rollen</CardTitle>
        <CardDescription>
          Neue Konten legst du im Supabase-Dashboard an (Authentication → Users → Add user). Sie starten als
          „Nur ansehen“.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {loading && <Skeleton className="h-12" />}
        {data?.map((p) => {
          const self = p.user_id === session?.user.id
          return (
            <div key={p.user_id} className="flex items-center gap-2 rounded-lg border p-3">
              {p.role === 'admin' && <ShieldCheck className="size-4 shrink-0 text-primary" />}
              <span className="flex-1 truncate text-sm">{p.email}{self && ' (du)'}</span>
              {self ? (
                <span className="text-xs text-muted-foreground">Admin</span>
              ) : p.role === 'admin' ? (
                <Button size="sm" variant="outline" onClick={() => setRole(p, 'viewer')}>Admin entziehen</Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setRole(p, 'admin')}>Zum Admin machen</Button>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
