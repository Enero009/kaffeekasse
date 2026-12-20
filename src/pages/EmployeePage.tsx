import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ClipboardList, Gift, HandCoins, History, Pencil, UserMinus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly } from '@/auth/AuthProvider'
import { BookingList } from '@/components/BookingList'
import { MoneyDialog, type MoneyKind } from '@/components/MoneyDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCents } from '@/lib/money'
import { fullName } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { Booking, EmployeeBalance } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

export function EmployeePage() {
  const { id = '' } = useParams()
  const emp = useQuery(() => supabase.from('employee_balances').select('*').eq('employee_id', id).maybeSingle<EmployeeBalance>(), [id])
  const bookings = useQuery(
    () => supabase.from('bookings').select('*').eq('employee_id', id).order('created_at', { ascending: false }).limit(300).returns<Booking[]>(),
    [id],
  )
  const [kind, setKind] = useState<MoneyKind | null>(null)
  const [editOpen, setEditOpen] = useState(false)

  const reload = () => {
    void emp.reload()
    void bookings.reload()
  }

  if (emp.loading) return <Skeleton className="h-40" />
  const e = emp.data
  if (!e) return <EmptyState icon={<History />} title="Mitarbeiter nicht gefunden" />

  async function toggleActive() {
    if (!e) return
    if (e.active && !window.confirm(`${fullName(e)} deaktivieren? Die Person verschwindet aus der Liste, ihre Buchungen bleiben erhalten.`)) return
    const { error } = await supabase.from('employees').update({ active: !e.active }).eq('id', e.employee_id)
    if (error) return toast.error(error.message)
    toast.success(e.active ? 'Deaktiviert' : 'Wieder aktiviert')
    reload()
  }

  const negative = e.balance_cents < 0
  return (
    <div className="flex flex-col gap-4">
      <Link to="/" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" /> Zurück zur Liste
      </Link>

      <Card className={cn(negative && 'border-destructive/30 bg-negative-bg')}>
        <CardContent className="flex flex-col gap-1 p-5">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold">{fullName(e)}</h1>
            {!e.active && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">inaktiv</span>}
          </div>
          <div className="text-sm text-muted-foreground">Guthaben</div>
          <div className={cn('tabular text-3xl font-bold', negative && 'text-destructive')}>{formatCents(e.balance_cents)}</div>
        </CardContent>
      </Card>

      <AdminOnly>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={() => setKind('einzahlung')}><HandCoins /> Einzahlung</Button>
          <Button size="lg" variant="secondary" onClick={() => setKind('spende')}><Gift /> Spende</Button>
          <Button variant="outline" onClick={() => setKind('korrektur')}><Pencil /> Korrektur</Button>
          <Button variant="outline" onClick={() => setKind('uebertrag')}><ClipboardList /> Übertrag Papier</Button>
          <Button variant="ghost" onClick={() => setEditOpen(true)}><Pencil /> Name ändern</Button>
          <Button variant="ghost" onClick={toggleActive}>
            {e.active ? <><UserMinus /> Deaktivieren</> : <><UserPlus /> Aktivieren</>}
          </Button>
        </div>
        <MoneyDialog kind={kind} onClose={() => setKind(null)} employee={{ id: e.employee_id, first_name: e.first_name }} onDone={reload} />
        <EditNameDialog open={editOpen} onOpenChange={setEditOpen} employee={e} onDone={reload} />
      </AdminOnly>

      <h2 className="font-semibold">Verlauf</h2>
      {bookings.loading ? (
        <Skeleton className="h-40" />
      ) : bookings.data?.length ? (
        <BookingList bookings={bookings.data} onChange={reload} />
      ) : (
        <EmptyState icon={<History />} title="Noch keine Buchungen" />
      )}
    </div>
  )
}

function EditNameDialog({ open, onOpenChange, employee, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; employee: EmployeeBalance; onDone: () => void }) {
  const [first, setFirst] = useState(employee.first_name)
  const [last, setLast] = useState(employee.last_name)

  async function save() {
    const { error } = await supabase.from('employees').update({ first_name: first.trim(), last_name: last.trim() }).eq('id', employee.employee_id)
    if (error) return toast.error(error.message)
    toast.success('Name gespeichert')
    onOpenChange(false)
    onDone()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Name ändern</DialogTitle>
        <div className="flex flex-col gap-3">
          <Label htmlFor="fn">Vorname</Label>
          <Input id="fn" value={first} onChange={(e) => setFirst(e.target.value)} />
          <Label htmlFor="ln">Nachname</Label>
          <Input id="ln" value={last} onChange={(e) => setLast(e.target.value)} />
          <Button size="lg" onClick={save} disabled={!first.trim()}>Speichern</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
