import { describe, expect, it } from 'vitest'
import { buildCashflowTimeline, evaluatePurchase } from '../../src/domain/finance/cashflow'
import type { FinanceSnapshot } from '../../src/domain/finance/types'

const snapshot: FinanceSnapshot = {
  openingBalanceCents: 100_000,
  essentialReserveCents: 50_000,
  missingData: [],
  transactions: [
    { id: 'rent', amount_cents: 80_000, kind: 'expense', occurred_on: '2027-01-03', due_on: '2027-01-03', status: 'planned', category: 'Renta', priority: 'essential', note: '', visibility: 'private' },
    { id: 'payday', amount_cents: 100_000, kind: 'income', occurred_on: '2027-01-10', due_on: '2027-01-10', status: 'planned', category: 'Nómina', priority: 'important', note: '', visibility: 'private' },
  ],
}

describe('cashflow engine', () => {
  it('orders dated events and carries the balance in integer cents', () => {
    expect(buildCashflowTimeline(snapshot, '2027-01-01', 15).map((point) => point.balanceCents))
      .toEqual([100_000, 20_000, 120_000])
  })

  it('detects an essential bill due before payday', () => {
    const result = evaluatePurchase(snapshot, { amountCents: 10_000, date: '2027-01-01' }, {
      asOfDate: '2027-01-01',
      horizonDays: 30,
    })
    expect(result.status).toBe('not_recommended')
    expect(result.affordableNow).toBe(false)
  })

  it('refuses to recommend if the starting balance is missing', () => {
    const result = evaluatePurchase({ ...snapshot, openingBalanceCents: null }, {
      amountCents: 5_000,
      date: '2027-01-01',
    }, { asOfDate: '2027-01-01' })
    expect(result.status).toBe('insufficient_data')
    expect(result.missingData).toContain('saldo inicial')
  })

  it('evaluates the selected purchase date over the full horizon', () => {
    const healthySnapshot = {
      ...snapshot,
      openingBalanceCents: 500_000,
      transactions: [
        { ...snapshot.transactions[0], amount_cents: 80_000 },
        { ...snapshot.transactions[1], amount_cents: 100_000 },
      ],
    }
    const result = evaluatePurchase(healthySnapshot, {
      amountCents: 10_000,
      date: '2027-01-10',
    }, { asOfDate: '2027-01-01', horizonDays: 30 })
    expect(result.status).toBe('viable')
    expect(result.affordableNow).toBe(true)
    expect(result.earliestSafeDate).toBe('2027-01-01')
  })

  it('does not silently approve purchases outside the projection horizon', () => {
    const result = evaluatePurchase(snapshot, {
      amountCents: 10_000,
      date: '2028-01-02',
    }, { asOfDate: '2027-01-01', horizonDays: 30 })
    expect(result.status).toBe('insufficient_data')
    expect(result.minimumProjectedBalanceCents).toBeNull()
  })

  it('finds the day after a future paycheck when same-day ordering is uncertain', () => {
    const result = evaluatePurchase(snapshot, {
      amountCents: 10_000,
      date: '2027-01-03',
    }, { asOfDate: '2027-01-01', horizonDays: 30 })
    expect(result.status).toBe('not_recommended')
    expect(result.earliestSafeDate).toBeNull()

    const largerBalance = { ...snapshot, openingBalanceCents: 150_000 }
    const afterPayday = evaluatePurchase(largerBalance, {
      amountCents: 90_000,
      date: '2027-01-01',
    }, { asOfDate: '2027-01-01', horizonDays: 30 })
    expect(afterPayday.earliestSafeDate).toBe('2027-01-11')
  })

  it('rejects duplicate transaction IDs and invalid calendar dates', () => {
    expect(() => buildCashflowTimeline({
      ...snapshot,
      transactions: [snapshot.transactions[0], snapshot.transactions[0]],
    }, '2027-01-01', 10)).toThrow('duplicados')
    expect(() => buildCashflowTimeline(snapshot, '2027-02-29', 10)).toThrow('Fecha inválida')
  })
})
