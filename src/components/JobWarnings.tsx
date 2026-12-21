import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { jobWarnings } from '@/lib/jobs'
import { supabase } from '@/lib/supabase'
import type { Job } from '@/lib/types'
import { useQuery } from '@/lib/useQuery'

/** Admins sehen hier, wenn ein automatischer Ablauf nicht funktioniert. */
export function JobWarnings({ link = true }: { link?: boolean }) {
  const { isAdmin } = useAuth()
  const jobs = useQuery(() => supabase.from('jobs').select('*').returns<Job[]>(), [isAdmin])
  const warnings = isAdmin ? jobWarnings(jobs.data) : []
  if (warnings.length === 0) return null
  const body = (
    <>
      <AlertTriangle className="mt-0.5 size-5 shrink-0" />
      <div className="flex flex-col gap-1">
        {warnings.map((w) => (
          <span key={w.job}>{w.text}</span>
        ))}
        {link && <span className="text-xs underline">Details in den Einstellungen unter „Automatik“</span>}
      </div>
    </>
  )
  const cls = 'flex items-start gap-2 rounded-xl border border-destructive/40 bg-negative-bg px-4 py-3 text-sm text-destructive'
  return link ? (
    <Link to="/einstellungen#automatik" className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}
