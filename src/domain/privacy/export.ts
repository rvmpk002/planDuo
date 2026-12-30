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

export function financeExportCsv(input: {
  transactions: FinanceTransaction[]
  recurrenceRules: RecurrenceRule[]
  financialPlanItems: FinancialPlanItem[]
}) {
  const rows = [
    ['Tipo de registro', 'ID', 'Nombre o categoría', 'Tipo', 'Importe MXN', 'Importe relacionado MXN', 'Tasa anual %', 'Fecha', 'Frecuencia', 'Prioridad', 'Visibilidad', 'Estado', 'Nota o supuestos'],
    ...input.transactions.map((transaction) => [
      'Movimiento',
      transaction.id,
      transaction.category,
      transaction.kind,
      centsToMxn(transaction.amount_cents),
      '',
      '',
      transaction.due_on ?? transaction.occurred_on,
      '',
      transaction.priority,
      transaction.visibility,
      transaction.status,
      transaction.note,
    ]),
    ...input.recurrenceRules.map((rule) => [
      'Recurrencia',
      rule.id,
      rule.category,
      rule.kind,
      centsToMxn(rule.amount_cents),
      '',
      '',
      rule.starts_on,
      rule.cadence,
      rule.priority,
      rule.visibility,
      rule.ends_on ? `Hasta ${rule.ends_on}` : 'Activa',
      '',
    ]),
    ...input.financialPlanItems.map((item) => [
      item.entity_type === 'debt' ? 'Deuda' : 'Meta',
      item.id,
      item.name,
      item.entity_type,
      item.principal_cents === null ? '' : centsToMxn(item.principal_cents),
      item.entity_type === 'debt'
        ? item.min_payment_cents === null ? '' : centsToMxn(item.min_payment_cents)
        : item.target_cents === null ? '' : centsToMxn(item.target_cents),
      item.annual_rate_bps === null ? '' : String(item.annual_rate_bps / 100),
      item.target_date ?? (item.due_day === null ? '' : `Día ${item.due_day}`),
      '',
      item.priority ?? '',
      item.visibility,
      item.status,
      item.monthly_fee_cents === null ? '' : `Comisión mensual MXN ${centsToMxn(item.monthly_fee_cents)}`,
    ]),
  ]
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
}
