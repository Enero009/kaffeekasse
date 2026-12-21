import { useState } from 'react'
import { CheckCircle2, Download, RefreshCw, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { JobWarnings } from '@/components/JobWarnings'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { csvEuro, downloadCsv } from '@/lib/export'
import { BOOKING_LABELS, formatDateTime, occasion } from '@/lib/labels'
import { compareNames, fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { Booking, Job } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'

const JOB_LABELS: Record<Job['name'], { title: string; when: string }> = {
  angebote: { title: 'Angebote abrufen', when: 'jeden Montag früh' },
  wachhalten: { title: 'Datenbank wachhalten', when: 'jeden Donnerstag früh' },
}

/** Status der automatischen Abläufe + Knopf zum Testen der Server-Verbindung. */
export function AutomationCard() {
  const jobs = useQuery(() => supabase.from('jobs').select('*').order('name').returns<Job[]>())
  const [busy, setBusy] = useState(false)

  async function check() {
    setBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/.netlify/functions/pruefen', {
        method: 'POST',
        headers: { authorization: `Bearer ${data.session?.access_token ?? ''}` },
      })
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (res.ok && body?.ok) toast.success('Verbindung klappt – Server erreicht die Datenbank.')
      else toast.error('Prüfung fehlgeschlagen: ' + (body?.error ?? `Fehler ${res.status}`), { duration: 10_000 })
    } catch (e) {
      toast.error('Server nicht erreichbar: ' + (e instanceof Error ? e.message : String(e)))
    }
    setBusy(false)
    void jobs.reload()
  }

  return (
    <Card id="automatik">
      <CardHeader>
        <CardTitle>Automatik</CardTitle>
        <CardDescription>Läuft von selbst auf dem Server. Wenn etwas nicht klappt, erscheint ein roter Hinweis.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <JobWarnings link={false} />
        {(jobs.data ?? []).map((j) => {
          const ok = j.last_ok_at && !j.last_error
          return (
            <div key={j.name} className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              {ok ? <CheckCircle2 className="size-5 shrink-0 text-primary" /> : <XCircle className="size-5 shrink-0 text-muted-foreground" />}
              <div className="min-w-0">
                <div className="font-medium">
                  {JOB_LABELS[j.name].title} <span className="font-normal text-muted-foreground">({JOB_LABELS[j.name].when})</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {j.last_ok_at ? `Zuletzt erfolgreich: ${formatDateTime(j.last_ok_at)}` : 'Noch nie gelaufen'}
                  {j.name === 'angebote' && j.last_count !== null ? ` · ${j.last_count} Angebote` : ''}
                </div>
                {j.last_error && <div className="mt-1 text-xs text-destructive">Letzter Fehler: {j.last_error}</div>}
              </div>
            </div>
          )
        })}
        <Button variant="outline" onClick={check} disabled={busy}>
          <RefreshCw className={busy ? 'animate-spin' : ''} /> Verbindung prüfen
        </Button>
      </CardContent>
    </Card>
  )
}

/** Alle Zeilen holen (Supabase liefert höchstens 1000 pro Abruf). */
async function fetchAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

const p2 = (n: number) => String(n).padStart(2, '0')
const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`
}
const dateDe = (iso: string) => {
  const d = new Date(iso)
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`
}
const timeDe = (iso: string) => {
  const d = new Date(iso)
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`
}

type Purchase = { created_at: string; delta: number; reason: string; price_cents: number | null; reversed_at: string | null; products: { name: string } | null }
type RoundRow = {
  day: string
  occasion: Booking['occasion']
  note: string | null
  amount_cents: number
  paid_cash: boolean
  reversed_at: string | null
  employees: { first_name: string; last_name: string } | null
}

/** CSV-Dateien für den Monatsabschluss (öffnen mit Excel, Numbers oder Google Tabellen). */
export function ExportCard() {
  const [month, setMonth] = useState(thisMonth())
  const [busy, setBusy] = useState<string | null>(null)

  const range = () => {
    const [y, m] = month.split('-').map(Number)
    return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString(), fromDay: `${month}-01`, toDay: `${y + (m === 12 ? 1 : 0)}-${p2((m % 12) + 1)}-01` }
  }

  async function run(name: string, fn: () => Promise<void>) {
    setBusy(name)
    try {
      await fn()
    } catch (e) {
      toast.error('Export fehlgeschlagen: ' + (e instanceof Error ? e.message : String(e)))
    }
    setBusy(null)
  }

  const balances = () =>
    run('guthaben', async () => {
      const rows = await fetchAll<{ first_name: string; last_name: string; active: boolean; balance_cents: number }>((a, b) =>
        supabase.from('employee_balances').select('first_name, last_name, active, balance_cents').range(a, b).returns<{ first_name: string; last_name: string; active: boolean; balance_cents: number }[]>(),
      )
      rows.sort((a, b) => compareNames(a, b))
      downloadCsv(`kaffeekasse-guthaben-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Name', 'Guthaben (€)', 'Aktiv'],
        ...rows.map((r) => [fullName(r), csvEuro(r.balance_cents), r.active ? 'ja' : 'nein']),
      ])
    })

  const bookings = () =>
    run('buchungen', async () => {
      const { from, to } = range()
      const rows = await fetchAll<Booking>((a, b) =>
        supabase
          .from('bookings')
          .select('*, employees(first_name, last_name)')
          .gte('created_at', from)
          .lt('created_at', to)
          .order('created_at')
          .range(a, b)
          .returns<Booking[]>(),
      )
      downloadCsv(`kaffeekasse-buchungen-${month}.csv`, [
        ['Datum', 'Uhrzeit', 'Name', 'Art', 'Anzahl', 'Betrag (€)', 'Notiz', 'Storniert'],
        ...rows.map((r) => [
          dateDe(r.created_at),
          timeDe(r.created_at),
          r.employees ? fullName(r.employees) : '',
          BOOKING_LABELS[r.type].label + (r.occasion ? ` (${occasion(r.occasion).label})` : ''),
          r.quantity,
          csvEuro(r.amount_cents),
          r.note ?? '',
          r.reversed_at ? 'ja' : '',
        ]),
      ])
    })

  const purchases = () =>
    run('einkaeufe', async () => {
      const { from, to } = range()
      const rows = await fetchAll<Purchase>((a, b) =>
        supabase
          .from('stock_movements')
          .select('created_at, delta, reason, price_cents, reversed_at, products(name)')
          .gte('created_at', from)
          .lt('created_at', to)
          .order('created_at')
          .range(a, b)
          .returns<Purchase[]>(),
      )
      const reasons: Record<string, string> = { einkauf: 'Einkauf', verbrauch: 'Aufgebraucht', korrektur: 'Korrektur' }
      downloadCsv(`kaffeekasse-vorrat-${month}.csv`, [
        ['Datum', 'Produkt', 'Packungen', 'Art', 'Aus der Kasse (€)', 'Storniert'],
        ...rows.map((r) => [dateDe(r.created_at), r.products?.name ?? '', r.delta, reasons[r.reason] ?? r.reason, csvEuro(r.price_cents), r.reversed_at ? 'ja' : '']),
      ])
    })

  const rounds = () =>
    run('runden', async () => {
      const { fromDay, toDay } = range()
      const rows = await fetchAll<RoundRow>((a, b) =>
        supabase
          .from('rounds')
          .select('day, occasion, note, amount_cents, paid_cash, reversed_at, employees(first_name, last_name)')
          .gte('day', fromDay)
          .lt('day', toDay)
          .order('day')
          .range(a, b)
          .returns<RoundRow[]>(),
      )
      downloadCsv(`kaffeekasse-runden-${month}.csv`, [
        ['Datum', 'Wer', 'Anlass', 'Betrag (€)', 'Bezahlt', 'Notiz', 'Storniert'],
        ...rows.map((r) => [
          dateDe(`${r.day}T12:00:00`),
          r.employees ? fullName(r.employees) : '',
          occasion(r.occasion).label,
          csvEuro(r.amount_cents),
          r.paid_cash ? 'bar' : 'vom Guthaben',
          r.note ?? '',
          r.reversed_at ? 'ja' : '',
        ]),
      ])
    })

  const btn = (key: string, label: string, onClick: () => void) => (
    <Button variant="outline" className="justify-start" onClick={onClick} disabled={busy !== null}>
      <Download className={busy === key ? 'animate-pulse' : ''} /> {label}
    </Button>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Export (CSV)</CardTitle>
        <CardDescription>Für den Monatsabschluss. Die Dateien lassen sich mit Excel, Numbers oder Google Tabellen öffnen.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {btn('guthaben', 'Guthaben aller Mitarbeiter (heute)', balances)}
        <div className="flex flex-col gap-2">
          <Label htmlFor="export-month">Monat</Label>
          <Input id="export-month" type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} />
        </div>
        {btn('buchungen', 'Buchungen des Monats', bookings)}
        {btn('einkaeufe', 'Vorrat & Einkäufe des Monats', purchases)}
        {btn('runden', 'Runden („Kaffee ausgeben“) des Monats', rounds)}
      </CardContent>
    </Card>
  )
}
