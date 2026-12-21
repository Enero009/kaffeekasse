import { useState } from 'react'
import { PackageMinus, PackagePlus, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Choice } from '@/components/AmountPicker'
import { Stepper } from '@/components/ProductDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCents, parseEuroToCents } from '@/lib/money'
import { category, packs, stockErrorText } from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { Product } from '@/lib/types'

/** Nach dem Scan bzw. Antippen einer Karte: „Eingekauft“ oder „Aufgebraucht“. */
export function StockDialog({
  product,
  startWithPurchase = false,
  onClose,
  onDone,
  onEdit,
}: {
  product: Product | null
  startWithPurchase?: boolean
  onClose: () => void
  onDone: () => void
  onEdit: (p: Product) => void
}) {
  const [mode, setMode] = useState<'wahl' | 'einkauf'>(startWithPurchase ? 'einkauf' : 'wahl')
  const [qty, setQty] = useState(1)
  // Preis pro Packung: vorausgefüllt mit dem zuletzt bezahlten Preis
  const [price, setPrice] = useState<string | null>(null)
  const [payer, setPayer] = useState<'kasse' | 'privat'>('kasse')
  const [busy, setBusy] = useState(false)

  const priceText = price ?? (product?.last_price_cents != null ? (product.last_price_cents / 100).toFixed(2).replace('.', ',') : '')
  const unitCents = priceText.trim() ? parseEuroToCents(priceText) : null
  const priceInvalid = priceText.trim() !== '' && (unitCents === null || unitCents < 0)
  const totalCents = unitCents !== null && !priceInvalid ? unitCents * qty : null

  function close() {
    setMode('wahl')
    setQty(1)
    setPrice(null)
    setPayer('kasse')
    onClose()
  }

  async function move(delta: number, reason: 'einkauf' | 'verbrauch', price_cents: number | null) {
    if (!product) return
    setBusy(true)
    const { error } = await supabase.from('stock_movements').insert({ product_id: product.id, delta, reason, price_cents })
    setBusy(false)
    if (error) return toast.error(stockErrorText(error.message))
    toast.success(
      reason === 'einkauf'
        ? `${product.name}: +${delta} eingekauft${price_cents ? ` (${formatCents(price_cents, { sign: false })} aus der Kasse)` : ''}`
        : `${product.name}: 1 aufgebraucht`,
    )
    onDone()
    close()
  }

  async function purchase() {
    if (!product) return
    if (priceInvalid) return toast.error('Preis ist kein gültiger Betrag.')
    if (payer === 'privat' && unitCents !== null && unitCents !== product.last_price_cents) {
      // Privat bezahlt: nichts von der Kasse abziehen, aber den Preis trotzdem merken
      await supabase.from('products').update({ last_price_cents: unitCents }).eq('id', product.id)
    }
    await move(qty, 'einkauf', payer === 'kasse' ? totalCents : null)
  }

  // Beim Öffnen mit startWithPurchase direkt Einkauf zeigen
  const shownMode = startWithPurchase && mode === 'wahl' ? 'einkauf' : mode

  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        {product && (
          <>
            <DialogTitle>{product.name}</DialogTitle>
            <div className="mb-4 flex items-center gap-3">
              {product.image_url ? (
                <img src={product.image_url} alt="" className="size-16 rounded-lg bg-white object-contain p-1" />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-lg bg-muted text-3xl">{category(product.category).emoji}</div>
              )}
              <div className="min-w-0 text-sm">
                <div className="text-muted-foreground">{[product.brand, product.package_size].filter(Boolean).join(' · ') || category(product.category).label}</div>
                <div className="font-semibold">Bestand: {packs(product.stock)}</div>
              </div>
              <Button variant="ghost" size="icon" className="ml-auto shrink-0" onClick={() => onEdit(product)} aria-label="Produkt bearbeiten">
                <Pencil />
              </Button>
            </div>

            {shownMode === 'wahl' ? (
              <div className="grid grid-cols-2 gap-3">
                <Button size="lg" className="h-24 flex-col text-base" onClick={() => setMode('einkauf')}>
                  <PackagePlus className="size-7!" /> Eingekauft
                </Button>
                <Button size="lg" variant="secondary" className="h-24 flex-col text-base" disabled={busy || product.stock <= 0} onClick={() => move(-1, 'verbrauch', null)}>
                  <PackageMinus className="size-7!" /> Aufgebraucht
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <Label>Anzahl Packungen</Label>
                  <Stepper value={qty} onChange={setQty} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="price">Preis pro Packung (€)</Label>
                  <Input
                    id="price"
                    inputMode="decimal"
                    placeholder="z. B. 12,99"
                    value={priceText}
                    onChange={(e) => setPrice(e.target.value)}
                    aria-invalid={priceInvalid || undefined}
                  />
                  {product.last_price_cents != null && price === null && (
                    <p className="text-xs text-muted-foreground">Zuletzt bezahlter Preis – bei Bedarf ändern.</p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Bezahlt</Label>
                  <Choice
                    value={payer}
                    onChange={setPayer}
                    cols={2}
                    options={[
                      { value: 'kasse', label: 'Aus der Kasse' },
                      { value: 'privat', label: 'Privat' },
                    ]}
                  />
                </div>
                <div className="flex items-baseline justify-between rounded-xl bg-muted px-4 py-3">
                  <span className="text-sm text-muted-foreground">
                    {totalCents !== null ? `${qty} × ${formatCents(unitCents!, { sign: false })}` : 'Gesamt'}
                  </span>
                  <span className="tabular text-lg font-semibold">{totalCents !== null ? formatCents(totalCents, { sign: false }) : '–'}</span>
                </div>
                <p className="-mt-2 text-xs text-muted-foreground">
                  {payer === 'kasse'
                    ? totalCents
                      ? 'Dieser Betrag wird vom Kassenstand abgezogen.'
                      : 'Ohne Preis wird nichts von der Kasse abgezogen.'
                    : 'Privat bezahlt – der Kassenstand bleibt gleich.'}
                </p>
                <Button size="lg" onClick={purchase} disabled={busy}>+{qty} einbuchen</Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
