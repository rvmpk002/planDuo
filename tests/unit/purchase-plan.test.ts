import { describe, expect, it } from 'vitest'
import { evaluateInstallmentPurchase, simulateInstallmentPurchase } from '../../src/domain/finance/purchase-plan'
import type { FinanceSnapshot } from '../../src/domain/finance/types'

const snapshot: FinanceSnapshot = {
  openingBalanceCents: 2_000_000,
  essentialReserveCents: 500_000,
  transactions: [
    { id: 'income', amount_cents: 800_000, kind: 'income', occurred_on: '2027-01-15', due_on: '2027-01-15', status: 'planned', category: 'Nómina', priority: 'important', note: '', visibility: 'private' },
    { id: 'rent', amount_cents: 300_000, kind: 'expense', occurred_on: '2027-01-01', due_on: '2027-01-01', status: 'planned', category: 'Renta', priority: 'essential', note: '', visibility: 'private' },
  ],
  missingData: [],
}

describe('installment purchase scenarios', () => {
  it('calculates interest, fees, and a month-end payment schedule in cents', () => {
    const result = simulateInstallmentPurchase({
      priceCents: 100_000,
      downPaymentCents: 20_000,
      annualRateBps: 0,
      installmentCount: 4,
      firstPaymentDate: '2027-01-31',
      upfrontFeeCents: 500,
      monthlyFeeCents: 100,
    })

    expect(result.monthlyPaymentCents).toBe(20_100)
    expect(result.totalInterestCents).toBe(0)
    expect(result.totalFeesCents).toBe(900)
    expect(result.totalCostCents).toBe(100_900)
    expect(result.payments.map((payment) => payment.date)).toEqual([
      '2027-01-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30',
    ])
  })

  it('includes financed interest and does not approve an unsafe installment plan', () => {
    const result = evaluateInstallmentPurchase(snapshot, {
      priceCents: 1_000_000,
      downPaymentCents: 100_000,
      annualRateBps: 1_800,
      installmentCount: 12,
      firstPaymentDate: '2027-01-01',
    }, { asOfDate: '2027-01-01', horizonDays: 365 })

    expect(result.plan.totalInterestCents).toBeGreaterThan(0)
    expect(result.evaluation.status).toBe('viable')
    expect(result.plan.payments).toHaveLength(13)
  })

  it('refuses to claim a complete recommendation when installments exceed the horizon', () => {
    const result = evaluateInstallmentPurchase(snapshot, {
      priceCents: 1_000_000,
      downPaymentCents: 0,
      annualRateBps: 0,
      installmentCount: 24,
      firstPaymentDate: '2027-01-01',
    }, { asOfDate: '2027-01-01', horizonDays: 365 })

    expect(result.evaluation.status).toBe('insufficient_data')
    expect(result.evaluation.missingData).toContain('un horizonte que incluya todos los pagos del plan')
  })
})
