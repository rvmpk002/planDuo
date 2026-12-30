import type { FinanceSnapshot, PurchaseEvaluation } from './types'
import { evaluatePurchaseSchedule } from './cashflow'

const MONTHLY_RATE_DENOMINATOR = 120_000n

function parseDate(date: string) {
  const timestamp = Date.parse(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error(`Fecha inválida: ${date}`)
  }
  return timestamp
}

function monthlyDate(firstDate: string, monthOffset: number) {
  const start = new Date(parseDate(firstDate))
  const monthIndex = start.getUTCFullYear() * 12 + start.getUTCMonth() + monthOffset
  const year = Math.floor(monthIndex / 12)
  const month = monthIndex % 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay))).toISOString().slice(0, 10)
}

function safeNumber(value: bigint, label: string) {
  const number = Number(value)
  if (!Number.isSafeInteger(number)) throw new Error(`${label} excede el rango seguro de centavos.`)
  return number
}

function createAmortization(principalCents: number, annualRateBps: number, months: number) {
  const principal = BigInt(principalCents)
  const rateBps = BigInt(annualRateBps)

  function simulate(paymentCents: bigint) {
    let balance = principal
    let totalInterest = 0n
    const payments: number[] = []
    for (let month = 0; month < months && balance > 0n; month += 1) {
      const interest = (balance * rateBps + MONTHLY_RATE_DENOMINATOR - 1n) / MONTHLY_RATE_DENOMINATOR
      const amountDue = balance + interest
      if (paymentCents <= interest) return null
      const payment = paymentCents < amountDue ? paymentCents : amountDue
      balance = amountDue - payment
      totalInterest += interest
      payments.push(safeNumber(payment, 'La mensualidad'))
    }
    return balance === 0n ? { payments, totalInterest } : null
  }

  let low = (principal + BigInt(months) - 1n) / BigInt(months)
  let high = principal + (principal * rateBps * BigInt(months) / MONTHLY_RATE_DENOMINATOR) + 1n
  while (simulate(high) === null) {
    high *= 2n
    if (high > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('La mensualidad excede el rango seguro de centavos.')
  }
  while (low < high) {
    const middle = (low + high) / 2n
    if (simulate(middle) === null) low = middle + 1n
    else high = middle
  }

  const result = simulate(low)
  if (!result) throw new Error('No se pudo calcular el plan de pagos.')
  return {
    monthlyPaymentCents: safeNumber(low, 'La mensualidad'),
    payments: result.payments,
    totalInterestCents: safeNumber(result.totalInterest, 'El interés total'),
  }
}

export function simulateInstallmentPurchase(input: {
  priceCents: number
  downPaymentCents: number
  annualRateBps: number
  installmentCount: number
  firstPaymentDate: string
  upfrontFeeCents?: number
  monthlyFeeCents?: number
}) {
  if (!Number.isSafeInteger(input.priceCents) || input.priceCents <= 0) {
    throw new Error('El precio debe ser positivo y estar expresado en centavos.')
  }
  if (!Number.isSafeInteger(input.downPaymentCents) || input.downPaymentCents < 0 || input.downPaymentCents >= input.priceCents) {
    throw new Error('El anticipo debe ser cero o mayor y menor que el precio.')
  }
  if (!Number.isSafeInteger(input.annualRateBps) || input.annualRateBps < 0 || input.annualRateBps > 1_000_000) {
    throw new Error('La tasa anual debe estar entre 0% y 10,000%.')
  }
  if (!Number.isInteger(input.installmentCount) || input.installmentCount < 1 || input.installmentCount > 60) {
    throw new Error('El plazo debe ser de 1 a 60 mensualidades.')
  }
  for (const [label, value] of [
    ['La comisión inicial', input.upfrontFeeCents ?? 0],
    ['La comisión mensual', input.monthlyFeeCents ?? 0],
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} debe ser cero o mayor.`)
  }
  parseDate(input.firstPaymentDate)

  const amortization = createAmortization(
    input.priceCents - input.downPaymentCents,
    input.annualRateBps,
    input.installmentCount,
  )
  const upfrontFeeCents = input.upfrontFeeCents ?? 0
  const monthlyFeeCents = input.monthlyFeeCents ?? 0
  const payments = [
    ...(input.downPaymentCents + upfrontFeeCents > 0
      ? [{ amountCents: input.downPaymentCents + upfrontFeeCents, date: input.firstPaymentDate }]
      : []),
    ...amortization.payments.map((paymentCents, index) => ({
      amountCents: safeNumber(BigInt(paymentCents) + BigInt(monthlyFeeCents), 'La mensualidad y comisión'),
      date: monthlyDate(input.firstPaymentDate, index),
    })),
  ]

  return {
    payments,
    monthlyPaymentCents: safeNumber(BigInt(amortization.monthlyPaymentCents) + BigInt(monthlyFeeCents), 'La mensualidad y comisión'),
    totalInterestCents: amortization.totalInterestCents,
    totalFeesCents: safeNumber(
      BigInt(upfrontFeeCents) + BigInt(monthlyFeeCents) * BigInt(amortization.payments.length),
      'Las comisiones totales',
    ),
    totalCostCents: safeNumber(
      BigInt(input.priceCents) + BigInt(amortization.totalInterestCents) + BigInt(upfrontFeeCents)
        + BigInt(monthlyFeeCents) * BigInt(amortization.payments.length),
      'El costo total',
    ),
    assumptions: [
      'Se usa una tasa anual fija dividida entre 12; el interés mensual se redondea hacia arriba al centavo.',
      'La cuota se mantiene fija y la última se ajusta al saldo restante.',
      'Las comisiones se agregan al flujo, pero no se financian ni generan interés.',
    ],
  }
}

export function evaluateInstallmentPurchase(
  snapshot: FinanceSnapshot,
  input: Parameters<typeof simulateInstallmentPurchase>[0],
  rules: { asOfDate: string; horizonDays?: number },
): { evaluation: PurchaseEvaluation; plan: ReturnType<typeof simulateInstallmentPurchase> } {
  const plan = simulateInstallmentPurchase(input)
  const evaluation = evaluatePurchaseSchedule(snapshot, plan.payments, rules)
  return { evaluation, plan }
}
