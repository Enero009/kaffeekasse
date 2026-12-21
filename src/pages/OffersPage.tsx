import { useState } from 'react'
import { ExternalLink, Plus, Star, Tag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOnly, useAuth } from '@/auth/AuthProvider'
import { JobWarnings } from '@/components/JobWarnings'
import { OfferDialog } from '@/components/OfferDialog'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime } from '@/lib/labels'
import { formatCents } from '@/lib/money'
import { matchesWatched, OFFER_CATEGORIES, PROSPECT_LINKS, retailerStyle, validity } from '@/lib/offers'
import { todayISO } from '@/lib/period'
import { supabase } from '@/lib/supabase'
import type { Job, Offer, Product } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'
import { cn } from '@/lib/utils'

export function OffersPage() {
  const { isAdmin } = useAuth()
  const today = todayISO()
  const offers = useQuery(
    () =>
      supabase
        .from('offers')
        .select('*')
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .order('price_cents')
        .returns<Offer[]>(),
    [today],
  )
  const watched = useQuery(() => supabase.from('products').select('*').eq('watched', true).eq('active', true).returns<Product[]>())
  const job = useQuery(() => supabase.from('jobs').select('*').eq('name', 'angebote').maybeSingle<Job>())
  const [retailer, setRetailer] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  const all = offers.data ?? []
  const retailers = [...new Set(all.map((o) => o.retailer))].sort((a, b) => a.localeCompare(b, 'de'))
  const shown = retailer ? all.filter((o) => o.retailer === retailer) : all
  const favourites = shown.filter((o) => (watched.data ?? []).some((p) => matchesWatched(o, p)))

  async function remove(o: Offer) {
    if (!window.confirm(`Angebot „${o.title}“ löschen?`)) return
    const { error } = await supabase.from('offers').delete().eq('id', o.id)
    if (error) return toast.error(error.message)
    toast.success('Angebot gelöscht')
    void offers.reload()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Angebote</h1>
          <p className="text-xs text-muted-foreground">
            {job.data?.last_ok_at ? `Zuletzt aktualisiert: ${formatDateTime(job.data.last_ok_at)}` : 'Automatischer Abruf jeden Montag'}
          </p>
        </div>
        <AdminOnly>
          <Button variant="outline" onClick={() => setAddOpen(true)}>
            <Plus /> Angebot
          </Button>
        </AdminOnly>
      </div>

      <JobWarnings />

      {retailers.length > 1 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Chip active={retailer === null} onClick={() => setRetailer(null)}>
            Alle
          </Chip>
          {retailers.map((r) => (
            <Chip key={r} active={retailer === r} onClick={() => setRetailer(r)}>
              {r}
            </Chip>
          ))}
        </div>
      )}

      {offers.loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon={<Tag />} title="Gerade keine Angebote">
          Die Angebote werden jeden Montag automatisch abgerufen.
          {isAdmin && ' Du kannst auch selbst eins eintragen.'} Unten findest du die Prospekte der Märkte.
        </EmptyState>
      ) : (
        <>
          {favourites.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <Star className="size-4 fill-current text-amber-500" /> Eure Sorte im Angebot
              </h2>
              {favourites.map((o) => (
                <OfferCard key={o.id} o={o} today={today} highlight canDelete={isAdmin && o.source === 'manual'} onDelete={() => remove(o)} />
              ))}
            </section>
          )}
          {OFFER_CATEGORIES.map((c) => {
            const list = shown.filter((o) => o.category === c.value)
            if (list.length === 0) return null
            return (
              <section key={c.value} className="flex flex-col gap-2">
                <h2 className="font-semibold">
                  {c.emoji} {c.label}
                </h2>
                {list.map((o) => (
                  <OfferCard key={o.id} o={o} today={today} canDelete={isAdmin && o.source === 'manual'} onDelete={() => remove(o)} />
                ))}
              </section>
            )
          })}
        </>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Prospekte ansehen</h2>
        <div className="grid grid-cols-2 gap-2">
          {PROSPECT_LINKS.map((l) => (
            <a
              key={l.name}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted"
            >
              {l.name} <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
            </a>
          ))}
        </div>
      </section>

      <AdminOnly>
        <OfferDialog
          open={addOpen}
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false)
            void offers.reload()
          }}
        />
      </AdminOnly>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'min-h-9 shrink-0 rounded-full border px-3 text-sm font-medium',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}

function OfferCard({ o, today, highlight, canDelete, onDelete }: { o: Offer; today: string; highlight?: boolean; canDelete: boolean; onDelete: () => void }) {
  const v = validity(o, today)
  return (
    <div className={cn('flex gap-3 rounded-xl border bg-card p-3', highlight && 'border-amber-400 bg-amber-50 dark:bg-amber-950/30')}>
      {o.image_url && <img src={o.image_url} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg bg-white object-contain p-1" />}
      <div className="min-w-0 flex-1">
        <span className={cn('inline-block rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide', retailerStyle(o.retailer))}>{o.retailer}</span>
        <div className="mt-1 font-medium leading-tight">{o.title}</div>
        {o.brand && !o.title.toLowerCase().includes(o.brand.toLowerCase()) && <div className="text-xs text-muted-foreground">{o.brand}</div>}
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="tabular text-lg font-semibold">{formatCents(o.price_cents, { sign: false })}</span>
          {o.old_price_cents !== null && o.old_price_cents > o.price_cents && (
            <span className="tabular text-sm text-muted-foreground line-through">{formatCents(o.old_price_cents, { sign: false })}</span>
          )}
          {v.text && <span className="text-xs text-muted-foreground/70">({v.text})</span>}
        </div>
        {o.unit_price && <div className="text-xs text-muted-foreground">{o.unit_price}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {o.url && (
          <a href={o.url} target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-muted-foreground hover:bg-muted" aria-label="Zum Angebot">
            <ExternalLink className="size-4" />
          </a>
        )}
        {canDelete && (
          <Button variant="ghost" size="icon" className="size-9" onClick={onDelete} aria-label="Angebot löschen">
            <Trash2 />
          </Button>
        )}
      </div>
    </div>
  )
}
