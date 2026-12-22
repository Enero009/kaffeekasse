import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ShieldCheck, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatShortDate } from '@/lib/labels'
import { formatCents, parseEuroToCents } from '@/lib/money'
import { todayISO } from '@/lib/period'
import { supabase } from '@/lib/supabase'
import { parseNameList, type ImportRow } from '@/lib/csv'
import { compareNames, fullName } from '@/lib/names'
import type { Employee, Profile, Settings } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { AutomationCard, ExportCard } from '@/pages/SettingsExtras'

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Einstellungen</h1>
      <ListCard />
      <GeneralSettings />
      <PricesCard />
      <EmployeesCard />
      <ImportCard />
      <UsersCard />
      <ExportCard />
      <AutomationCard />
    </div>
  )
}

/** Abrechnung: neue Papierliste → Striche in der App beginnen wieder bei 0 (Guthaben bleiben). */
function ListCard() {
  const { data, loading, reload } = useQuery(() => supabase.from('settings').select('list_started_at').single<Pick<Settings, 'list_started_at'>>())
  const [day, setDay] = useState(todayISO())
  const [busy, setBusy] = useState(false)

  async function start() {
    if (!day || day > todayISO()) return toast.error('Bitte ein Datum bis heute wählen.')
    const [y, m, d] = day.split('-').map(Number)
    const startAt = new Date(y, m - 1, d)
    if (!window.confirm(`Neue Liste ab ${formatShortDate(startAt.toISOString())} beginnen?\n\nDie Striche in der App beginnen wieder bei 0. Die Guthaben bleiben, alle Buchungen bleiben im Verlauf.`)) return
    setBusy(true)
    const { error } = await supabase.from('settings').update({ list_started_at: startAt.toISOString() }).eq('id', true)
    setBusy(false)
    if (error) return toast.error('Fehlgeschlagen: ' + error.message)
    toast.success('Neue Liste begonnen – Striche stehen auf 0')
    reload()
  }

  if (loading) return <Skeleton className="h-40" />

  return (
    <Card>
      <CardHeader>
        <CardTitle>Strichliste</CardTitle>
        <CardDescription>
          Bei der Abrechnung, wenn eine neue Papierliste ausgedruckt wird: neue Liste beginnen. Die Striche stehen dann wieder auf 0, die
          Guthaben laufen weiter.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm">
          Aktuelle Liste seit: <span className="font-semibold">{data ? formatShortDate(data.list_started_at) : '–'}</span>
        </p>
        <div className="flex flex-col gap-2">
          <Label htmlFor="list-start">Neue Liste ab</Label>
          <Input id="list-start" type="date" max={todayISO()} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <Button variant="outline" onClick={start} disabled={busy}>
          Neue Liste beginnen
        </Button>
        <Button asChild>
          <Link to="/liste-einlesen">
            <Camera /> Papierliste fotografieren
          </Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function GeneralSettings() {
  const { data, loading, reload } = useQuery(() => supabase.from('settings').select('*').single<Settings>())
  const [opening, setOpening] = useState('')
  const [sortBy, setSortBy] = useState<Settings['sort_by']>('vorname')
  const [roundAmount, setRoundAmount] = useState('')

  useEffect(() => {
    if (!data) return
    setOpening((data.opening_cash_cents / 100).toFixed(2).replace('.', ','))
    setSortBy(data.sort_by)
    setRoundAmount((data.round_amount_cents / 100).toFixed(2).replace('.', ','))
  }, [data])

  async function save() {
    const cents = parseEuroToCents(opening)
    if (cents === null) return toast.error('Anfangsbestand ist kein gültiger Betrag.')
    const round = parseEuroToCents(roundAmount)
    if (round === null || round < 0) return toast.error('Betrag „Kaffee ausgeben“ ist ungültig.')
    const { error } = await supabase
      .from('settings')
      .update({ opening_cash_cents: cents, round_amount_cents: round, sort_by: sortBy, updated_at: new Date().toISOString() })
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
          <Label htmlFor="round">Betrag „Kaffee ausgeben“ (€)</Label>
          <Input id="round" inputMode="decimal" value={roundAmount} onChange={(e) => setRoundAmount(e.target.value)} />
          <p className="text-xs text-muted-foreground">Gilt für neue Runden. Alte Runden behalten ihren Betrag.</p>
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

function PricesCard() {
  const { data, reload } = useQuery(() =>
    supabase.from('current_prices').select('item, price_cents').returns<{ item: 'kaffee' | 'tee'; price_cents: number }[]>(),
  )
  const [vals, setVals] = useState<Record<string, string>>({})
  useEffect(() => {
    if (data) setVals(Object.fromEntries(data.map((p) => [p.item, (p.price_cents / 100).toFixed(2).replace('.', ',')])))
  }, [data])

  async function save(item: 'kaffee' | 'tee') {
    const cents = parseEuroToCents(vals[item] ?? '')
    if (cents === null || cents < 0) return toast.error('Ungültiger Preis')
    if (cents === data?.find((p) => p.item === item)?.price_cents) return toast('Preis ist unverändert')
    const { error } = await supabase.from('prices').insert({ item, price_cents: cents })
    if (error) return toast.error(error.message)
    toast.success(`Neuer ${item === 'kaffee' ? 'Kaffee' : 'Tee'}preis: ${formatCents(cents, { sign: false })}`)
    reload()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preise</CardTitle>
        <CardDescription>Ein neuer Preis gilt ab sofort. Alte Buchungen bleiben unverändert.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {(['kaffee', 'tee'] as const).map((item) => (
          <div key={item} className="flex items-end gap-2">
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor={`price-${item}`}>{item === 'kaffee' ? '☕ Kaffee' : '🍵 Tee'} (€)</Label>
              <Input id={`price-${item}`} inputMode="decimal" value={vals[item] ?? ''} onChange={(e) => setVals({ ...vals, [item]: e.target.value })} />
            </div>
            <Button variant="outline" className="h-11" onClick={() => save(item)}>Übernehmen</Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function EmployeesCard() {
  const { data, loading, reload } = useQuery(() => supabase.from('employees').select('id, first_name, last_name, active').returns<Employee[]>())
  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || compareNames(a, b)), [data])

  async function toggle(e: Employee) {
    const { error } = await supabase.from('employees').update({ active: !e.active }).eq('id', e.id)
    if (error) return toast.error(error.message)
    toast.success(`${fullName(e)} ${e.active ? 'deaktiviert' : 'aktiviert'}`)
    reload()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mitarbeiter</CardTitle>
        <CardDescription>Ausgeschiedene deaktivieren statt löschen – ihre Buchungen bleiben erhalten. Neue legst du unten auf der Liste an.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {loading && <Skeleton className="h-12" />}
        {sorted.map((e) => (
          <div key={e.id} className="flex items-center gap-2 rounded-lg border p-2 pl-3">
            <Link to={`/mitarbeiter/${e.id}`} className={`flex-1 truncate text-sm ${e.active ? '' : 'text-muted-foreground line-through'}`}>
              {fullName(e)}
            </Link>
            <Button size="sm" variant={e.active ? 'ghost' : 'secondary'} onClick={() => toggle(e)}>
              {e.active ? 'Deaktivieren' : 'Aktivieren'}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function ImportCard() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const rows = useMemo(() => parseNameList(text), [text])
  const valid = rows.filter((r) => !r.error)

  async function loadFile(file: File) {
    setText(await file.text())
  }

  async function runImport() {
    const { data: existing } = await supabase.from('employees').select('first_name, last_name').returns<Employee[]>()
    const known = new Set((existing ?? []).map((e) => fullName(e).toLowerCase()))
    setBusy(true)
    let added = 0
    const skipped: string[] = []
    for (const r of valid as ImportRow[]) {
      const name = fullName(r)
      if (known.has(name.toLowerCase())) {
        skipped.push(name)
        continue
      }
      const { data, error } = await supabase.from('employees').insert({ first_name: r.first_name, last_name: r.last_name }).select('id').single<{ id: string }>()
      if (error || !data) {
        toast.error(`${name}: ${error?.message}`)
        continue
      }
      if (r.balance_cents) {
        await supabase.from('bookings').insert({ employee_id: data.id, type: 'uebertrag', amount_cents: r.balance_cents, note: 'Übertrag Papierliste' })
      }
      known.add(name.toLowerCase())
      added++
    }
    setBusy(false)
    toast.success(`${added} Mitarbeiter importiert${skipped.length ? `, ${skipped.length} schon vorhanden (übersprungen)` : ''}`)
    if (added) setText('')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Namensliste importieren</CardTitle>
        <CardDescription>
          Eine Zeile pro Person: <code>Vorname;Nachname;Stand</code> – der Stand ist optional (z. B. <code>-3,50</code> für Schulden,{' '}
          <code>2,00</code> für Guthaben) und wird als Übertrag von der Papierliste gebucht. Excel: „Speichern unter → CSV (Trennzeichen-getrennt)“.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <textarea
          className="min-h-32 w-full rounded-md border border-input bg-card p-3 font-mono text-sm"
          placeholder={'Marcel;Aigner;-3,50\nStefan;Bauer;2,00\nAnna Zeller'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-primary">
          <Upload className="size-4" /> CSV-Datei wählen
          <input type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
        </label>
        {rows.length > 0 && (
          <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm">
            {rows.map((r, i) => (
              <li key={i} className="flex justify-between gap-2 px-3 py-1.5">
                <span className={r.error ? 'text-destructive' : ''}>{fullName(r) || '–'}{r.error && ` · ${r.error}`}</span>
                <span className="tabular">{r.balance_cents ? formatCents(r.balance_cents) : ''}</span>
              </li>
            ))}
          </ul>
        )}
        <Button onClick={runImport} disabled={busy || valid.length === 0}>
          {valid.length ? `${valid.length} Personen importieren` : 'Importieren'}
        </Button>
      </CardContent>
    </Card>
  )
}
