'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LayoutDashboard, LibraryBig, LogOut, Menu, PenSquare } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { signOutAndGoHome } from '@/lib/sign-out'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import Logo from './logo'

function initials(name?: string | null) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

interface AppHeaderProps {
  /** minimal: logo only (sign-in, sign-up, onboarding) */
  variant?: 'default' | 'minimal'
}

/** Site header with primary navigation, account menu and a mobile menu below md. */
export default function AppHeader({ variant = 'default' }: AppHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, userProfile, isAuthenticated, loading } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const name = userProfile?.displayName || user?.displayName || 'Your account'

  const links = [
    { href: '/library', label: 'Library', icon: LibraryBig, show: true },
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, show: isAuthenticated },
    { href: '/template-builder', label: 'Create template', icon: PenSquare, show: isAuthenticated },
  ].filter((l) => l.show)

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)
  const signOut = () => {
    setMenuOpen(false)
    void signOutAndGoHome((href) => router.push(href))
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-content items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Logo />

        {variant === 'default' && (
          <>
            <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={isActive(l.href) ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors',
                    isActive(l.href) ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  {l.label}
                </Link>
              ))}
            </nav>

            <div className="hidden items-center gap-2 md:flex">
              {loading ? (
                <Skeleton className="h-10 w-28" />
              ) : isAuthenticated ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card pl-1 pr-3 text-sm font-medium shadow-xs transition-colors hover:bg-accent"
                    >
                      {/* Initials drawn with CSS content so the accessible name is the visible name */}
                      <span
                        aria-hidden="true"
                        data-initials={initials(name)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary before:content-[attr(data-initials)]"
                      />
                      <span className="max-w-[10rem] truncate">{name}</span>
                      <span className="sr-only">, account menu</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuLabel className="font-normal">
                      <p className="truncate text-sm font-semibold">{name}</p>
                      <p className="text-xs text-muted-foreground">
                        {userProfile?.accountType === 'premium' ? 'Premium account' : 'Free account'}
                      </p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild className="min-h-10 cursor-pointer">
                      <Link href="/dashboard"><LayoutDashboard aria-hidden="true" /> Dashboard</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="min-h-10 cursor-pointer">
                      <Link href="/template-builder"><PenSquare aria-hidden="true" /> Create template</Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={signOut} className="min-h-10 cursor-pointer">
                      <LogOut aria-hidden="true" /> Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <>
                  <Link href="/login" className="inline-flex h-10 items-center rounded-md px-3 text-sm font-medium text-foreground hover:bg-accent">
                    Sign in
                  </Link>
                  <Button asChild>
                    <Link href="/signup">Get started</Link>
                  </Button>
                </>
              )}
            </div>

            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
                  <Menu aria-hidden="true" className="!size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="flex w-[85%] max-w-xs flex-col gap-0 bg-card p-0">
                <div className="border-b border-border px-5 py-4">
                  <SheetTitle className="font-serif text-lg">Menu</SheetTitle>
                  <SheetDescription className="text-xs">
                    {isAuthenticated ? `Signed in as ${name}` : 'Browse templates or sign in to start writing.'}
                  </SheetDescription>
                </div>
                <nav aria-label="Mobile" className="flex flex-col p-3">
                  {links.map((l) => (
                    <SheetClose asChild key={l.href}>
                      <Link
                        href={l.href}
                        aria-current={isActive(l.href) ? 'page' : undefined}
                        className={cn(
                          'flex min-h-12 items-center gap-3 rounded-md px-3 text-base font-medium',
                          isActive(l.href) ? 'bg-accent text-foreground' : 'text-foreground hover:bg-accent'
                        )}
                      >
                        <l.icon aria-hidden="true" className="h-5 w-5 text-muted-foreground" />
                        {l.label}
                      </Link>
                    </SheetClose>
                  ))}
                </nav>
                <div className="mt-auto space-y-2 border-t border-border p-4">
                  {isAuthenticated ? (
                    <Button variant="outline" className="w-full" onClick={signOut}>
                      <LogOut aria-hidden="true" /> Sign out
                    </Button>
                  ) : (
                    <>
                      <SheetClose asChild>
                        <Button asChild className="w-full"><Link href="/signup">Get started</Link></Button>
                      </SheetClose>
                      <SheetClose asChild>
                        <Button asChild variant="outline" className="w-full"><Link href="/login">Sign in</Link></Button>
                      </SheetClose>
                    </>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </>
        )}
      </div>
    </header>
  )
}
