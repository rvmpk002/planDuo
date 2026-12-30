import { describe, expect, it } from 'vitest'
import { financeExportCsv, financeExportJson, transactionsToCsv } from '../../src/domain/privacy/export'
import type { FinanceTransaction, FinancialPlanItem, RecurrenceRule } from '../../src/domain/finance/types'

const transaction: FinanceTransaction = {
  id: 'transaction-1',
  amount_cents: 12_345,
  kind: 'expense',
  occurred_on: '2026-12-29',
  due_on: null,
  status: 'posted',
  category: 'Comida',
  priority: 'essential',
  note: '=HYPERLINK("https://example.test")',
  visibility: 'private',
}
const recurrenceRule: RecurrenceRule = {
  id: 'monthly-rent',
  amount_cents: 180_000,
  kind: 'expense',
  cadence: 'monthly',
  starts_on: '2027-01-31',
  ends_on: null,
  category: 'Renta',
  priority: 'essential',
  visibility: 'shared',
}
const financialPlanItem: FinancialPlanItem = {
  id: 'travel-goal',
  entity_type: 'goal',
  name: 'Viaje',
  principal_cents: null,
  annual_rate_bps: null,
  min_payment_cents: null,
  monthly_fee_cents: null,
  due_day: null,
  target_cents: 500_000,
  saved_cents: 125_000,
  target_date: '2027-12-01',
  priority: 'important',
  status: 'active',
  visibility: 'private',
}

describe('privacy exports', () => {
  it('exports exact currency and prevents spreadsheet formula execution', () => {
    const csv = transactionsToCsv([transaction])
    expect(csv).toContain('"123.45"')
    expect(csv).toContain(`"'=HYPERLINK(""https://example.test"")"`)
  })

  it('exports persisted plans without duplicating virtual occurrences as transactions', () => {
    const exported = JSON.parse(financeExportJson({
      exportedAt: '2027-01-01T00:00:00.000Z',
      currency: 'MXN',
      openingBalanceCents: 100_000,
      transactions: [transaction],
      recurrenceRules: [recurrenceRule],
      financialPlanItems: [financialPlanItem],
    })) as { transactions: FinanceTransaction[]; recurrence_rules: RecurrenceRule[]; financial_plan_items: FinancialPlanItem[] }
    expect(exported.transactions).toEqual([transaction])
    expect(exported.recurrence_rules).toEqual([recurrenceRule])
    expect(exported.financial_plan_items).toEqual([financialPlanItem])
  })

  it('exports transactions, scheduled payments, and plans to a single safe CSV', () => {
    const csv = financeExportCsv({
      transactions: [transaction],
      recurrenceRules: [recurrenceRule],
      financialPlanItems: [financialPlanItem],
    })

    expect(csv).toContain('"Movimiento"')
    expect(csv).toContain('"Recurrencia"')
    expect(csv).toContain('"Meta"')
    expect(csv).toContain(`"'=HYPERLINK(""https://example.test"")"`)
  })
})
