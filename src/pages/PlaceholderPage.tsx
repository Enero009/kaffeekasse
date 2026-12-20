import type { ReactNode } from 'react'
import { EmptyState } from '@/components/ui/empty-state'

export function PlaceholderPage({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <EmptyState icon={icon} title="Kommt bald">{text}</EmptyState>
    </div>
  )
}
