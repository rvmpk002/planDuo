export function mxnToCents(value: string): number {
  const trimmed = value.trim()
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error('Importe monetario inválido')
  }
  const negative = trimmed.startsWith('-')
  const [whole, decimal = ''] = (negative ? trimmed.slice(1) : trimmed).split('.')
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) throw new Error('Importe fuera de rango seguro')
  return negative ? -cents : cents
}

export function centsToMxn(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error('Centavos fuera de rango seguro')
  const negative = cents < 0
  const absolute = Math.abs(cents)
  const whole = Math.floor(absolute / 100)
  const decimal = String(absolute % 100).padStart(2, '0')
  return `${negative ? '-' : ''}${whole}.${decimal}`
}
