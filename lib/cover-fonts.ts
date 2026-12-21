import { isValidFont } from '@/lib/compile-validate'

// Families loaded by app/fonts.ts for cover previews, keyed by the name templates use.
const LOADED: Record<string, string> = {
  'libre baskerville': '--font-cover-libre-baskerville',
  'playfair display': '--font-cover-playfair-display',
  merriweather: '--font-cover-merriweather',
  'cormorant garamond': '--font-cover-cormorant-garamond',
  nunito: '--font-cover-nunito',
  'source code pro': '--font-cover-source-code-pro',
  inter: '--font-cover-inter',
  lora: '--font-cover-lora',
}

/**
 * CSS font-family for a template font stack in the app UI. next/font renames families, so
 * the first family is swapped for its CSS variable when it is one we load; the rest of the
 * stack is kept as the fallback. Unsafe values (community templates) fall back to Georgia.
 */
export function uiFontFamily(stack: string | undefined, fallback = 'Georgia, serif'): string {
  if (!stack || !isValidFont(stack)) return fallback
  const [first, ...rest] = stack.split(',').map((s) => s.trim())
  const key = first.replace(/['"]/g, '').toLowerCase()
  const variable = LOADED[key]
  if (!variable) return stack
  return [`var(${variable})`, ...rest].join(', ') || fallback
}
