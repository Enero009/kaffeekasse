import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** Schnellwahl 5 / 10 / 20 € oder freier Betrag. Wert als Text (deutsches Komma erlaubt). */
export function AmountPicker({ value, onChange, quick = [5, 10, 20] }: { value: string; onChange: (v: string) => void; quick?: number[] }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {quick.map((q) => {
          const v = `${q},00`
          return (
            <button
              key={q}
              type="button"
              onClick={() => onChange(v)}
              className={cn(
                'h-12 rounded-lg border text-base font-semibold',
                value === v ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
              )}
            >
              {q} €
            </button>
          )
        })}
      </div>
      <Input inputMode="decimal" placeholder="Anderer Betrag, z. B. 7,50" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function Choice<T extends string>({
  value,
  onChange,
  options,
  cols = 2,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  cols?: 2 | 3 | 4
}) {
  return (
    <div className={cn('grid gap-2', cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4')}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-11 rounded-lg border px-2 py-2 text-sm font-medium',
            value === o.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
