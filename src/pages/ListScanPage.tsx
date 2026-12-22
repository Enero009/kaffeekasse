import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Crop, ImageUp, RotateCcw, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { Capture } from '@/components/DocScanner'

// Scanner und Bildverarbeitung erst laden, wenn die Seite geöffnet wird
const DocScanner = lazy(() => import('@/components/DocScanner'))

type Step = { kind: 'scan' } | { kind: 'edit'; capture: Capture } | { kind: 'done'; capture: Capture; page: HTMLCanvasElement }

/** Längste Seite des fertigen Bilds: reicht für die Striche, hält die Datei klein. */
const MAX_SIDE = 2000

function shrink(src: HTMLCanvasElement): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(src.width, src.height))
  if (scale === 1) return src
  const out = document.createElement('canvas')
  out.width = Math.round(src.width * scale)
  out.height = Math.round(src.height * scale)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, out.width, out.height)
  return out
}

async function straighten(capture: Capture): Promise<HTMLCanvasElement | null> {
  const { extractDocument } = await import('scanic')
  if (!capture.corners) return null
  const r = await extractDocument(capture.frame, capture.corners, { output: 'canvas' })
  return r.success && r.output instanceof HTMLCanvasElement ? shrink(r.output) : null
}

async function fileToCapture(file: File): Promise<Capture> {
  const bitmap = await createImageBitmap(file)
  const frame = document.createElement('canvas')
  frame.width = bitmap.width
  frame.height = bitmap.height
  frame.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { scanDocument } = await import('scanic')
  const r = await scanDocument(frame, { mode: 'detect', minDetectionConfidence: 0.5 })
  return { frame, corners: r.success ? r.corners : null, checked: false }
}

export function ListScanPage() {
  const [step, setStep] = useState<Step>({ kind: 'scan' })
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function finish(capture: Capture) {
    // Von Hand ausgelöst, ohne dass das Blatt sicher erkannt war → erst die Ecken prüfen lassen
    if (!capture.checked) return setStep({ kind: 'edit', capture })
    setBusy(true)
    try {
      const page = await straighten(capture)
      // Kein Blatt erkannt → Ecken von Hand setzen
      setStep(page ? { kind: 'done', capture, page } : { kind: 'edit', capture })
    } catch {
      toast.error('Das Bild konnte nicht verarbeitet werden.')
      setStep({ kind: 'edit', capture })
    } finally {
      setBusy(false)
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    let capture: Capture
    try {
      capture = await fileToCapture(file)
    } catch {
      toast.error('Das Foto konnte nicht geöffnet werden.')
      return
    } finally {
      setBusy(false)
    }
    await finish(capture)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Zurück">
          <Link to="/einstellungen">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-semibold">Strichliste einlesen</h1>
      </div>

      {busy && <Skeleton className="h-96 w-full" />}

      {!busy && step.kind === 'scan' && (
        <>
          <p className="text-sm text-muted-foreground">
            Liste flach hinlegen, Handy gerade darüber halten. Wird der Rahmen grün, löst die App selbst aus. Bei schlechtem Licht: 🔦 oben
            rechts.
          </p>
          <Suspense fallback={<Skeleton className="aspect-[3/4] w-full" />}>
            <DocScanner onCapture={(c) => void finish(c)} />
          </Suspense>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <ImageUp /> Stattdessen Foto hochladen
          </Button>
        </>
      )}

      {!busy && step.kind === 'edit' && (
        <CornerEdit
          capture={step.capture}
          onDone={(corners) => void finish({ ...step.capture, corners, checked: true })}
          onCancel={() => setStep({ kind: 'scan' })}
        />
      )}

      {!busy && step.kind === 'done' && (
        <>
          <PagePreview page={step.page} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setStep({ kind: 'scan' })}>
              <RotateCcw /> Neu aufnehmen
            </Button>
            <Button variant="outline" onClick={() => setStep({ kind: 'edit', capture: step.capture })}>
              <Crop /> Ecken anpassen
            </Button>
          </div>
          <Card>
            <CardContent className="flex flex-col gap-2 pt-6 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <Sparkles className="size-4" /> Striche auslesen
              </p>
              <p className="text-muted-foreground">
                Kommt im nächsten Schritt: Die KI liest die Striche aus diesem Bild, danach prüfst du die Zahlen und buchst nur den
                Unterschied.
              </p>
            </CardContent>
          </Card>
        </>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} data-testid="scan-upload" />
    </div>
  )
}

function PagePreview({ page }: { page: HTMLCanvasElement }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(page.toDataURL('image/jpeg', 0.85))
  }, [page])
  if (!url) return <Skeleton className="aspect-[3/4] w-full" />
  return (
    <img
      src={url}
      alt="Gerade gezogene Strichliste"
      data-testid="scan-result"
      className="mx-auto max-h-[70vh] w-auto rounded-lg border bg-white shadow-sm"
    />
  )
}

/** Ecken von Hand verschieben (Lupe beim Ziehen), mit dem eingebauten Editor von scanic. */
function CornerEdit({ capture, onDone, onCancel }: { capture: Capture; onDone: (c: NonNullable<Capture['corners']>) => void; onCancel: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const done = useRef(onDone)
  const cancel = useRef(onCancel)
  useEffect(() => {
    done.current = onDone
    cancel.current = onCancel
  })

  useEffect(() => {
    let editor: { destroy: () => void } | null = null
    let alive = true
    void import('scanic').then(({ createCornerEditor }) => {
      if (!alive || !hostRef.current) return
      editor = createCornerEditor({
        container: hostRef.current,
        image: capture.frame,
        corners: capture.corners ?? undefined,
        magnifier: { zoom: 2.5, size: 110 },
        toolbar: { labels: { reset: 'Zurücksetzen', cancel: 'Abbrechen', apply: 'Übernehmen' } },
        theme: { accent: '#22c55e' },
        onConfirm: (c) => done.current(c),
        onCancel: () => cancel.current(),
      })
    })
    return () => {
      alive = false
      editor?.destroy()
    }
  }, [capture])

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {capture.corners ? 'Ecken mit dem Finger genau auf die Ecken des Blatts ziehen.' : 'Kein Blatt erkannt – bitte die vier Ecken auf die Ecken des Blatts ziehen.'}
      </p>
      <div ref={hostRef} data-testid="corner-editor" className="relative mx-auto w-full max-w-xl overflow-hidden rounded-lg bg-black" style={{ aspectRatio: `${capture.frame.width} / ${capture.frame.height}`, maxHeight: '70vh' }} />
    </div>
  )
}
