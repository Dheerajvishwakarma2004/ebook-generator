import { describe, it, expect } from 'vitest'
import { isValidColor, isValidFont } from '../lib/compile-validate'

describe('style validators', () => {
  it('accepts normal values', () => {
    expect(isValidColor('#111')).toBe(true)
    expect(isValidColor('#1a2B3c')).toBe(true)
    expect(isValidFont('Georgia, serif')).toBe(true)
    expect(isValidFont('system-ui, -apple-system, sans-serif')).toBe(true)
  })

  it('rejects CSS and HTML injection', () => {
    expect(isValidFont('x}</style><script>alert(1)</script>')).toBe(false)
    expect(isValidFont("a;background:url('x')")).toBe(false)
    expect(isValidFont('')).toBe(false)
    expect(isValidFont(42)).toBe(false)
    expect(isValidColor('red')).toBe(false)
    expect(isValidColor('#fff;}</style>')).toBe(false)
    expect(isValidColor(undefined)).toBe(false)
  })
})
