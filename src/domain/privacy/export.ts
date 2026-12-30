import { centsToMxn } from '../finance/money'
import type { FinanceTransaction, FinancialPlanItem, RecurrenceRule } from '../finance/types'

function csvCell(value: string) {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safeValue.replaceAll('"', '""')}"`
}

export function transactionsToCsv(transactions: FinanceTransaction[]) {
  const rows = [
    ['Tipo', 'Importe MXN', 'Fecha', 'Categoría', 'Prioridad', 'Visibilidad', 'Estado', 'Nota'],
    ...transactions.map((transaction) => [
      transaction.kind,
      centsToMxn(transaction.amount_cents),
      transaction.due_on ?? transaction.occurred_on,
      transaction.category,
      transaction.priority,
      transaction.visibility,
      transaction.status,
      transaction.note,
    ]),
  ]
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
}

export function financeExportJson(input: {
  exportedAt: string
  currency: 'MXN'
  openingBalanceCents: number | null
  transactions: FinanceTransaction[]
  recurrenceRules?: RecurrenceRule[]
  financialPlanItems?: FinancialPlanItem[]
}) {
  return JSON.stringify({
    exported_at: input.exportedAt,
    currency: input.currency,
    opening_balance_cents: input.openingBalanceCents,
    transactions: input.transactions,
    recurrence_rules: input.recurrenceRules ?? [],
    financial_plan_items: input.financialPlanItems ?? [],
  }, null, 2)
}
