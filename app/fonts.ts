import { Geist, Geist_Mono, Source_Serif_4 } from 'next/font/google'

// UI fonts, self-hosted by next/font: a neutral sans for controls and an editorial serif for headings.
export const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans', display: 'swap' })
export const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })
export const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif', display: 'swap', weight: ['400', '600', '700'] })

export const fontVariables = [geist, geistMono, serif].map((f) => f.variable).join(' ')

/**
 * Template fonts used by the cover previews (components/book-cover.tsx), the same families
 * the compiled book links (lib/ebook/html.ts). Loaded as a stylesheet at runtime rather than
 * through next/font: the build then does not depend on fetching eight more families, and
 * the browser only downloads a font file when a cover on the page uses it.
 */
export const COVER_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&family=Playfair+Display:wght@400;700&family=Merriweather:wght@400;700&family=Cormorant+Garamond:wght@400;700&family=Nunito:wght@400;800&family=Source+Code+Pro:wght@400;600&family=Inter:wght@400;700&family=Lora:wght@400;700&display=swap'
