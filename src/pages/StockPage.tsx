import { useMemo, useState } from 'react'
import { ChevronDown, Clock, Loader2, Minus, Package, Plus, ScanBarcode, Undo2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly, useAuth } from '@/auth/AuthProvider'
import { ProductDialog, type ProductDraft } from '@/components/ProductDialog'
import { ScanDialog } from '@/components/ScanDialog'
import { StockDialog } from '@/components/StockDialog'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { lookupBarcode } from '@/lib/openfoodfacts'
import { CATEGORIES, category, packs, stockErrorText, stockStatus } from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { Product, StockMovement } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

export function StockPage() {
  const { isAdmin } = useAuth()
  const products = useQuery(() => supabase.from('products').select('*').eq('active', true).order('name').returns<Product[]>())
  const movements = useQuery(() =>
    supabase.from('stock_movements').select('*, products(name)').order('created_at', { ascending: false }).limit(200).returns<StockMovement[]>(),
  )
  const cash = useQuery(() => supabase.from('cash_balance').select('cash_cents').maybeSingle<{ cash_cents: number }>())
  const [showAll, setShowAll] = useState(false)

  const [scanOpen, setScanOpen] = useState(false)
  const [looking, setLooking] = useState(false)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [selected, setSelected] = useState<{ product: Product; purchase: boolean } | null>(null)

  const reload = () => {
    void products.reload()
    void movements.reload()
    void cash.reload()
  }

  const grouped = useMemo(
    () => CATEGORIES.map((c) => ({ ...c, items: (products.data ?? []).filter((p) => p.category === c.value) })).filter((g) => g.items.length),
    [products.data],
  )
  const low = (products.data ?? []).filter((p) => stockStatus(p) !== 'ok')
  // Letzte Änderung am Vorrat: neueste Lagerbuchung oder neuestes Storno
  const lastChange = useMemo(() => {
    let last = ''
    for (const m of movements.data ?? []) for (const t of [m.created_at, m.reversed_at]) if (t && t > last) last = t
    return last || null
  }, [movements.data])

  async function onCode(code: string) {
    setScanOpen(false)
    // 1. Schon im Vorrat (auch ausgeblendete)?
    const { data: known } = await supabase.from('products').select('*').eq('barcode', code).maybeSingle<Product>()
    if (known) {
      if (!known.active) {
        const { error } = await supabase.from('products').update({ active: true }).eq('id', known.id)
        if (error) return toast.error(error.message)
        known.active = true
        reload()
      }
      setSelected({ product: known, purchase: false })
      return
    }
    // 2. Unbekannt → Open Food Facts
    setLooking(true)
    const off = await lookupBarcode(code)
    setLooking(false)
    if (off) toast.success('Produkt gefunden – bitte kurz prüfen')
    else toast('Nicht in Open Food Facts gefunden – bitte von Hand ausfüllen')
    setDraft({ barcode: code, ...(off ?? {}) })
  }

  async function quick(p: Product, delta: 1 | -1) {
    // Plus = Einkauf → Fenster mit Preis und „Aus der Kasse / Privat“, damit der Kassenstand stimmt
    if (delta > 0) return setSelected({ product: p, purchase: true })
    const { data, error } = await supabase
      .from('stock_movements')
      .insert({ product_id: p.id, delta, reason: 'verbrauch' })
      .select('id')
      .single<{ id: string }>()
    if (error || !data) return toast.error(stockErrorText(error?.message ?? ''))
    reload()
    toast(`${p.name}: −1`, {
      duration: 5000,
      action: { label: 'Rückgängig', onClick: () => reverse(data.id, false) },
    })
  }

  async function reverse(id: string, ask = true) {
    if (ask && !window.confirm('Diese Lagerbuchung stornieren? Bestand und ggf. Kassenstand werden zurückgerechnet.')) return
    const { error } = await supabase.from('stock_movements').update({ reversed_at: new Date().toISOString() }).eq('id', id)
    if (error) return toast.error(stockErrorText(error.message))
    toast.success('Storniert')
    reload()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">Vorrat</h1>
        <AdminOnly>
          <Button variant="outline" className="ml-auto" onClick={() => setDraft({})}>
            <Plus /> Produkt
          </Button>
          <Button onClick={() => setScanOpen(true)} disabled={looking}>
            {looking ? <Loader2 className="animate-spin" /> : <ScanBarcode />} Scannen
          </Button>
        </AdminOnly>
      </div>

      {cash.data && (
        <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <Wallet className="size-5 text-primary" />
          <span className="text-sm text-muted-foreground">Kassenstand</span>
          <span className="tabular ml-auto text-lg font-semibold">{formatCents(cash.data.cash_cents, { sign: false })}</span>
        </div>
      )}
      {lastChange && (
        <p className="-mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="size-3.5" /> Letzter Stand: {formatDateTime(lastChange)} Uhr
        </p>
      )}

      {low.length > 0 && (
        <div className="rounded-xl border border-orange-400/50 bg-orange-100 px-4 py-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
          <span className="font-semibold">Nachkaufen:</span> {low.map((p) => p.name).join(', ')}
        </div>
      )}

      {products.loading ? (
        <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : grouped.length === 0 ? (
        <EmptyState icon={<Package />} title="Noch keine Produkte">
          {isAdmin ? 'Tippe auf „Scannen“ und halte die Kamera auf den Barcode einer Packung – oder lege ein Produkt von Hand an.' : 'Ein Admin trägt den Vorrat ein.'}
        </EmptyState>
      ) : (
        grouped.map((g) => (
          <section key={g.value} className="flex flex-col gap-2">
            <h2 className="font-semibold">{g.emoji} {g.label}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {g.items.map((p) => (
                <ProductCard
                  key={p.id}
                  p={p}
                  admin={isAdmin}
                  onOpen={() => setSelected({ product: p, purchase: false })}
                  onQuick={(d) => quick(p, d)}
                />
              ))}
            </div>
          </section>
        ))
      )}

      {(movements.data?.length ?? 0) > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Letzte Lagerbuchungen</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {movements.data!.slice(0, showAll ? undefined : 5).map((m) => {
              const reversed = m.reversed_at !== null
              return (
                <li key={m.id} className={cn('flex items-center gap-3 px-3 py-2.5 text-sm', reversed && 'opacity-55')}>
                  <span className={cn('tabular w-10 shrink-0 font-semibold', m.delta < 0 ? 'text-destructive' : 'text-primary', reversed && 'line-through')}>
                    {m.delta > 0 ? `+${m.delta}` : `−${-m.delta}`}
                  </span>
                  <div className={cn('min-w-0 flex-1', reversed && 'line-through')}>
                    <div className="truncate font-medium">{m.products?.name ?? 'Produkt'}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {formatDateTime(m.created_at)} · {m.reason === 'einkauf' ? 'Einkauf' : m.reason === 'verbrauch' ? 'Aufgebraucht' : 'Korrektur'}
                      {m.price_cents ? ` · ${formatCents(m.price_cents, { sign: false })} aus der Kasse` : m.reason === 'einkauf' ? ' · privat' : ''}
                    </div>
                  </div>
                  {isAdmin && !reversed && (
                    <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={() => reverse(m.id)} aria-label="Stornieren">
                      <Undo2 />
                    </Button>
                  )}
                  {reversed && <span className="text-xs text-muted-foreground">storniert</span>}
                </li>
              )
            })}
          </ul>
          {movements.data!.length > 5 && (
            <Button variant="outline" onClick={() => setShowAll((v) => !v)}>
              <ChevronDown className={cn('transition-transform', showAll && 'rotate-180')} />
              {showAll ? 'Weniger anzeigen' : `Mehr anzeigen (${movements.data!.length - 5} weitere)`}
            </Button>
          )}
        </section>
      )}

      <AdminOnly>
        <ScanDialog
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          onCode={onCode}
          onManual={() => {
            setScanOpen(false)
            setDraft({})
          }}
        />
        <ProductDialog
          draft={draft}
          onClose={() => {
            setDraft(null)
            reload()
          }}
          onSaved={(p) => {
            const isNew = !draft?.id
            setDraft(null)
            reload()
            // Neues Produkt → gleich Einkauf erfassen
            if (isNew) setSelected({ product: p, purchase: true })
          }}
        />
        <StockDialog
          key={selected ? `${selected.product.id}-${selected.purchase}` : 'none'}
          product={selected?.product ?? null}
          startWithPurchase={selected?.purchase}
          onClose={() => setSelected(null)}
          onDone={reload}
          onEdit={(p) => {
            setSelected(null)
            setDraft(p)
          }}
        />
      </AdminOnly>
    </div>
  )
}

function ProductCard({ p, admin, onOpen, onQuick }: { p: Product; admin: boolean; onOpen: () => void; onQuick: (d: 1 | -1) => void }) {
  const status = stockStatus(p)
  const max = Math.max(p.min_stock * 3, p.stock, 1)
  const pct = Math.round((Math.min(p.stock, max) / max) * 100)
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-card p-3',
        status === 'nachkaufen' && 'border-orange-400/60',
        status === 'leer' && 'border-destructive/50 bg-negative-bg',
      )}
    >
      <button type="button" className="flex items-center gap-3 text-left" onClick={admin ? onOpen : undefined} disabled={!admin}>
        {p.image_url ? (
          <img src={p.image_url} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg bg-white object-contain p-1" />
        ) : (
          <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-2xl">{category(p.category).emoji}</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-tight">{p.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {[p.brand, p.package_size, p.last_price_cents != null ? `${formatCents(p.last_price_cents, { sign: false })}/Packung` : null]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <div className="mt-1 text-sm">
            <span className="tabular font-semibold">{packs(p.stock)}</span>
            {status === 'leer' && <span className="ml-2 font-medium text-destructive">Leer – nachkaufen!</span>}
            {status === 'nachkaufen' && <span className="ml-2 font-medium text-orange-600 dark:text-orange-400">Nachkaufen</span>}
          </div>
        </div>
      </button>
      <div className="flex items-center gap-2">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={p.stock} aria-valuemin={0} aria-valuemax={max} aria-label="Füllstand">
          <div
            className={cn('h-full rounded-full', status === 'ok' ? 'bg-primary' : status === 'nachkaufen' ? 'bg-orange-500' : 'bg-destructive')}
            style={{ width: `${pct}%` }}
          />
        </div>
        {admin && (
          <>
            <Button variant="outline" size="icon" className="size-11" onClick={() => onQuick(-1)} disabled={p.stock <= 0} aria-label={`${p.name} −1`}>
              <Minus />
            </Button>
            <Button variant="outline" size="icon" className="size-11" onClick={() => onQuick(1)} aria-label={`${p.name} +1`}>
              <Plus />
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
