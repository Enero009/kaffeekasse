import { useState } from 'react'
import { toast } from 'sonner'
import { AmountPicker, Choice } from '@/components/AmountPicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { OCCASIONS } from '@/lib/labels'
import { formatCents, parseEuroToCents } from '@/lib/money'
import { supabase } from '@/lib/supabase'
import type { Occasion } from '@/lib/types'

export type MoneyKind = 'einzahlung' | 'spende' | 'korrektur' | 'uebertrag'

const TITLES: Record<MoneyKind, string> = {
  einzahlung: 'Einzahlung',
  spende: 'Spende',
  korrektur: 'Korrektur',
  uebertrag: 'Übertrag von der Papierliste',
}

export function MoneyDialog({
  kind,
  onClose,
  employee,
  onDone,
}: {
  kind: MoneyKind | null
  onClose: () => void
  employee: { id: string; first_name: string }
  onDone: () => void
}) {
  const [amount, setAmount] = useState('')
  const [sign, setSign] = useState<'plus' | 'minus'>('minus')
  const [occ, setOcc] = useState<Occasion>('geburtstag')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const signed = kind === 'korrektur' || kind === 'uebertrag'

  function reset() {
    setAmount('')
    setNote('')
    setSign('minus')
  }

  async function submit() {
    if (!kind) return
    const cents = parseEuroToCents(amount)
    if (cents === null || cents <= 0) return toast.error('Bitte einen gültigen Betrag eingeben.')
    if (kind === 'korrektur' && !note.trim()) return toast.error('Bitte kurz den Grund der Korrektur angeben.')
    const amount_cents = signed && sign === 'minus' ? -cents : cents
    setBusy(true)
    const { error } = await supabase.from('bookings').insert({
      employee_id: employee.id,
      type: kind,
      amount_cents,
      occasion: kind === 'spende' ? occ : null,
      note: note.trim() || null,
    })
    setBusy(false)
    if (error) return toast.error('Buchung fehlgeschlagen: ' + error.message)
    toast.success(`${TITLES[kind]} für ${employee.first_name}: ${formatCents(amount_cents)}`)
    reset()
    onClose()
    onDone()
  }

  return (
    <Dialog open={kind !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>
          {kind && TITLES[kind]} · {employee.first_name}
        </DialogTitle>
        <div className="flex flex-col gap-4">
          {signed && (
            <Choice
              value={sign}
              onChange={setSign}
              options={[
                { value: 'minus', label: '➖ Schulden' },
                { value: 'plus', label: '➕ Guthaben' },
              ]}
            />
          )}
          {kind === 'spende' && (
            <div className="flex flex-col gap-2">
              <Label>Anlass</Label>
              <Choice value={occ} onChange={setOcc} cols={4} options={OCCASIONS.map((o) => ({ value: o.value, label: `${o.emoji} ${o.label}` }))} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label>Betrag</Label>
            <AmountPicker value={amount} onChange={setAmount} quick={signed ? [1, 2, 5] : [5, 10, 20]} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="note">Notiz{kind === 'korrektur' ? '' : ' (optional)'}</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {kind === 'spende' && (
            <p className="text-xs text-muted-foreground">Eine Spende geht in die Kasse und zählt nicht zum Guthaben.</p>
          )}
          <Button size="lg" onClick={submit} disabled={busy}>Buchen</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
