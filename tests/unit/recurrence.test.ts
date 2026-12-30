import { describe, expect, it } from 'vitest'
import { expandRecurrenceRules } from '../../src/domain/finance/recurrence'
import type { RecurrenceRule } from '../../src/domain/finance/types'

const monthly: RecurrenceRule = {
  id: 'rent',
  amount_cents: 180_000,
  kind: 'expense',
  cadence: 'monthly',
  starts_on: '2027-01-31',
  ends_on: null,
  category: 'Renta',
  priority: 'essential',
  visibility: 'shared',
}

describe('recurring cashflow occurrences', () => {
  it('keeps the original month-end day while clamping shorter months', () => {
    expect(expandRecurrenceRules([monthly], '2027-02-01', 90).map((item) => item.occurred_on))
      .toEqual(['2027-02-28', '2027-03-31', '2027-04-30'])
  })

  it('preserves weekly cadence and respects the inclusive end date', () => {
    const rule = { ...monthly, cadence: 'weekly' as const, starts_on: '2027-01-01', ends_on: '2027-01-15' }
    expect(expandRecurrenceRules([rule], '2027-01-01', 30).map((item) => item.occurred_on))
      .toEqual(['2027-01-01', '2027-01-08', '2027-01-15'])
  })

  it('projects a biweekly rule every 14 days', () => {
    const rule = { ...monthly, cadence: 'biweekly' as const, starts_on: '2027-01-01' }
    expect(expandRecurrenceRules([rule], '2027-01-01', 30).map((item) => item.occurred_on))
      .toEqual(['2027-01-01', '2027-01-15', '2027-01-29'])
  })

  it('clamps a leap-day yearly occurrence in non-leap years', () => {
    const rule = { ...monthly, cadence: 'yearly' as const, starts_on: '2024-02-29' }
    expect(expandRecurrenceRules([rule], '2025-01-01', 366).map((item) => item.occurred_on))
      .toEqual(['2025-02-28'])
    expect(expandRecurrenceRules([rule], '2028-01-01', 90).map((item) => item.occurred_on))
      .toEqual(['2028-02-29'])
  })

  it('rejects invalid ranges and unsafe amounts', () => {
    expect(() => expandRecurrenceRules([{ ...monthly, starts_on: '2027-02-30' }], '2027-01-01', 30))
      .toThrow('Fecha inválida')
    expect(() => expandRecurrenceRules([{ ...monthly, ends_on: '2026-12-31' }], '2027-01-01', 30))
      .toThrow('anterior')
    expect(() => expandRecurrenceRules([{ ...monthly, amount_cents: Number.MAX_SAFE_INTEGER + 1 }], '2027-01-01', 30))
      .toThrow('positivo')
  })
})
