import React from 'react'
import type { Metadata, Viewport } from 'next'
import { AuthProvider } from '@/lib/auth-context'
import { Toaster } from '@/components/ui/sonner'
import { COVER_FONTS_HREF, fontVariables } from './fonts'

import './globals.css'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FBFAF7',
}

export const metadata: Metadata = {
  title: {
    default: 'eBook Generator: write a book, download EPUB, PDF and HTML',
    template: '%s | eBook Generator',
  },
  description:
    'Pick a professionally designed template, write in chapters and download a print-ready PDF, an EPUB 3 file or HTML.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={fontVariables}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={COVER_FONTS_HREF} />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <a
          href="#main"
          className="sr-only z-[100] rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <AuthProvider>
          {children}
          <Toaster theme="light" position="bottom-center" closeButton />
        </AuthProvider>
      </body>
    </html>
  )
}
