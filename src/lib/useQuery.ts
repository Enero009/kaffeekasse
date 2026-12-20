import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

/** Minimaler Daten-Hook: lädt beim Start, `reload()` lädt neu, Fehler als Toast. */
export function useQuery<T>(fn: () => PromiseLike<{ data: T | null; error: { message: string } | null }>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(fn, deps)

  const reload = useCallback(async () => {
    const { data, error } = await load()
    if (error) toast.error('Laden fehlgeschlagen: ' + error.message)
    else setData(data)
    setLoading(false)
  }, [load])

  useEffect(() => {
    reload()
  }, [reload])

  return { data, loading, reload }
}
