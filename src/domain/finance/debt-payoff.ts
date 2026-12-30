import type { DebtPayoffResult } from './types'

const MONTHLY_RATE_DENOMINATOR = 120_000n
const DEFAULT_MAX_MONTHS = 600

function parseDate(date: string): number {
  const parsed = Date.parse(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    throw new Error(`Fecha inválida: ${date}`)
  }
  return parsed
}

function dateForPaymentMonth(baseDate: string, day: number, monthOffset: number) {
  const start = new Date(parseDate(baseDate))
  const monthIndex = start.getUTCFullYear() * 12 + start.getUTCMonth() + monthOffset
  const year = Math.floor(monthIndex / 12)
  const month = monthIndex % 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

function safeNumber(value: bigint, label: string) {
  const number = Number(value)
  if (!Number.isSafeInteger(number)) throw new Error(`${label} excede el rango seguro de centavos.`)
  return number
}

export function simulateDebtPayoff(input: {
  principalCents: number
  annualRateBps: number | null
  paymentCents: number
  minimumPaymentCents?: number | null
  monthlyFeeCents?: number
  futureAnnualRateBps?: number | null
  rateChangeAfterMonths?: number | null
  firstPaymentDate: string
  dueDay?: number | null
  maxMonths?: number
}): DebtPayoffResult {
  if (!Number.isSafeInteger(input.principalCents) || input.principalCents <= 0) {
    throw new Error('El saldo de deuda debe ser positivo y estar expresado en centavos.')
  }
  if (!Number.isSafeInteger(input.paymentCents) || input.paymentCents <= 0) {
    throw new Error('El pago mensual debe ser positivo y estar expresado en centavos.')
  }
  if (input.annualRateBps !== null && (!Number.isSafeInteger(input.annualRateBps) || input.annualRateBps < 0)) {
    throw new Error('La tasa anual debe ser cero o mayor y estar expresada en puntos base.')
  }
  if (input.minimumPaymentCents != null &&
    (!Number.isSafeInteger(input.minimumPaymentCents) || input.minimumPaymentCents < 0)) {
    throw new Error('El pago mínimo registrado no es válido.')
  }
  if (input.minimumPaymentCents != null && input.paymentCents < input.minimumPaymentCents) {
    throw new Error('El pago elegido es menor al pago mínimo registrado.')
  }
  const monthlyFeeCents = input.monthlyFeeCents ?? 0
  if (!Number.isSafeInteger(monthlyFeeCents) || monthlyFeeCents < 0) {
    throw new Error('La comisión mensual debe ser cero o mayor.')
  }
  if ((input.futureAnnualRateBps == null) !== (input.rateChangeAfterMonths == null)) {
    throw new Error('Indica tanto la tasa futura como el mes en que cambia.')
  }
  if (input.futureAnnualRateBps != null && (!Number.isSafeInteger(input.futureAnnualRateBps) || input.futureAnnualRateBps < 0)) {
    throw new Error('La tasa futura debe ser cero o mayor y estar expresada en puntos base.')
  }
  if (input.rateChangeAfterMonths != null &&
    (!Number.isInteger(input.rateChangeAfterMonths) || input.rateChangeAfterMonths < 1 || input.rateChangeAfterMonths > 599)) {
    throw new Error('El cambio de tasa debe ocurrir entre los meses 1 y 599.')
  }
  if (input.dueDay != null && (!Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31)) {
    throw new Error('El día de pago debe estar entre 1 y 31.')
  }
  const firstPaymentTimestamp = parseDate(input.firstPaymentDate)
  const maxMonths = input.maxMonths ?? DEFAULT_MAX_MONTHS
  if (!Number.isInteger(maxMonths) || maxMonths < 1 || maxMonths > DEFAULT_MAX_MONTHS) {
    throw new Error(`El horizonte debe ser de 1 a ${DEFAULT_MAX_MONTHS} meses.`)
  }

  const dueDay = input.dueDay ?? new Date(firstPaymentTimestamp).getUTCDate()
  const firstMonthDate = dateForPaymentMonth(input.firstPaymentDate, dueDay, 0)
  const monthOffset = firstMonthDate < input.firstPaymentDate ? 1 : 0
  const assumptions = [
    input.annualRateBps === null
      ? 'No se capturó una tasa anual; el escenario calcula 0% de interés.'
      : 'Se aplica la tasa anual registrada dividida entre 12, con capitalización mensual.',
    ...(input.futureAnnualRateBps == null
      ? []
      : [`La tasa cambia a ${input.futureAnnualRateBps / 100}% después de ${input.rateChangeAfterMonths} pagos.`]),
    monthlyFeeCents > 0
      ? 'Se agrega la comisión mensual capturada sin cobrar interés sobre ella.'
      : 'No se incluyen comisiones mensuales.',
    'No se incluyen impuestos, pagos variables ni otros cambios de tasa.',
    'El pago se mantiene fijo cada mes y el último se ajusta al saldo restante.',
    'El interés de cada mes se redondea hacia arriba al centavo.',
  ]

  let balance = BigInt(input.principalCents)
  let totalInterest = 0n
  let totalFees = 0n
  let totalPaid = 0n
  for (let month = 0; month < maxMonths; month += 1) {
    const elapsedMonth = monthOffset + month
    const paymentDate = dateForPaymentMonth(input.firstPaymentDate, dueDay, elapsedMonth)
    const annualRateBps = input.futureAnnualRateBps != null &&
      input.rateChangeAfterMonths != null &&
      month >= input.rateChangeAfterMonths
      ? input.futureAnnualRateBps
      : input.annualRateBps ?? 0
    const rateBps = BigInt(annualRateBps)
    const numerator = balance * rateBps
    const interest = (numerator + MONTHLY_RATE_DENOMINATOR - 1n) / MONTHLY_RATE_DENOMINATOR
    totalInterest += interest
    const fee = BigInt(monthlyFeeCents)
    const amountDue = balance + interest + fee
    totalFees += fee
    if (BigInt(input.paymentCents) <= interest + fee) {
      return {
        status: 'payment_too_low',
        months: month + 1,
        payoffDate: null,
        totalInterestCents: safeNumber(totalInterest, 'El interés total'),
        totalFeesCents: safeNumber(totalFees, 'Las comisiones totales'),
        totalPaidCents: safeNumber(totalPaid + BigInt(input.paymentCents), 'El total pagado'),
        assumptions,
      }
    }

    const payment = BigInt(input.paymentCents) < amountDue ? BigInt(input.paymentCents) : amountDue
    totalPaid += payment
    balance = amountDue - payment
    if (balance === 0n) {
      return {
        status: 'paid_off',
        months: month + 1,
        payoffDate: paymentDate,
        totalInterestCents: safeNumber(totalInterest, 'El interés total'),
        totalFeesCents: safeNumber(totalFees, 'Las comisiones totales'),
        totalPaidCents: safeNumber(totalPaid, 'El total pagado'),
        assumptions,
      }
    }
  }

  return {
    status: 'horizon_exceeded',
    months: maxMonths,
    payoffDate: null,
    totalInterestCents: safeNumber(totalInterest, 'El interés total'),
    totalFeesCents: safeNumber(totalFees, 'Las comisiones totales'),
    totalPaidCents: safeNumber(totalPaid, 'El total pagado'),
    assumptions,
  }
}
