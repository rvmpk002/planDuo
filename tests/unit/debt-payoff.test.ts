import { describe, expect, it } from 'vitest'
import { simulateDebtPayoff } from '../../src/domain/finance/debt-payoff'

describe('debt payoff estimator', () => {
  it('estimates months and adjusts the final payment with no interest', () => {
    const result = simulateDebtPayoff({
      principalCents: 10_000,
      annualRateBps: 0,
      paymentCents: 4_000,
      firstPaymentDate: '2027-01-31',
      dueDay: 31,
    })
    expect(result).toMatchObject({
      status: 'paid_off',
      months: 3,
      payoffDate: '2027-03-31',
      totalInterestCents: 0,
      totalPaidCents: 10_000,
    })
  })

  it('clamps a monthly due date to the final day of shorter months', () => {
    const result = simulateDebtPayoff({
      principalCents: 10_000,
      annualRateBps: 0,
      paymentCents: 5_000,
      firstPaymentDate: '2027-01-31',
      dueDay: 31,
    })
    expect(result.payoffDate).toBe('2027-02-28')
  })

  it('does not claim payoff when a payment fails to cover interest', () => {
    const result = simulateDebtPayoff({
      principalCents: 10_000,
      annualRateBps: 12_000,
      paymentCents: 999,
      firstPaymentDate: '2027-01-15',
    })
    expect(result.status).toBe('payment_too_low')
    expect(result.totalInterestCents).toBe(1_000)
    expect(result.payoffDate).toBeNull()
  })

  it('rounds monthly interest upward to the cent', () => {
    const result = simulateDebtPayoff({
      principalCents: 1,
      annualRateBps: 1,
      paymentCents: 1,
      firstPaymentDate: '2027-01-15',
    })
    expect(result.status).toBe('payment_too_low')
    expect(result.totalInterestCents).toBe(1)
  })

  it('reports when the 600-month horizon is not enough', () => {
    const result = simulateDebtPayoff({
      principalCents: 1_000,
      annualRateBps: 0,
      paymentCents: 1,
      firstPaymentDate: '2027-01-01',
      maxMonths: 2,
    })
    expect(result).toMatchObject({ status: 'horizon_exceeded', months: 2, payoffDate: null })
  })

  it('reports the zero-rate assumption when no rate was entered', () => {
    const result = simulateDebtPayoff({
      principalCents: 5_000,
      annualRateBps: null,
      paymentCents: 5_000,
      firstPaymentDate: '2027-01-01',
    })
    expect(result.status).toBe('paid_off')
    expect(result.assumptions[0]).toContain('0%')
  })

  it('rejects payments below a recorded minimum', () => {
    expect(() => simulateDebtPayoff({
      principalCents: 10_000,
      annualRateBps: null,
      paymentCents: 1_000,
      minimumPaymentCents: 1_500,
      firstPaymentDate: '2027-01-01',
    })).toThrow('menor al pago mínimo')
  })

  it('counts recurring fees and applies a future rate change at the configured payment', () => {
    const result = simulateDebtPayoff({
      principalCents: 20_000,
      annualRateBps: 0,
      paymentCents: 6_000,
      monthlyFeeCents: 200,
      futureAnnualRateBps: 1_200,
      rateChangeAfterMonths: 2,
      firstPaymentDate: '2027-01-15',
    })

    expect(result.status).toBe('paid_off')
    expect(result.totalFeesCents).toBeGreaterThan(0)
    expect(result.totalInterestCents).toBeGreaterThan(0)
    expect(result.assumptions.some((assumption) => assumption.includes('cambia a 12%'))).toBe(true)
  })

  it('requires both the future rate and its transition month', () => {
    expect(() => simulateDebtPayoff({
      principalCents: 10_000,
      annualRateBps: 0,
      paymentCents: 2_000,
      futureAnnualRateBps: 1_000,
      firstPaymentDate: '2027-01-01',
    })).toThrow('Indica tanto la tasa futura')
  })
})
