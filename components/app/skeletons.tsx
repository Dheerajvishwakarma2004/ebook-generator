import { Skeleton } from '@/components/ui/skeleton'
import AppHeader from './app-header'

/** Grid of placeholder template cards (cover + two lines). */
export function CardGridSkeleton({ count = 6, label = 'Loading' }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="aspect-[2/3] w-full rounded-md" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  )
}

/** Full page placeholder with the site header: title block and a content area. */
export function PageSkeleton({ label = 'Loading page' }: { label?: string }) {
  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main id="main" className="mx-auto max-w-content px-4 py-10 sm:px-6 lg:px-8">
        <div role="status" aria-label={label} className="space-y-8">
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-64 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-40 w-full rounded-lg" />
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}
