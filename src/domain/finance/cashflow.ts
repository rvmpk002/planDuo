import type { FinanceSnapshot, FinanceTransaction, PurchaseEvaluation } from './types'

const DAY_MS = 86_400_000

function parseDate(date: string): number {
  const parsed = Date.parse(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    throw new Error(`Fecha inválida: ${date}`)
  }
  return parsed
}

function addCents(left: number, right: number) {
  const result = left + right
  if (!Number.isSafeInteger(result)) throw new Error('La proyección excede el rango seguro de centavos')
  return result
}

function dateString(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10)
}

function flowOf(transaction: FinanceTransaction): number {
  if (!Number.isSafeInteger(transaction.amount_cents) || transaction.amount_cents < 0) {
    throw new Error('Movimiento con importe inválido')
  }
  if (transaction.status === 'cancelled' || transaction.kind === 'transfer') return 0
  const amount = transaction.amount_cents
  return transaction.kind === 'income' ? amount : -amount
}

function dateOf(transaction: FinanceTransaction) {
  return transaction.status === 'posted'
    ? transaction.occurred_on
    : transaction.due_on ?? transaction.occurred_on
}

export function getCurrentBalanceCents(snapshot: FinanceSnapshot, asOfDate: string): number {
  if (snapshot.openingBalanceCents === null) throw new Error('Falta el saldo inicial')
  if (!Number.isSafeInteger(snapshot.openingBalanceCents)) throw new Error('Saldo inicial inválido')
  const ids = new Set<string>()
  for (const transaction of snapshot.transactions) {
    if (ids.has(transaction.id)) throw new Error('Hay movimientos duplicados en la proyección')
    ids.add(transaction.id)
  }
  return snapshot.transactions.reduce((balance, transaction) => {
    const date = dateOf(transaction)
    return transaction.status === 'posted' && date <= asOfDate
      ? addCents(balance, flowOf(transaction))
      : balance
  }, snapshot.openingBalanceCents)
}

function timeline(
  snapshot: FinanceSnapshot,
  fromDate: string,
  throughDate: string,
  purchases?: { amountCents: number; date: string }[],
) {
  if (snapshot.openingBalanceCents === null) return null
  const from = parseDate(fromDate)
  const through = parseDate(throughDate)
  if (through < from) throw new Error('El horizonte debe terminar después de la fecha inicial')

  const grouped = new Map<number, { outflowsCents: number; inflowsCents: number }>()
  const addFlow = (timestamp: number, flowCents: number) => {
    const bucket = grouped.get(timestamp) ?? { outflowsCents: 0, inflowsCents: 0 }
    if (flowCents < 0) bucket.outflowsCents = addCents(bucket.outflowsCents, flowCents)
    else bucket.inflowsCents = addCents(bucket.inflowsCents, flowCents)
    grouped.set(timestamp, bucket)
  }
  for (const transaction of snapshot.transactions) {
    if (transaction.status === 'cancelled') continue
    let timestamp = parseDate(dateOf(transaction))
    if (transaction.status === 'posted' && timestamp <= from) continue
    if (transaction.status === 'planned' && timestamp < from) timestamp = from
    if (timestamp < from || timestamp > through) continue
    addFlow(timestamp, flowOf(transaction))
  }
  for (const purchase of purchases ?? []) {
    const timestamp = parseDate(purchase.date)
    if (timestamp >= from && timestamp <= through) {
      addFlow(timestamp, -purchase.amountCents)
    }
  }

  const startingBalance = getCurrentBalanceCents(snapshot, fromDate)
  let runningBalance = startingBalance
  return [...grouped.entries()]
    .filter(([timestamp]) => timestamp >= from && timestamp <= through)
    .sort(([a], [b]) => a - b)
    .map(([timestamp, { outflowsCents, inflowsCents }]) => {
      runningBalance = addCents(runningBalance, outflowsCents)
      const minimumBalanceCents = runningBalance
      runningBalance = addCents(runningBalance, inflowsCents)
      return {
        date: dateString(timestamp),
        balanceCents: runningBalance,
        flowCents: outflowsCents + inflowsCents,
        minimumBalanceCents,
      }
    })
}

export function buildCashflowTimeline(snapshot: FinanceSnapshot, fromDate: string, horizonDays: number) {
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 366) {
    throw new Error('El horizonte debe ser de 1 a 366 días')
  }
  const from = parseDate(fromDate)
  const through = dateString(from + horizonDays * DAY_MS)
  if (snapshot.openingBalanceCents === null) return []

  let balance = getCurrentBalanceCents(snapshot, fromDate)
  const events = snapshot.transactions
    .filter((transaction) => transaction.status !== 'cancelled')
    .map((transaction) => ({
      date: dateOf(transaction),
      transaction,
    }))
    .filter(({ date, transaction }) =>
      (date >= fromDate || (date < fromDate && transaction.status === 'planned')) && date <= through,
    )
    .map((event) => ({ ...event, date: event.date < fromDate ? fromDate : event.date }))
    .filter(({ transaction, date }) => !(transaction.status === 'posted' && date === fromDate))
    .sort((a, b) => a.date.localeCompare(b.date))

  const result = [{ date: fromDate, balanceCents: balance, flowCents: 0 }]
  for (const event of events) {
    const flowCents = flowOf(event.transaction)
    balance = addCents(balance, flowCents)
    result.push({ date: event.date, balanceCents: balance, flowCents })
  }
  return result
}

export function evaluatePurchase(
  snapshot: FinanceSnapshot,
  purchase: { amountCents: number; date: string },
  rules: { asOfDate: string; horizonDays?: number } = { asOfDate: new Date().toISOString().slice(0, 10) },
): PurchaseEvaluation {
  return evaluatePurchaseSchedule(snapshot, [{ amountCents: purchase.amountCents, date: purchase.date }], rules)
}

export function evaluatePurchaseSchedule(
  snapshot: FinanceSnapshot,
  purchases: { amountCents: number; date: string }[],
  rules: { asOfDate: string; horizonDays?: number } = { asOfDate: new Date().toISOString().slice(0, 10) },
): PurchaseEvaluation {
  if (purchases.length === 0 || purchases.some((purchase) =>
    !Number.isSafeInteger(purchase.amountCents) || purchase.amountCents <= 0,
  )) {
    throw new Error('El plan debe contener pagos positivos expresados en centavos.')
  }
  const sortedPurchases = [...purchases].sort((a, b) => a.date.localeCompare(b.date))
  const horizonDays = rules.horizonDays ?? 365
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 366) {
    throw new Error('El horizonte debe ser de 1 a 366 días')
  }
  const missingData = [...snapshot.missingData]
  if (snapshot.openingBalanceCents === null && !missingData.includes('saldo inicial')) {
    missingData.push('saldo inicial')
  }
  if (snapshot.essentialReserveCents === null && !missingData.includes('reserva recomendada')) {
    missingData.push('reserva recomendada')
  }
  if (missingData.length > 0) {
    return {
      status: 'insufficient_data',
      affordableNow: false,
      earliestSafeDate: null,
      minimumProjectedBalanceCents: null,
      requiredReserveCents: snapshot.essentialReserveCents,
      reasons: ['Faltan datos para evaluar la compra con seguridad.'],
      assumptions: [],
      missingData,
    }
  }

  const reserve = snapshot.essentialReserveCents!
  const asOf = parseDate(rules.asOfDate)
  const through = dateString(asOf + horizonDays * DAY_MS)
  const desiredDate = sortedPurchases[0].date
  if (parseDate(desiredDate) < asOf) throw new Error('La fecha de compra no puede ser anterior a hoy')
  if (parseDate(sortedPurchases[sortedPurchases.length - 1].date) > parseDate(through)) {
    return {
      status: 'insufficient_data',
      affordableNow: false,
      earliestSafeDate: null,
      minimumProjectedBalanceCents: null,
      requiredReserveCents: reserve,
      reasons: ['El calendario completo de pagos queda fuera del horizonte evaluado.'],
      assumptions: [],
      missingData: ['un horizonte que incluya todos los pagos del plan'],
    }
  }
  const balanceIsSafe = (date: string) => {
    const dateOffset = parseDate(date) - parseDate(desiredDate)
    const shiftedPurchases = sortedPurchases.map((purchase) => ({
      amountCents: purchase.amountCents,
      date: dateString(parseDate(purchase.date) + dateOffset),
    }))
    const projected = timeline(snapshot, rules.asOfDate, through, shiftedPurchases)
    const minimum = Math.min(getCurrentBalanceCents(snapshot, rules.asOfDate), ...(projected ?? []).map((point) => point.minimumBalanceCents))
    return { safe: minimum >= reserve, minimum }
  }

  const nowResult = balanceIsSafe(rules.asOfDate)
  const selectedDateResult = balanceIsSafe(desiredDate)
  const candidates = new Set<string>([rules.asOfDate])
  for (const transaction of snapshot.transactions) {
    const date = dateOf(transaction)
    if (date >= rules.asOfDate && date <= through && transaction.kind === 'income' && transaction.status !== 'cancelled') {
      candidates.add(date)
      const nextDay = dateString(parseDate(date) + DAY_MS)
      const duration = parseDate(sortedPurchases[sortedPurchases.length - 1].date) - parseDate(desiredDate)
      if (dateString(parseDate(nextDay) + duration) <= through) candidates.add(nextDay)
    }
  }
  const orderedCandidates = [...candidates].sort((a, b) => a.localeCompare(b))
  const earliestSafeDate = orderedCandidates.find((date) => balanceIsSafe(date).safe) ?? null
  if (selectedDateResult.safe) {
    return {
      status: 'viable',
      affordableNow: nowResult.safe,
      earliestSafeDate: earliestSafeDate ?? desiredDate,
      minimumProjectedBalanceCents: selectedDateResult.minimum,
      requiredReserveCents: reserve,
      reasons: [nowResult.safe
        ? 'La proyección conserva la reserva recomendada si inicias el plan hoy.'
        : 'La proyección conserva la reserva recomendada para la fecha elegida.'],
      assumptions: ['Se incluyen únicamente movimientos registrados y no cancelados.'],
      missingData: [],
    }
  }

  return {
    status: earliestSafeDate ? 'adjustments' : 'not_recommended',
    affordableNow: false,
    earliestSafeDate,
    minimumProjectedBalanceCents: selectedDateResult.minimum,
    requiredReserveCents: reserve,
    reasons: [earliestSafeDate
      ? 'La compra no conserva la reserva en esta fecha; podría ser viable después.'
      : 'No se encontró una fecha que conserve la reserva dentro del horizonte evaluado.'],
    assumptions: ['No se proyectan movimientos recurrentes que aún no estén registrados.'],
    missingData: [],
  }
}

