export type TransactionKind = 'income' | 'expense' | 'transfer'
export type TransactionStatus = 'planned' | 'posted' | 'cancelled'
export type Priority = 'essential' | 'commitment' | 'important' | 'optional'
export type RecurrenceCadence = 'weekly' | 'biweekly' | 'monthly' | 'yearly'

export type RecurrenceRule = {
  id: string
  amount_cents: number
  kind: Exclude<TransactionKind, 'transfer'>
  cadence: RecurrenceCadence
  starts_on: string
  ends_on: string | null
  category: string
  priority: Priority
  visibility: 'private' | 'shared'
}

export type FinancialPlanItem = {
  id: string
  entity_type: 'debt' | 'goal'
  name: string
  principal_cents: number | null
  annual_rate_bps: number | null
  min_payment_cents: number | null
  monthly_fee_cents: number | null
  due_day: number | null
  target_cents: number | null
  saved_cents: number
  target_date: string | null
  priority: Priority | null
  status: string
  visibility: 'private' | 'shared'
}

export type DebtPayoffResult = {
  status: 'paid_off' | 'payment_too_low' | 'horizon_exceeded'
  months: number
  payoffDate: string | null
  totalInterestCents: number
  totalFeesCents: number
  totalPaidCents: number
  assumptions: string[]
}

export type FinanceTransaction = {
  id: string
  amount_cents: number
  kind: TransactionKind
  occurred_on: string
  due_on: string | null
  status: TransactionStatus
  category: string
  priority: Priority
  note: string
  visibility: 'private' | 'shared'
  sourceRecurrenceId?: string
}

export type FinanceSnapshot = {
  openingBalanceCents: number | null
  essentialReserveCents: number | null
  transactions: FinanceTransaction[]
  missingData: string[]
}

export type PurchaseEvaluation = {
  status: 'viable' | 'adjustments' | 'not_recommended' | 'insufficient_data'
  affordableNow: boolean
  earliestSafeDate: string | null
  minimumProjectedBalanceCents: number | null
  requiredReserveCents: number | null
  reasons: string[]
  assumptions: string[]
  missingData: string[]
}
