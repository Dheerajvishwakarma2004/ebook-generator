import {
  Geist,
  Geist_Mono,
  Source_Serif_4,
  Libre_Baskerville,
  Playfair_Display,
  Merriweather,
  Cormorant_Garamond,
  Nunito,
  Source_Code_Pro,
  Inter,
  Lora,
} from 'next/font/google'

// UI fonts: a neutral sans for controls and an editorial serif for headings.
export const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans', display: 'swap' })
export const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })
export const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif', display: 'swap', weight: ['400', '600', '700'] })

// Template fonts for the cover previews (components/book-cover.tsx). preload: false, so a
// file is only downloaded when a cover on the page uses that family.
const lazy = { subsets: ['latin'] as ['latin'], display: 'swap' as const, preload: false }
export const coverFonts = [
  Libre_Baskerville({ ...lazy, weight: ['400', '700'], variable: '--font-cover-libre-baskerville' }),
  Playfair_Display({ ...lazy, weight: ['400', '700'], variable: '--font-cover-playfair-display' }),
  Merriweather({ ...lazy, weight: ['400', '700'], variable: '--font-cover-merriweather' }),
  Cormorant_Garamond({ ...lazy, weight: ['400', '700'], variable: '--font-cover-cormorant-garamond' }),
  Nunito({ ...lazy, weight: ['400', '800'], variable: '--font-cover-nunito' }),
  Source_Code_Pro({ ...lazy, weight: ['400', '600'], variable: '--font-cover-source-code-pro' }),
  Inter({ ...lazy, weight: ['400', '700'], variable: '--font-cover-inter' }),
  Lora({ ...lazy, weight: ['400', '700'], variable: '--font-cover-lora' }),
]

export const fontVariables = [geist, geistMono, serif, ...coverFonts].map((f) => f.variable).join(' ')
