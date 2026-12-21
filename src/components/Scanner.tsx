import { useEffect, useRef, useState } from 'react'
import { Flashlight, FlashlightOff } from 'lucide-react'
import { BarcodeDetector as PonyfillDetector, setZXingModuleOverrides } from 'barcode-detector/ponyfill'
// Die Erkennungs-Datei (WASM) wird mit der App ausgeliefert statt von einem fremden Server geladen.
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

setZXingModuleOverrides({
  locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? zxingWasmUrl : prefix + path),
})

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }

/** Eingebaute Erkennung (Android/Chrome) wenn vorhanden, sonst WASM (iPhone/Safari). */
async function createDetector(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } })
    .BarcodeDetector
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats()
      if (supported.includes('ean_13')) return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) })
    } catch {
      /* auf WASM ausweichen */
    }
  }
  return new PonyfillDetector({ formats: [...FORMATS] })
}

function cameraErrorText(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (!window.isSecureContext) return 'Die Kamera geht nur über eine sichere Verbindung (https).'
  if (name === 'NotAllowedError') return 'Kamera-Zugriff wurde nicht erlaubt. Bitte in den Browser-Einstellungen für diese Seite erlauben.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.'
  if (name === 'NotReadableError') return 'Die Kamera wird gerade von einer anderen App benutzt.'
  return 'Kamera konnte nicht gestartet werden.'
}

/** Kamerabild mit laufender Barcode-Erkennung. Ruft onDetected genau einmal auf. */
export default function Scanner({ onDetected }: { onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  // Taschenlampe: nur wenn Handy und Browser sie anbieten (Android/Chrome meist ja, iPhone oft nicht)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const onDetectedRef = useRef(onDetected)
  useEffect(() => {
    onDetectedRef.current = onDetected
  })

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: number | undefined
    let stopped = false

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (stopped) return
        const video = videoRef.current!
        video.srcObject = stream
        await video.play()
        const track = stream.getVideoTracks()[0]
        trackRef.current = track ?? null
        try {
          const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined
          if (caps?.torch) setTorchAvailable(true)
        } catch {
          /* keine Taschenlampe */
        }
        const detector = await createDetector()
        if (stopped) return
        setReady(true)

        const tick = async () => {
          if (stopped) return
          try {
            if (video.readyState >= 2) {
              const codes = await detector.detect(video)
              const code = codes.find((c) => /^\d{8,14}$/.test(c.rawValue))?.rawValue
              if (code && !stopped) {
                stopped = true
                if ('vibrate' in navigator) navigator.vibrate(80)
                onDetectedRef.current(code)
                return
              }
            }
          } catch {
            /* einzelne Bilder dürfen fehlschlagen */
          }
          timer = window.setTimeout(tick, 150)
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

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-black">
      <video ref={videoRef} className="size-full object-cover" playsInline muted autoPlay />
      {/* Zielrahmen */}
      <div className="pointer-events-none absolute inset-x-[12%] top-1/2 h-1/3 -translate-y-1/2 rounded-lg border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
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
      <div className="absolute inset-x-0 bottom-2 text-center text-xs text-white/90">
        {ready ? 'Barcode in den Rahmen halten' : 'Kamera startet …'}
      </div>
    </div>
  )
}
