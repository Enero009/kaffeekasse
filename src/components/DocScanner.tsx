import { useEffect, useRef, useState } from 'react'
import { Camera, Flashlight, FlashlightOff } from 'lucide-react'
import { Scanner, type CornerPoints } from 'scanic'

/**
 * Dokumentenscanner für die Papier-Strichliste: Kamerabild mit Blatterkennung (scanic),
 * Hinweisen zum Halten und automatischem Auslösen, sobald das Blatt ruhig und gerade im Bild ist.
 * Liefert das volle Kamerabild und die erkannten Ecken (oder null, wenn von Hand ausgelöst ohne Blatt).
 */
export type Capture = { frame: HTMLCanvasElement; corners: CornerPoints | null; checked: boolean }

type Hint = { text: string; ok: boolean }

const INTERVAL_MS = 200
const STABLE_FRAMES = 6 // ca. 1 Sekunde ruhig halten
const MOVE_TOLERANCE = 0.015 // Anteil der Bilddiagonale, den sich die Ecken bewegen dürfen
// Ruhigere Anzeige: Rahmen gleitet weich mit, Ausreißer und kurze Aussetzer werden überbrückt,
// ein neuer Hinweis erscheint erst, wenn er mehrmals hintereinander gleich ist.
const SMOOTHING = 0.35 // Anteil der neuen Erkennung pro Bild (Rest: bisheriger Rahmen)
const JUMP = 0.08 // Sprung größer als 8 % der Diagonale = Ausreißer, erst beim zweiten Mal übernehmen
const HOLD_FRAMES = 3 // so viele Bilder ohne Erkennung wird der alte Rahmen noch gezeigt (ca. 0,6 s)
const HINT_FRAMES = 3 // so oft muss ein neuer Hinweis hintereinander kommen, bevor er angezeigt wird

function cameraErrorText(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (!window.isSecureContext) return 'Die Kamera geht nur über eine sichere Verbindung (https).'
  if (name === 'NotAllowedError') return 'Kamera-Zugriff wurde nicht erlaubt. Bitte in den Browser-Einstellungen für diese Seite erlauben.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.'
  if (name === 'NotReadableError') return 'Die Kamera wird gerade von einer anderen App benutzt.'
  return 'Kamera konnte nicht gestartet werden.'
}

const pts = (c: CornerPoints) => [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft]
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

function polygonArea(c: CornerPoints) {
  const p = pts(c)
  let a = 0
  for (let i = 0; i < 4; i++) a += p[i].x * p[(i + 1) % 4].y - p[(i + 1) % 4].x * p[i].y
  return Math.abs(a) / 2
}

/** Alle vier Ecken ungefähr rechtwinklig (65°–115°)? Sonst ist das Handy schräg oder die Erkennung daneben. */
function rightAngles(c: CornerPoints) {
  const p = pts(c)
  return p.every((cur, i) => {
    const a = p[(i + 3) % 4]
    const b = p[(i + 1) % 4]
    const v1 = { x: a.x - cur.x, y: a.y - cur.y }
    const v2 = { x: b.x - cur.x, y: b.y - cur.y }
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y))
    return Math.abs(cos) < Math.cos((65 * Math.PI) / 180)
  })
}

/** Gegenüberliegende Kanten ungefähr parallel (höchstens 7° Unterschied)? */
function parallelSides(c: CornerPoints) {
  const dir = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.y - a.y, b.x - a.x)
  const diff = (a: number, b: number) => {
    let d = Math.abs(a - b) % Math.PI
    if (d > Math.PI / 2) d = Math.PI - d
    return (d * 180) / Math.PI
  }
  return (
    diff(dir(c.topLeft, c.topRight), dir(c.bottomLeft, c.bottomRight)) <= 7 &&
    diff(dir(c.topLeft, c.bottomLeft), dir(c.topRight, c.bottomRight)) <= 7
  )
}

/** Bewertet die Lage des Blatts und gibt einen Hinweis für den Nutzer zurück. */
export function judge(c: CornerPoints | null, w: number, h: number): Hint {
  if (!c) return { text: 'Ganzes Blatt ins Bild halten', ok: false }
  const margin = Math.min(w, h) * 0.015
  if (pts(c).some((p) => p.x < margin || p.y < margin || p.x > w - margin || p.y > h - margin))
    return { text: 'Etwas weiter weg – ganzes Blatt ins Bild', ok: false }
  if (polygonArea(c) / (w * h) < 0.3) return { text: 'Näher ran', ok: false }
  const top = dist(c.topLeft, c.topRight)
  const bottom = dist(c.bottomLeft, c.bottomRight)
  const left = dist(c.topLeft, c.bottomLeft)
  const right = dist(c.topRight, c.bottomRight)
  const ratio = Math.min(top, bottom) / Math.max(top, bottom)
  const ratio2 = Math.min(left, right) / Math.max(left, right)
  if (ratio < 0.82 || ratio2 < 0.82 || !rightAngles(c) || !parallelSides(c)) return { text: 'Handy gerade über das Blatt halten', ok: false }
  return { text: 'Gut so – ruhig halten …', ok: true }
}

function maxMove(a: CornerPoints, b: CornerPoints) {
  const pa = pts(a)
  const pb = pts(b)
  return Math.max(...pa.map((p, i) => dist(p, pb[i])))
}

function blend(a: CornerPoints, b: CornerPoints, t: number): CornerPoints {
  const mix = (p: { x: number; y: number }, q: { x: number; y: number }) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
  return {
    topLeft: mix(a.topLeft, b.topLeft),
    topRight: mix(a.topRight, b.topRight),
    bottomRight: mix(a.bottomRight, b.bottomRight),
    bottomLeft: mix(a.bottomLeft, b.bottomLeft),
  }
}

export default function DocScanner({ onCapture }: { onCapture: (c: Capture) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [corners, setCorners] = useState<CornerPoints | null>(null)
  const [hint, setHint] = useState<Hint>({ text: 'Kamera startet …', ok: false })
  const [progress, setProgress] = useState(0)
  const [flash, setFlash] = useState(false)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const cornersRef = useRef<CornerPoints | null>(null)
  const okRef = useRef(false)
  const doneRef = useRef(false)
  const onCaptureRef = useRef(onCapture)
  useEffect(() => {
    onCaptureRef.current = onCapture
  })

  function grab(c: CornerPoints | null, checked: boolean) {
    const video = videoRef.current
    if (!video || doneRef.current || !video.videoWidth) return
    doneRef.current = true
    const frame = document.createElement('canvas')
    frame.width = video.videoWidth
    frame.height = video.videoHeight
    frame.getContext('2d')!.drawImage(video, 0, 0)
    setFlash(true)
    if ('vibrate' in navigator) navigator.vibrate(80)
    onCaptureRef.current({ frame, corners: c, checked })
  }

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: number | undefined
    let stopped = false

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          // möglichst hohe Auflösung: die Striche sind klein
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        })
        if (stopped) return
        const video = videoRef.current!
        video.srcObject = stream
        await video.play()
        setSize({ w: video.videoWidth, h: video.videoHeight })
        const track = stream.getVideoTracks()[0]
        trackRef.current = track ?? null
        try {
          const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined
          if (caps?.torch) setTorchAvailable(true)
        } catch {
          /* keine Taschenlampe */
        }

        const scanner = new Scanner({ mode: 'detect', maxProcessingDimension: 640, minDetectionConfidence: 0.5 })
        await scanner.initialize()
        let last: CornerPoints | null = null
        let stable = 0
        let shown: CornerPoints | null = null // geglätteter Rahmen für die Anzeige
        let missed = 0
        let jumpCandidate: CornerPoints | null = null
        let shownHint: Hint | null = null
        let pendingHint = ''
        let pendingCount = 0

        const tick = async () => {
          if (stopped || doneRef.current) return
          try {
            if (video.readyState >= 2 && video.videoWidth) {
              const w = video.videoWidth
              const h = video.videoHeight
              setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }))
              const r = await scanner.scan(video)
              const c = r.success && r.isValid !== false ? r.corners : null
              const j = judge(c, w, h)
              const diag = Math.hypot(w, h)
              cornersRef.current = c
              okRef.current = j.ok

              // Rahmen glätten
              if (c) {
                missed = 0
                if (!shown) shown = c
                else if (maxMove(c, shown) > JUMP * diag) {
                  // großer Sprung: nur übernehmen, wenn er sich beim nächsten Bild bestätigt
                  if (jumpCandidate && maxMove(c, jumpCandidate) < JUMP * diag) {
                    shown = c
                    jumpCandidate = null
                  } else jumpCandidate = c
                } else {
                  shown = blend(shown, c, SMOOTHING)
                  jumpCandidate = null
                }
              } else if (++missed > HOLD_FRAMES) {
                shown = null
                jumpCandidate = null
              }
              setCorners(shown)

              // Hinweis erst wechseln, wenn er mehrmals hintereinander gleich ist
              if (j.text === pendingHint) pendingCount++
              else {
                pendingHint = j.text
                pendingCount = 1
              }
              if (!shownHint || pendingCount >= HINT_FRAMES || (j.ok && stable >= 1)) {
                if (shownHint?.text !== j.text) setHint(j)
                shownHint = j
              }

              if (j.ok && c && last && maxMove(c, last) < MOVE_TOLERANCE * diag) stable++
              else stable = j.ok ? 1 : 0
              last = c
              setProgress(Math.min(1, stable / STABLE_FRAMES))
              if (stable >= STABLE_FRAMES && c) return grab(c, true)
            }
          } catch {
            /* einzelne Bilder dürfen fehlschlagen */
          }
          timer = window.setTimeout(tick, INTERVAL_MS)
        }
        void tick()
      } catch (e) {
        setError(cameraErrorText(e))
      }
    }
    void start()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  async function toggleTorch() {
    const track = trackRef.current
    if (!track) return
    const next = !torchOn
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      setTorchOn(next)
    } catch {
      setTorchAvailable(false)
    }
  }

  if (error) return <div className="rounded-xl bg-negative-bg p-4 text-sm text-destructive">{error}</div>

  const color = hint.ok ? (progress >= 1 ? '#22c55e' : '#a3e635') : '#facc15'

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative mx-auto w-full overflow-hidden rounded-xl bg-black"
        style={{ aspectRatio: size ? `${size.w} / ${size.h}` : '3 / 4', maxHeight: '55vh', maxWidth: size ? `calc(55vh * ${size.w / size.h})` : undefined }}
      >
        <video ref={videoRef} className="size-full object-contain" playsInline muted autoPlay />
        {size && corners && (
          <svg className="pointer-events-none absolute inset-0 size-full" viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="none">
            <polygon
              points={pts(corners).map((p) => `${p.x},${p.y}`).join(' ')}
              fill={hint.ok ? 'rgba(34,197,94,0.18)' : 'rgba(250,204,21,0.12)'}
              stroke={color}
              strokeWidth={Math.max(size.w, size.h) / 150}
              strokeLinejoin="round"
            />
          </svg>
        )}
        {flash && <div className="absolute inset-0 animate-[ping_0.4s_ease-out_1] bg-white/70" />}
        {torchAvailable && (
          <button
            type="button"
            onClick={toggleTorch}
            aria-label={torchOn ? 'Licht aus' : 'Licht an'}
            aria-pressed={torchOn}
            className={`absolute right-2 top-2 flex size-12 items-center justify-center rounded-full ${torchOn ? 'bg-yellow-300 text-black' : 'bg-black/60 text-white'}`}
          >
            {torchOn ? <FlashlightOff className="size-6" /> : <Flashlight className="size-6" />}
          </button>
        )}
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-3 pb-3 pt-8">
          <span data-testid="scan-hint" className="rounded-full px-3 py-1 text-sm font-semibold text-black" style={{ background: color }}>
            {hint.text}
          </span>
          {hint.ok && (
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-white/30">
              <div className="h-full bg-white transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
            </div>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => grab(cornersRef.current, okRef.current)}
        aria-label="Foto aufnehmen"
        className="mx-auto flex size-16 items-center justify-center rounded-full border-4 border-primary bg-background text-primary shadow active:scale-95"
      >
        <Camera className="size-7" />
      </button>
    </div>
  )
}
