import Link from 'next/link'
import { LogoMark } from './logo'

export default function AppFooter() {
  return (
    <footer className="border-t border-border bg-surface-sunken">
      <div className="mx-auto grid max-w-content gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <LogoMark />
            <span className="font-serif text-lg font-semibold">eBook Generator</span>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Write in chapters, pick a design, and download a book you can sell, send or print.
          </p>
        </div>
        <nav aria-label="Product" className="text-sm">
          <p className="mb-2 font-semibold text-foreground">Product</p>
          <ul className="space-y-0.5">
            <li><Link className="link-quiet" href="/library">Template library</Link></li>
            <li><Link className="link-quiet" href="/signup">Create an account</Link></li>
            <li><Link className="link-quiet" href="/login">Sign in</Link></li>
          </ul>
        </nav>
        <div className="text-sm">
          <p className="mb-2 font-semibold text-foreground">Exports</p>
          <ul className="space-y-2 pt-2.5 text-muted-foreground">
            <li>EPUB 3 for e-readers</li>
            <li>PDF at 6 x 9 in for print</li>
            <li>Self-contained HTML</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-content px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          eBook Generator. Books are yours: we never publish your writing.
        </p>
      </div>
    </footer>
  )
}
