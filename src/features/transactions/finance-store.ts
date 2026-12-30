import { useCallback, useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'
import { expandRecurrenceRules } from '../../domain/finance/recurrence'
import type { FinanceSnapshot, FinanceTransaction, FinancialPlanItem, Priority, RecurrenceCadence, RecurrenceRule, TransactionKind } from '../../domain/finance/types'

export type NewTransaction = {
  amountCents: number
  kind: Exclude<TransactionKind, 'transfer'>
  date: string
  category: string
  priority: Priority
  note: string
  visibility: 'private' | 'shared'
}

export type NewRecurrenceRule = {
  amountCents: number
  kind: Exclude<TransactionKind, 'transfer'>
  cadence: RecurrenceCadence
  startsOn: string
  endsOn: string | null
  category: string
  priority: Priority
  visibility: 'private' | 'shared'
}

export type NewFinancialPlanItem = Omit<FinancialPlanItem, 'id' | 'status'>

function safeCents(value: unknown, label: string, allowNegative = false) {
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || (!allowNegative && parsed < 0)) throw new Error(`${label} excede el rango seguro de centavos.`)
  return parsed
}

type StoreState = {
  transactions: FinanceTransaction[]
  recurrenceRules: RecurrenceRule[]
  financialPlanItems: FinancialPlanItem[]
  openingBalanceCents: number | null
  householdId: string | null
  accountId: string | null
}

type RawTransaction = {
  id: string
  amount_cents: number
  kind: FinanceTransaction['kind']
  occurred_on: string
  due_on: string | null
  status: FinanceTransaction['status']
  note: string | null
  visibility: FinanceTransaction['visibility']
  categories: { name: string; priority: Priority } | null
}

type RawRecurrenceRule = {
  id: string
  amount_cents: number
  kind: RecurrenceRule['kind']
  cadence: RecurrenceCadence
  starts_on: string
  ends_on: string | null
  visibility: RecurrenceRule['visibility']
  categories: { name: string; priority: Priority } | null
}

type RawFinancialPlanItem = FinancialPlanItem

function financeLoadErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  if (typeof error !== 'object' || error === null || !('message' in error) || typeof error.message !== 'string') {
    return 'No se pudieron cargar los datos.'
  }
  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''
  if ((code === '42703' || code === 'PGRST204') && error.message.includes('monthly_fee_cents')) {
    return 'La base de datos necesita la migración 202612300002_financial_planning.sql. Aplícala en Supabase y vuelve a intentar.'
  }
  return error.message
}

async function ensureCategory(householdId: string, input: NewTransaction) {
  if (!supabase) throw new Error('Supabase no está disponible.')
  const { data: existing, error: lookupError } = await supabase
    .from('categories')
    .select('id, priority')
    .eq('household_id', householdId)
    .eq('name', input.category)
    .eq('kind', input.kind)
    .maybeSingle()
  if (lookupError) throw lookupError
  if (existing) {
    if (existing.priority !== input.priority) {
      const { error: priorityError } = await supabase.from('categories')
        .update({ priority: input.priority })
        .eq('id', existing.id)
      if (priorityError) throw priorityError
    }
    return existing.id
  }
  const { data: category, error: insertError } = await supabase
    .from('categories')
    .insert({
      household_id: householdId,
      name: input.category,
      kind: input.kind,
      priority: input.priority,
    })
    .select('id')
    .single()
  if (insertError) throw insertError
  return category.id
}

function localDateOffset(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function validateRecurrenceInput(input: NewRecurrenceRule): NewRecurrenceRule {
  const category = input.category.trim()
  if (!category || category.length > 50) throw new Error('La categoría debe tener entre 1 y 50 caracteres.')
  expandRecurrenceRules([{
    id: 'validation',
    amount_cents: input.amountCents,
    kind: input.kind,
    cadence: input.cadence,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    category,
    priority: input.priority,
    visibility: input.visibility,
  }], input.startsOn, 1)
  return { ...input, category }
}

function validateFinancialPlanItem(input: NewFinancialPlanItem): NewFinancialPlanItem {
  const name = input.name.trim()
  if (!name || name.length > 80) throw new Error('El nombre debe tener entre 1 y 80 caracteres.')
  if (!Number.isSafeInteger(input.saved_cents) || input.saved_cents < 0) throw new Error('El ahorro debe ser cero o mayor.')
  if (input.entity_type === 'goal') {
    if (!Number.isSafeInteger(input.target_cents) || (input.target_cents ?? 0) <= 0) throw new Error('La meta debe tener un importe objetivo mayor a cero.')
    if (input.principal_cents !== null || input.annual_rate_bps !== null || input.min_payment_cents !== null || input.due_day !== null) {
      throw new Error('La meta contiene datos de deuda que no corresponden.')
    }
    if (input.monthly_fee_cents !== null) throw new Error('La meta contiene una comisión de deuda que no corresponde.')
    if (input.target_date && !z.iso.date().safeParse(input.target_date).success) throw new Error('La fecha objetivo no es válida.')
    if (!input.priority) throw new Error('Selecciona la prioridad de la meta.')
  } else {
    if (!Number.isSafeInteger(input.principal_cents) || (input.principal_cents ?? 0) <= 0) throw new Error('El saldo de la deuda debe ser mayor a cero.')
    if (input.target_cents !== null || input.target_date !== null || input.priority !== null || input.saved_cents !== 0) {
      throw new Error('La deuda contiene datos de una meta que no corresponden.')
    }
    if (input.annual_rate_bps !== null && (!Number.isSafeInteger(input.annual_rate_bps) || input.annual_rate_bps < 0)) {
      throw new Error('La tasa anual debe ser cero o mayor y tener hasta dos decimales porcentuales.')
    }
    if (input.annual_rate_bps !== null && input.annual_rate_bps > 2_147_483_647) {
      throw new Error('La tasa anual excede el rango permitido.')
    }
    if (input.min_payment_cents !== null && (!Number.isSafeInteger(input.min_payment_cents) || input.min_payment_cents < 0)) {
      throw new Error('El pago mínimo debe ser cero o mayor.')
    }
    if (input.monthly_fee_cents !== null &&
      (!Number.isSafeInteger(input.monthly_fee_cents) || input.monthly_fee_cents < 0)) {
      throw new Error('La comisión mensual debe ser cero o mayor.')
    }
    if (input.due_day !== null && (!Number.isInteger(input.due_day) || input.due_day < 1 || input.due_day > 31)) {
      throw new Error('El día de pago debe estar entre 1 y 31.')
    }
  }
  return { ...input, name }
}

function monthlyEssentialReserve(transactions: FinanceTransaction[]) {
  const today = localDateOffset(0)
  const limit = localDateOffset(30)
  const reserve = transactions.reduce((sum, transaction) => {
    const date = transaction.due_on ?? transaction.occurred_on
    return transaction.kind === 'expense' &&
      transaction.priority === 'essential' &&
      transaction.status === 'planned' &&
      date >= today &&
      date <= limit
      ? sum + transaction.amount_cents
      : sum
  }, 0)
  return reserve > 0 ? reserve : null
}

export function useFinanceStore(userId: string | null) {
  const [state, setState] = useState<StoreState>({ transactions: [], recurrenceRules: [], financialPlanItems: [], openingBalanceCents: null, householdId: null, accountId: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado. No se cargarán datos locales.')
      if (!supabase || !userId) throw new Error('Inicia sesión para consultar tus datos.')
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('current_household_id')
        .eq('id', userId)
        .single()
      if (profileError) throw profileError
      if (!profile.current_household_id) throw new Error('Elige o configura un hogar antes de continuar.')
      const { data: membership, error: membershipError } = await supabase
        .from('household_members')
        .select('household_id')
        .eq('user_id', userId)
        .eq('household_id', profile.current_household_id)
        .eq('status', 'active')
        .maybeSingle()
      if (membershipError) throw membershipError
      if (!membership) throw new Error('No encontramos un hogar activo. Completa el onboarding.')

      const { data: account, error: accountError } = await supabase
        .from('accounts')
        .select('id, opening_balance_cents')
        .eq('household_id', membership.household_id)
        .eq('owner_user_id', userId)
        .maybeSingle()
      if (accountError) throw accountError
      if (!account) throw new Error('No encontramos tu cuenta inicial. Vuelve a completar el onboarding.')

      const [transactionResult, recurrenceResult, planItemsResult] = await Promise.all([
        supabase
        .from('transactions')
        .select('id, amount_cents, kind, occurred_on, due_on, status, note, visibility, categories(name, priority)')
        .eq('household_id', membership.household_id)
        .order('occurred_on', { ascending: true }),
        supabase
          .from('recurrence_rules')
          .select('id, amount_cents, kind, cadence, starts_on, ends_on, visibility, categories(name, priority)')
          .eq('household_id', membership.household_id)
          .order('starts_on', { ascending: true }),
        supabase
          .from('debt_goals')
          .select('id, entity_type, name, principal_cents, annual_rate_bps, min_payment_cents, monthly_fee_cents, due_day, target_cents, saved_cents, target_date, priority, status, visibility')
          .eq('household_id', membership.household_id)
          .order('created_at', { ascending: true }),
      ])
      if (transactionResult.error) throw transactionResult.error
      if (recurrenceResult.error) throw recurrenceResult.error
      if (planItemsResult.error) throw planItemsResult.error
      const rows = (transactionResult.data ?? []) as unknown as RawTransaction[]
      const recurrenceRows = (recurrenceResult.data ?? []) as unknown as RawRecurrenceRule[]
      const planItemRows = (planItemsResult.data ?? []) as unknown as RawFinancialPlanItem[]
      const recurrenceRules = recurrenceRows.map((row) => ({
        id: row.id,
        amount_cents: safeCents(row.amount_cents, 'Movimiento recurrente'),
        kind: row.kind,
        cadence: row.cadence,
        starts_on: row.starts_on,
        ends_on: row.ends_on,
        category: row.categories?.name ?? 'Sin categoría',
        priority: row.categories?.priority ?? 'optional',
        visibility: row.visibility,
      }))
      expandRecurrenceRules(recurrenceRules, localDateOffset(0), 366)
      const financialPlanItems = planItemRows.map((row): FinancialPlanItem => ({
        ...row,
        principal_cents: row.principal_cents === null ? null : safeCents(row.principal_cents, 'Saldo de deuda'),
        annual_rate_bps: row.annual_rate_bps === null ? null : safeCents(row.annual_rate_bps, 'Tasa anual'),
        min_payment_cents: row.min_payment_cents === null ? null : safeCents(row.min_payment_cents, 'Pago mínimo'),
        monthly_fee_cents: row.monthly_fee_cents === null ? null : safeCents(row.monthly_fee_cents, 'Comisión mensual'),
        target_cents: row.target_cents === null ? null : safeCents(row.target_cents, 'Objetivo de ahorro'),
        saved_cents: safeCents(row.saved_cents, 'Ahorro'),
      }))
      setState({
        householdId: membership.household_id,
        accountId: account.id,
        openingBalanceCents: safeCents(account.opening_balance_cents, 'Saldo inicial', true),
        recurrenceRules,
        financialPlanItems,
        transactions: rows.map((row) => ({
          id: row.id,
          amount_cents: safeCents(row.amount_cents, 'Movimiento'),
          kind: row.kind,
          occurred_on: row.occurred_on,
          due_on: row.due_on,
          status: row.status,
          category: row.categories?.name ?? 'Sin categoría',
          priority: row.categories?.priority ?? 'optional',
          note: row.note ?? '',
          visibility: row.visibility,
        })),
      })
    } catch (loadError) {
      setError(financeLoadErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { void Promise.resolve().then(load) }, [load])

  const transactions = useMemo(() => {
    const recordedDebtPayments = new Set(state.transactions
      .filter((transaction) => transaction.kind === 'expense' &&
        transaction.category.startsWith('Pago deuda: ') &&
        transaction.status !== 'cancelled')
      .map((transaction) => `${transaction.category}|${transaction.due_on ?? transaction.occurred_on}`))
    const projectedOccurrences = expandRecurrenceRules(state.recurrenceRules, localDateOffset(0), 366)
      .filter((transaction) => !transaction.category.startsWith('Pago deuda: ') ||
        !recordedDebtPayments.has(`${transaction.category}|${transaction.due_on ?? transaction.occurred_on}`))
    return [...state.transactions, ...projectedOccurrences]
  }, [state])

  const snapshot = useMemo<FinanceSnapshot>(() => {
    const essentialReserveCents = monthlyEssentialReserve(transactions)
    const missingData = []
    if (state.openingBalanceCents === null) missingData.push('saldo inicial')
    if (essentialReserveCents === null) missingData.push('gastos esenciales registrados para estimar la reserva')
    return {
      openingBalanceCents: state.openingBalanceCents,
      essentialReserveCents,
      transactions,
      missingData,
    }
  }, [state, transactions])

  const addTransaction = useCallback(async (input: NewTransaction) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado. No se guardarán datos locales.')
    if (!supabase || !userId || !state.householdId || !state.accountId) {
      throw new Error('No hay una cuenta vinculada a este hogar.')
    }
    const categoryId = await ensureCategory(state.householdId, input)
    const { error: insertError } = await supabase.from('transactions').insert({
      household_id: state.householdId,
      account_id: state.accountId,
      created_by: userId,
      owner_user_id: userId,
      visibility: input.visibility,
      kind: input.kind,
      amount_cents: input.amountCents,
      occurred_on: input.date,
      due_on: input.date,
      category_id: categoryId,
      note: input.note,
      status: 'planned',
    })
    if (insertError) throw insertError
    await load()
  }, [load, state, userId])

  const addRecurrenceRule = useCallback(async (input: NewRecurrenceRule) => {
    input = validateRecurrenceInput(input)
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado. No se guardarán datos locales.')
    if (!supabase || !userId || !state.householdId || !state.accountId) {
      throw new Error('No hay una cuenta vinculada a este hogar.')
    }
    const categoryId = await ensureCategory(state.householdId, {
      amountCents: input.amountCents,
      kind: input.kind,
      date: input.startsOn,
      category: input.category,
      priority: input.priority,
      note: '',
      visibility: input.visibility,
    })
    const { error: insertError } = await supabase.from('recurrence_rules').insert({
      household_id: state.householdId,
      owner_user_id: userId,
      account_id: state.accountId,
      category_id: categoryId,
      visibility: input.visibility,
      amount_cents: input.amountCents,
      kind: input.kind,
      cadence: input.cadence,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      next_run_on: input.startsOn,
    })
    if (insertError) throw insertError
    await load()
  }, [load, state, userId])

  const deleteRecurrenceRule = useCallback(async (rule: RecurrenceRule) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado.')
    const { data, error: deleteError } = await supabase.from('recurrence_rules').delete()
      .eq('id', rule.id)
      .select('id')
      .maybeSingle()
    if (deleteError) throw deleteError
    if (!data) throw new Error('No se encontró la recurrencia o no tienes permiso para cancelarla.')
    await load()
  }, [load])

  const addFinancialPlanItem = useCallback(async (input: NewFinancialPlanItem) => {
    input = validateFinancialPlanItem(input)
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado. No se guardarán datos locales.')
    if (!supabase || !userId || !state.householdId) throw new Error('No hay un hogar vinculado a esta cuenta.')
    const { error: insertError } = await supabase.from('debt_goals').insert({
      ...input,
      household_id: state.householdId,
      owner_user_id: userId,
      status: 'active',
    })
    if (insertError) throw insertError
    await load()
  }, [load, state, userId])

  const updateFinancialPlanItem = useCallback(async (itemId: string, input: NewFinancialPlanItem) => {
    input = validateFinancialPlanItem(input)
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado.')
    const { data, error: updateError } = await supabase.from('debt_goals')
      .update(input)
      .eq('id', itemId)
      .select('id')
      .maybeSingle()
    if (updateError) throw updateError
    if (!data) throw new Error('No se encontró la meta o deuda, o no tienes permiso para editarla.')
    await load()
  }, [load])

  const deleteFinancialPlanItem = useCallback(async (item: FinancialPlanItem) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado.')
    const { data, error: deleteError } = await supabase.from('debt_goals').delete()
      .eq('id', item.id)
      .select('id')
      .maybeSingle()
    if (deleteError) throw deleteError
    if (!data) throw new Error('No se encontró la meta o deuda, o no tienes permiso para eliminarla.')
    await load()
  }, [load])

  const updateTransaction = useCallback(async (transactionId: string, input: NewTransaction) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado. No se guardarán datos locales.')
    if (!supabase || !userId || !state.householdId || !state.accountId) {
      throw new Error('No hay una cuenta vinculada a este hogar.')
    }
    const categoryId = await ensureCategory(state.householdId, input)
    const { data, error: updateError } = await supabase.from('transactions')
      .update({
        kind: input.kind,
        amount_cents: input.amountCents,
        occurred_on: input.date,
        due_on: input.date,
        category_id: categoryId,
        note: input.note,
        visibility: input.visibility,
      })
      .eq('id', transactionId)
      .select('id')
      .maybeSingle()
    if (updateError) throw updateError
    if (!data) throw new Error('No se encontró el movimiento o no tienes permiso para editarlo.')
    await load()
  }, [load, state, userId])

  const deleteTransaction = useCallback(async (transaction: FinanceTransaction) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase no está configurado.')
    const { data, error: deleteError } = await supabase.from('transactions').delete()
      .eq('id', transaction.id)
      .select('id')
      .maybeSingle()
    if (deleteError) throw deleteError
    if (!data) throw new Error('No se encontró el movimiento o no tienes permiso para eliminarlo.')
    await load()
  }, [load])

  return {
    ...state,
    transactions,
    recordedTransactions: state.transactions,
    snapshot,
    loading,
    error,
    reload: load,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addRecurrenceRule,
    deleteRecurrenceRule,
    addFinancialPlanItem,
    updateFinancialPlanItem,
    deleteFinancialPlanItem,
  }
}
