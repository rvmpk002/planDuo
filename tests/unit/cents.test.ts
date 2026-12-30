import { describe, expect, it } from 'vitest'
import { mxnToCents, centsToMxn } from '../../src/domain/finance/money'

describe('money in centavos', () => {
  it('convierte pesos con precisión decimal', () => {
    expect(mxnToCents('123.45')).toBe(12_345)
    expect(mxnToCents('0.01')).toBe(1)
    expect(mxnToCents('-25.60')).toBe(-2_560)
  })

  it('no pierde precisión al mostrar centavos', () => {
    expect(centsToMxn(12_345)).toBe('123.45')
  })

  it('rechaza entradas no monetarias', () => {
    expect(() => mxnToCents('NaN')).toThrow()
  })
})
