import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Keyboard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

// Scanner erst laden, wenn er gebraucht wird (spart Ladezeit für alle anderen)
const Scanner = lazy(() => import('@/components/Scanner'))

export function ScanDialog({
  open,
  onClose,
  onCode,
  onManual,
}: {
  open: boolean
  onClose: () => void
  onCode: (code: string) => void
  onManual: () => void
}) {
  const [typed, setTyped] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const code = typed.replace(/\D/g, '')
    if (code.length >= 8) {
      setTyped('')
      onCode(code)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Barcode scannen</DialogTitle>
        <div className="flex flex-col gap-4">
          {open && (
            <Suspense fallback={<Skeleton className="aspect-[4/3] w-full" />}>
              <Scanner onDetected={onCode} />
            </Suspense>
          )}
          <form onSubmit={submit} className="flex gap-2">
            <Input inputMode="numeric" placeholder="oder Nummer eintippen" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <Button type="submit" variant="outline" className="h-11">OK</Button>
          </form>
          <Button variant="ghost" onClick={onManual}>
            <Keyboard /> Ohne Barcode anlegen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
