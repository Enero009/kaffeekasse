import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Choice } from '@/components/AmountPicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { parseEuroToCents } from '@/lib/money'
import { CATEGORIES, stockErrorText } from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { Category, Product } from '@/lib/types'

export type ProductDraft = Partial<Omit<Product, 'id' | 'stock'>> & { id?: string }

/** Produkt anlegen (leer oder aus Open Food Facts vorausgefüllt) oder bearbeiten. */
export function ProductDialog({
  draft,
  onClose,
  onSaved,
}: {
  draft: ProductDraft | null
  onClose: () => void
  onSaved: (p: Product) => void
}) {
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [size, setSize] = useState('')
  const [barcode, setBarcode] = useState('')
  const [cat, setCat] = useState<Category>('bohnen')
  const [minStock, setMinStock] = useState(1)
  const [watched, setWatched] = useState(false)
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!draft) return
    setName(draft.name ?? '')
    setBrand(draft.brand ?? '')
    setSize(draft.package_size ?? '')
    setBarcode(draft.barcode ?? '')
    setCat(draft.category ?? 'bohnen')
    setMinStock(draft.min_stock ?? 1)
    setWatched(draft.watched ?? false)
    setPrice(draft.last_price_cents != null ? (draft.last_price_cents / 100).toFixed(2).replace('.', ',') : '')
  }, [draft])

  const editing = Boolean(draft?.id)

  async function save() {
    if (!draft) return
    if (!name.trim()) return toast.error('Bitte einen Namen eingeben.')
    const priceCents = price.trim() ? parseEuroToCents(price) : null
    if (price.trim() && (priceCents === null || priceCents < 0)) return toast.error('Preis ist kein gültiger Betrag.')
    const values = {
      name: name.trim(),
      brand: brand.trim() || null,
      package_size: size.trim() || null,
      barcode: barcode.trim() || null,
      category: cat,
      min_stock: minStock,
      watched,
      image_url: draft.image_url ?? null,
      last_price_cents: priceCents,
    }
    setBusy(true)
    const res = editing
      ? await supabase.from('products').update(values).eq('id', draft.id!).select().single<Product>()
      : await supabase.from('products').insert(values).select().single<Product>()
    setBusy(false)
    if (res.error || !res.data) return toast.error('Speichern fehlgeschlagen: ' + stockErrorText(res.error?.message ?? ''))
    toast.success(editing ? 'Produkt gespeichert' : `${values.name} angelegt`)
    onSaved(res.data)
  }

  async function hide() {
    if (!draft?.id || !window.confirm(`${name} ausblenden? Es verschwindet aus dem Vorrat, der Verlauf bleibt erhalten.`)) return
    const { error } = await supabase.from('products').update({ active: false }).eq('id', draft.id)
    if (error) return toast.error(error.message)
    toast.success('Produkt ausgeblendet')
    onClose()
  }

  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{editing ? 'Produkt bearbeiten' : 'Neues Produkt'}</DialogTitle>
        <div className="flex flex-col gap-4">
          {draft?.image_url && (
            <img src={draft.image_url} alt="" className="mx-auto h-28 rounded-lg bg-white object-contain p-1" />
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Crema ganze Bohne" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="p-brand">Marke</Label>
              <Input id="p-brand" value={brand} onChange={(e) => setBrand(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="p-size">Größe</Label>
              <Input id="p-size" value={size} onChange={(e) => setSize(e.target.value)} placeholder="1 kg" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="p-price">Preis pro Packung (€)</Label>
            <Input id="p-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="optional, z. B. 12,99" />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Kategorie</Label>
            <Choice value={cat} onChange={setCat} cols={4} options={CATEGORIES.map((c) => ({ value: c.value, label: `${c.emoji} ${c.label}` }))} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label>Mindestbestand</Label>
              <p className="text-xs text-muted-foreground">Darunter erscheint „Nachkaufen“.</p>
            </div>
            <Stepper value={minStock} onChange={setMinStock} min={0} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="p-ean">Barcode (EAN)</Label>
            <Input id="p-ean" inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="optional" />
          </div>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={watched} onChange={(e) => setWatched(e.target.checked)} />
            Auf die Merkliste für Angebote setzen
          </label>
          <Button size="lg" onClick={save} disabled={busy}>{editing ? 'Speichern' : 'Anlegen'}</Button>
          {editing && <Button variant="ghost" onClick={hide}>Produkt ausblenden</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function Stepper({ value, onChange, min = 1, max = 99 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="icon" className="size-11" onClick={() => onChange(Math.max(min, value - 1))} aria-label="weniger">
        <Minus />
      </Button>
      <span className="tabular w-8 text-center text-lg font-semibold">{value}</span>
      <Button type="button" variant="outline" size="icon" className="size-11" onClick={() => onChange(Math.min(max, value + 1))} aria-label="mehr">
        <Plus />
      </Button>
    </div>
  )
}
