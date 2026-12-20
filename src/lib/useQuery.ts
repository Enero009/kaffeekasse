import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

type Result<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>

/**
 * Minimaler Daten-Hook: lädt beim Start und wenn die App wieder in den Vordergrund kommt
 * (Handy entsperrt, Tab gewechselt). `reload()` lädt manuell neu. Fehler als Toast.
 */
export function useQuery<T>(fn: () => Result<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })

  const reload = useCallback(async () => {
    const { data, error } = await fnRef.current()
    if (error) toast.error('Laden fehlgeschlagen: ' + error.message)
    else setData(data)
    setLoading(false)
  }, [])

  const depsKey = JSON.stringify(deps)
  useEffect(() => {
    void reload()
  }, [reload, depsKey])

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && void reload()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  return { data, loading, reload }
}
