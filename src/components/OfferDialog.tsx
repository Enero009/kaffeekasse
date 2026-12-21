import { useState } from 'react'
import { toast } from 'sonner'
import { Choice } from '@/components/AmountPicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { parseEuroToCents } from '@/lib/money'
import { OFFER_CATEGORIES } from '@/lib/offers'
import { supabase } from '@/lib/supabase'
import type { OfferCategory } from '@/lib/types'
import { todayISO } from '@/lib/period'

const RETAILERS = ['REWE', 'EDEKA', 'Kaufland', 'Lidl', 'Netto']

/** Admin trägt ein Angebot selbst ein, z. B. nach einem Blick in den Prospekt. */
export function OfferDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [retailer, setRetailer] = useState('')
  const [title, setTitle] = useState('')
  const [cat, setCat] = useState<OfferCategory>('bohnen')
  const [price, setPrice] = useState('')
  const [oldPrice, setOldPrice] = useState('')
  const [from, setFrom] = useState(todayISO())
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)

  function reset() {
    setRetailer('')
    setTitle('')
    setCat('bohnen')
    setPrice('')
    setOldPrice('')
    setFrom(todayISO())
    setTo('')
  }

  async function save() {
    const price_cents = parseEuroToCents(price)
    const old_price_cents = oldPrice.trim() ? parseEuroToCents(oldPrice) : null
    if (!retailer.trim()) return toast.error('Bitte den Markt angeben.')
    if (!title.trim()) return toast.error('Bitte das Produkt angeben.')
    if (price_cents === null || price_cents < 0) return toast.error('Bitte einen gültigen Preis eingeben.')
    if (oldPrice.trim() && (old_price_cents === null || old_price_cents < 0)) return toast.error('Alter Preis ist kein gültiger Betrag.')
    if (from && to && to < from) return toast.error('„Gültig bis“ liegt vor „gültig ab“.')
    setBusy(true)
    const { error } = await supabase.from('offers').insert({
      retailer: retailer.trim(),
      title: title.trim(),
      category: cat,
      price_cents,
      old_price_cents,
      valid_from: from || null,
      valid_to: to || null,
    })
    setBusy(false)
    if (error) return toast.error('Speichern fehlgeschlagen: ' + error.message)
    toast.success('Angebot eingetragen')
    reset()
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Angebot eintragen</DialogTitle>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="o-retailer">Markt</Label>
            <div className="flex flex-wrap gap-2">
              {RETAILERS.map((r) => (
                <Button key={r} type="button" size="sm" variant={retailer === r ? 'default' : 'outline'} onClick={() => setRetailer(r)}>
                  {r}
                </Button>
              ))}
            </div>
            <Input id="o-retailer" value={retailer} onChange={(e) => setRetailer(e.target.value)} placeholder="oder anderen Markt eintippen" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="o-title">Produkt</Label>
            <Input id="o-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Lavazza Crema e Aroma 1 kg" />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Kategorie</Label>
            <Choice value={cat} onChange={setCat} cols={3} options={OFFER_CATEGORIES.map((c) => ({ value: c.value, label: `${c.emoji} ${c.label}` }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-price">Angebotspreis (€)</Label>
              <Input id="o-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="9,99" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-old">Normalpreis (€)</Label>
              <Input id="o-old" inputMode="decimal" value={oldPrice} onChange={(e) => setOldPrice(e.target.value)} placeholder="optional" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-from">Gültig ab</Label>
              <Input id="o-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="o-to">Gültig bis</Label>
              <Input id="o-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <Button size="lg" onClick={save} disabled={busy}>
            Speichern
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
