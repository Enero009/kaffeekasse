import { useState } from 'react'
import { toast } from 'sonner'
import { Choice } from '@/components/AmountPicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { OCCASIONS } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { fullName } from '@/lib/names'
import { todayISO } from '@/lib/period'
import { supabase } from '@/lib/supabase'
import type { EmployeeBalance, Occasion } from '@/lib/types'

export function RoundDialog({
  open,
  onOpenChange,
  employees,
  amountCents,
  onDone,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  employees: EmployeeBalance[]
  amountCents: number
  onDone: () => void
}) {
  const [sponsor, setSponsor] = useState('')
  const [occ, setOcc] = useState<Occasion>('geburtstag')
  const [note, setNote] = useState('')
  const [day, setDay] = useState(todayISO())
  const [pay, setPay] = useState<'bar' | 'guthaben'>('bar')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!sponsor) return toast.error('Bitte auswählen, wer ausgibt.')
    setBusy(true)
    const { error } = await supabase.rpc('create_round', {
      p_sponsor_id: sponsor,
      p_occasion: occ,
      p_paid_cash: pay === 'bar',
      p_note: note,
      p_day: day,
    })
    setBusy(false)
    if (error) {
      if (error.code === '23505') return toast.error('Für diesen Tag gibt es schon eine Runde.')
      return toast.error('Runde konnte nicht angelegt werden: ' + error.message)
    }
    const name = employees.find((e) => e.employee_id === sponsor)?.first_name
    toast.success(`☕ ${name} gibt Kaffee aus – danke!`)
    setSponsor('')
    setNote('')
    onOpenChange(false)
    onDone()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Kaffee ausgeben</DialogTitle>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="sponsor">Wer gibt aus?</Label>
            <select
              id="sponsor"
              value={sponsor}
              onChange={(e) => setSponsor(e.target.value)}
              className="h-11 rounded-md border border-input bg-card px-3 text-base"
            >
              <option value="">Bitte wählen …</option>
              {employees.map((e) => (
                <option key={e.employee_id} value={e.employee_id}>{fullName(e)}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Anlass</Label>
            <Choice value={occ} onChange={setOcc} cols={4} options={OCCASIONS.map((o) => ({ value: o.value, label: `${o.emoji} ${o.label}` }))} />
            <Input placeholder="Notiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="day">Datum</Label>
            <Input id="day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Bezahlung ({formatCents(amountCents, { sign: false })})</Label>
            <Choice
              value={pay}
              onChange={setPay}
              options={[
                { value: 'bar', label: '💶 Bar bezahlt' },
                { value: 'guthaben', label: '➖ Vom Guthaben' },
              ]}
            />
            <p className="text-xs text-muted-foreground">
              {pay === 'bar' ? 'Kassenstand steigt, Guthaben bleibt gleich.' : 'Wird vom Guthaben der Person abgebucht.'} An diesem
              Tag ist Kaffee und Tee für alle frei – es werden keine Striche gemacht. Schon gemachte Striche bleiben bestehen.
            </p>
          </div>
          <Button size="lg" onClick={submit} disabled={busy}>Runde starten</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
