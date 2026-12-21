import Link from 'next/link'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs', className)}
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5.5C4 4.67 4.67 4 5.5 4H11v15H5.5A1.5 1.5 0 0 1 4 17.5v-12Z" />
        <path d="M20 5.5c0-.83-.67-1.5-1.5-1.5H13v15h5.5c.83 0 1.5-.67 1.5-1.5v-12Z" opacity=".55" />
        <path d="M7 8h1.5M7 11h1.5" />
      </svg>
    </span>
  )
}

/** Brand wordmark that links home. 44 px tall hit area. */
export default function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('inline-flex min-h-11 items-center gap-2.5 rounded-md', className)} aria-label="eBook Generator home">
      <LogoMark />
      <span className="font-serif text-lg font-semibold tracking-[-0.01em] text-foreground">eBook Generator</span>
    </Link>
  )
}
