import type { FinanceTransaction, RecurrenceRule } from './types'

const DAY_MS = 86_400_000

function parseDate(date: string): number {
  const parsed = Date.parse(`${date}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    throw new Error(`Fecha inválida: ${date}`)
  }
  return parsed
}

function dateString(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

function monthDate(startYear: number, startMonth: number, day: number, monthOffset: number) {
  const monthIndex = startYear * 12 + startMonth + monthOffset
  const year = Math.floor(monthIndex / 12)
  const month = monthIndex % 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return dateString(Date.UTC(year, month, Math.min(day, lastDay)))
}

function firstIndex(rule: RecurrenceRule, from: string) {
  if (rule.cadence === 'weekly' || rule.cadence === 'biweekly') {
    const interval = rule.cadence === 'weekly' ? 7 : 14
    const daysSinceStart = Math.ceil((parseDate(from) - parseDate(rule.starts_on)) / DAY_MS)
    return Math.max(0, Math.ceil(daysSinceStart / interval))
  }
  if (rule.cadence === 'monthly') {
    const start = new Date(parseDate(rule.starts_on))
    const current = new Date(parseDate(from))
    const monthsSinceStart = (current.getUTCFullYear() - start.getUTCFullYear()) * 12
      + current.getUTCMonth() - start.getUTCMonth()
    return Math.max(0, monthsSinceStart)
  }
  return Math.max(0, new Date(parseDate(from)).getUTCFullYear() - new Date(parseDate(rule.starts_on)).getUTCFullYear())
}

function occurrenceAt(rule: RecurrenceRule, index: number) {
  const start = new Date(parseDate(rule.starts_on))
  if (rule.cadence === 'weekly' || rule.cadence === 'biweekly') {
    const interval = rule.cadence === 'weekly' ? 7 : 14
    return dateString(parseDate(rule.starts_on) + interval * index * DAY_MS)
  }
  if (rule.cadence === 'monthly') {
    return monthDate(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), index)
  }
  const year = start.getUTCFullYear() + index
  const lastDay = new Date(Date.UTC(year, start.getUTCMonth() + 1, 0)).getUTCDate()
  return dateString(Date.UTC(year, start.getUTCMonth(), Math.min(start.getUTCDate(), lastDay)))
}

export function expandRecurrenceRules(
  rules: RecurrenceRule[],
  fromDate: string,
  horizonDays: number,
): FinanceTransaction[] {
  const from = parseDate(fromDate)
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 366) {
    throw new Error('El horizonte debe ser de 1 a 366 días')
  }
  const through = dateString(from + horizonDays * DAY_MS)
  const occurrences: FinanceTransaction[] = []

  for (const rule of rules) {
    const starts = parseDate(rule.starts_on)
    const ends = rule.ends_on === null ? null : parseDate(rule.ends_on)
    if (ends !== null && ends < starts) throw new Error('La fecha final no puede ser anterior a la fecha inicial')
    if (!Number.isSafeInteger(rule.amount_cents) || rule.amount_cents <= 0) {
      throw new Error('El importe recurrente debe ser positivo y estar expresado en centavos')
    }

    let index = firstIndex(rule, fromDate)
    let date = occurrenceAt(rule, index)
    while (date < fromDate) {
      index += 1
      date = occurrenceAt(rule, index)
    }
    while (date <= through && (ends === null || date <= rule.ends_on!)) {
      occurrences.push({
        id: `${rule.id}:${date}`,
        amount_cents: rule.amount_cents,
        kind: rule.kind,
        occurred_on: date,
        due_on: date,
        status: 'planned',
        category: rule.category,
        priority: rule.priority,
        note: '',
        visibility: rule.visibility,
        sourceRecurrenceId: rule.id,
      })
      index += 1
      date = occurrenceAt(rule, index)
    }
  }

  return occurrences.sort((left, right) => left.occurred_on.localeCompare(right.occurred_on))
}
