import { isValidFont } from '@/lib/compile-validate'

/**
 * CSS font-family for a template font stack in the app UI. The template families are
 * loaded by the stylesheet in app/layout.tsx under their real names, so a valid stack is
 * used as is. Unsafe values (community templates) fall back to Georgia.
 */
export function uiFontFamily(stack: string | undefined, fallback = 'Georgia, serif'): string {
  if (!stack || !isValidFont(stack)) return fallback
  return stack
}
