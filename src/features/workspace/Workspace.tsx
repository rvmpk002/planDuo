import { useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { CalendarDays, ChartNoAxesCombined, CircleDollarSign, Edit2, House, LogOut, Plus, Settings, Sparkles, Target, Trash2, UsersRound, Wallet, X } from 'lucide-react'
import { centsToMxn, mxnToCents } from '../../domain/finance/money'
import { simulateDebtPayoff } from '../../domain/finance/debt-payoff'
import { financeExportCsv, financeExportJson } from '../../domain/privacy/export'
import { evaluatePurchase, getCurrentBalanceCents } from '../../domain/finance/cashflow'
import { evaluateInstallmentPurchase, simulateInstallmentPurchase } from '../../domain/finance/purchase-plan'
import type { DebtPayoffResult, FinanceTransaction, FinancialPlanItem, Priority, PurchaseEvaluation, RecurrenceCadence, RecurrenceRule } from '../../domain/finance/types'
import { useAuth } from '../auth/auth-context'
import { useFinanceStore, type NewFinancialPlanItem } from '../transactions/finance-store'
import { PartnerPage } from '../household/HouseholdPages'
import { AssistantPage } from '../assistant/AssistantPage'
import { supabase } from '../../lib/supabase'

type Store = ReturnType<typeof useFinanceStore>
const priorityLabels: Record<Priority, string> = {
  essential: 'Esencial',
  commitment: 'Compromiso',
  important: 'Importante',
  optional: 'Opcional',
}

function localDate() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function money(cents: number | null) {
  if (cents === null) return 'Sin datos'
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100)
}

function displayDate(date: string) {
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00`))
}

function nextDebtPaymentDate(dueDay: number | null) {
  const today = localDate()
  const [year, month, currentDay] = today.split('-').map(Number)
  if (dueDay === null) {
    const nextMonth = new Date(year, month - 1, currentDay)
    nextMonth.setDate(nextMonth.getDate() + 30)
    return `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-${String(nextMonth.getDate()).padStart(2, '0')}`
  }
  const makeDate = (targetYear: number, targetMonth: number) => {
    const day = Math.min(dueDay, new Date(targetYear, targetMonth + 1, 0).getDate())
    return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  const monthIndex = month - 1
  let date = makeDate(year, monthIndex)
  if (date < today) {
    const nextMonth = new Date(year, monthIndex + 1, 1)
    date = makeDate(nextMonth.getFullYear(), nextMonth.getMonth())
  }
  return date
}

function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

function TransactionForm({
  addTransaction,
  updateTransaction,
  initialTransaction,
  onCancel,
}: Pick<Store, 'addTransaction' | 'updateTransaction'> & {
  initialTransaction?: FinanceTransaction
  onCancel: () => void
}) {
  const [kind, setKind] = useState<'expense' | 'income'>(initialTransaction?.kind === 'income' ? 'income' : 'expense')
  const [amount, setAmount] = useState(initialTransaction ? centsToMxn(initialTransaction.amount_cents) : '')
  const [date, setDate] = useState(initialTransaction?.due_on ?? initialTransaction?.occurred_on ?? localDate())
  const [category, setCategory] = useState(initialTransaction?.category ?? 'Renta')
  const [priority, setPriority] = useState<Priority>(initialTransaction?.priority ?? 'essential')
  const [visibility, setVisibility] = useState<'private' | 'shared'>(initialTransaction?.visibility ?? 'private')
  const [note, setNote] = useState(initialTransaction?.note ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const amountCents = mxnToCents(amount)
      if (amountCents <= 0) throw new Error('El importe del movimiento debe ser mayor a cero.')
      setSaving(true)
      const input = { amountCents, kind, date, category, priority, note, visibility }
      if (initialTransaction) await updateTransaction(initialTransaction.id, input)
      else await addTransaction(input)
      onCancel()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo guardar el movimiento.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="panel grid gap-4 md:grid-cols-2" onSubmit={submit}>
      <label className="field">Tipo
        <select value={kind} onChange={(event) => {
          const next = event.target.value as 'expense' | 'income'
          setKind(next)
          setCategory(next === 'expense' ? 'Renta' : 'Nómina')
          setPriority(next === 'expense' ? 'essential' : 'important')
        }}>
          <option value="expense">Gasto</option><option value="income">Ingreso</option>
        </select>
      </label>
      <label className="field">Importe en MXN
        <input required inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
      </label>
      <label className="field">Categoría
        <input required maxLength={50} value={category} onChange={(event) => setCategory(event.target.value)} />
      </label>
      <label className="field">Fecha de movimiento y vencimiento
        <input required type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="field">Prioridad
        <select value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
          {Object.entries(priorityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="field">Visibilidad
        <select value={visibility} onChange={(event) => setVisibility(event.target.value as 'private' | 'shared')}>
          <option value="private">Solo yo</option><option value="shared">Compartido</option>
        </select>
      </label>
      <label className="field md:col-span-2">Nota (opcional)
        <input maxLength={240} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      {error && <p className="error-message md:col-span-2" role="alert">{error}</p>}
      <div className="flex flex-col gap-2 md:col-span-2 md:flex-row">
        <button className="button-primary" disabled={saving}>{initialTransaction ? <Edit2 size={18} /> : <Plus size={18} />} {saving ? 'Guardando…' : initialTransaction ? 'Guardar cambios' : 'Guardar movimiento'}</button>
        {initialTransaction && <button className="button-secondary" type="button" onClick={onCancel}><X size={17} /> Cancelar edición</button>}
      </div>
    </form>
  )
}

function TransactionList({ transactions, deleteTransaction, onEdit }: Pick<Store, 'transactions' | 'deleteTransaction'> & {
  onEdit: (transaction: FinanceTransaction) => void
}) {
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const visible = transactions
    .filter((transaction) => transaction.status !== 'cancelled')
    .filter((transaction) => `${transaction.category} ${transaction.note}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => (a.due_on ?? a.occurred_on).localeCompare(b.due_on ?? b.occurred_on))

  async function remove(transaction: FinanceTransaction) {
    if (!window.confirm(`¿Eliminar ${transaction.category} de ${money(transaction.amount_cents)}?`)) return
    setError('')
    try {
      await deleteTransaction(transaction)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar el movimiento.')
    }
  }

  return (
    <section className="panel mt-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2>Movimientos registrados</h2>
        <label className="sr-only" htmlFor="transaction-search">Filtrar movimientos</label>
        <input id="transaction-search" className="search-input" placeholder="Filtrar por categoría" value={filter} onChange={(event) => setFilter(event.target.value)} />
      </div>
      {error && <p className="error-message mb-3" role="alert">{error}</p>}
      {visible.length === 0
        ? <p className="empty-state">Todavía no hay movimientos que coincidan. Agrega uno arriba.</p>
        : <ul className="divide-y divide-slate-100">
          {visible.map((transaction) => (
            <li className="flex items-center justify-between gap-3 py-3" key={transaction.id}>
              <div className="min-w-0">
                <p className="truncate font-semibold">{transaction.category}</p>
                <p className="text-sm text-slate-500">{displayDate(transaction.due_on ?? transaction.occurred_on)} · {transaction.visibility === 'shared' ? 'Compartido' : 'Privado'}</p>
                {transaction.note && <p className="truncate text-sm text-slate-500">{transaction.note}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={transaction.kind === 'income' ? 'amount-income' : 'amount-expense'}>
                  {transaction.kind === 'income' ? '+' : '−'}{money(transaction.amount_cents)}
                </span>
                <button className="icon-button" aria-label={`Editar ${transaction.category}`} onClick={() => onEdit(transaction)}><Edit2 size={17} /></button>
                <button className="icon-button" aria-label={`Eliminar ${transaction.category}`} onClick={() => void remove(transaction)}><Trash2 size={17} /></button>
              </div>
            </li>
          ))}
        </ul>}
    </section>
  )
}

function HomePage({ store }: { store: Store }) {
  const today = localDate()
  const currentBalance = store.snapshot.openingBalanceCents === null
    ? null
    : getCurrentBalanceCents(store.snapshot, today)
  const upcoming = store.transactions
    .filter((transaction) => transaction.status === 'planned' && (transaction.due_on ?? transaction.occurred_on) >= today)
    .sort((a, b) => (a.due_on ?? a.occurred_on).localeCompare(b.due_on ?? b.occurred_on))
    .slice(0, 4)

  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Tu panorama</p><h1>Hola, vamos paso a paso.</h1></div><Link className="button-primary" to="/app/movements"><Plus size={18} /> Registrar movimiento</Link></div>
      <div className="grid gap-4 md:grid-cols-3">
        <article className="metric-card"><p>Saldo actual registrado</p><strong>{money(currentBalance)}</strong><span>Saldo inicial más movimientos aplicados</span></article>
        <article className="metric-card"><p>Reserva esencial estimada</p><strong>{money(store.snapshot.essentialReserveCents)}</strong><span>Con base en vencimientos esenciales capturados</span></article>
        <article className="metric-card"><p>Próximos movimientos</p><strong>{upcoming.length}</strong><span>Fechas próximas que ya registraste</span></article>
      </div>
      <section className="panel mt-5">
        <div className="mb-4 flex items-center justify-between"><div><p className="eyebrow">Calendario cercano</p><h2>Lo que viene</h2></div><Link className="text-link" to="/app/calendar">Ver calendario</Link></div>
        {upcoming.length === 0
          ? <p className="empty-state">Agrega ingresos y vencimientos para empezar una proyección.</p>
          : <ul className="divide-y divide-slate-100">{upcoming.map((transaction) => (
            <li className="flex items-center justify-between gap-3 py-3" key={transaction.id}>
              <div><p className="font-semibold">{transaction.category}</p><p className="text-sm text-slate-500">{displayDate(transaction.due_on ?? transaction.occurred_on)} · {priorityLabels[transaction.priority]}</p></div>
              <strong className={transaction.kind === 'income' ? 'amount-income' : 'amount-expense'}>{transaction.kind === 'income' ? '+' : '−'}{money(transaction.amount_cents)}</strong>
            </li>
          ))}</ul>}
      </section>
      <aside className="mt-5 rounded-2xl bg-mint-100 p-5 text-petrol-950">
        <h2>¿Nos lo podemos permitir?</h2>
        <p className="mt-1 text-sm">La proyección usa solo la información que registraste; no es una garantía financiera.</p>
        <Link className="mt-3 inline-block font-bold underline" to="/app/planner">Evaluar una compra</Link>
      </aside>
    </div>
  )
}

function MovementsPage({ store }: { store: Store }) {
  const [editing, setEditing] = useState<FinanceTransaction | null>(null)
  return <div>
    <div className="page-heading"><div><p className="eyebrow">Registro manual</p><h1>Movimientos</h1></div></div>
    <TransactionForm
      key={editing?.id ?? 'new'}
      addTransaction={store.addTransaction}
      updateTransaction={store.updateTransaction}
      initialTransaction={editing ?? undefined}
      onCancel={() => setEditing(null)}
    />
    <RecurrenceForm addRecurrenceRule={store.addRecurrenceRule} />
    <RecurrenceList recurrenceRules={store.recurrenceRules} deleteRecurrenceRule={store.deleteRecurrenceRule} />
    <TransactionList transactions={store.recordedTransactions} deleteTransaction={store.deleteTransaction} onEdit={setEditing} />
  </div>
}

function RecurrenceForm({ addRecurrenceRule }: Pick<Store, 'addRecurrenceRule'>) {
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [cadence, setCadence] = useState<RecurrenceCadence>('monthly')
  const [startsOn, setStartsOn] = useState(localDate())
  const [endsOn, setEndsOn] = useState('')
  const [category, setCategory] = useState('Renta')
  const [priority, setPriority] = useState<Priority>('essential')
  const [visibility, setVisibility] = useState<'private' | 'shared'>('private')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const amountCents = mxnToCents(amount)
      if (amountCents <= 0) throw new Error('El importe recurrente debe ser mayor a cero.')
      if (endsOn && endsOn < startsOn) throw new Error('La fecha final no puede ser anterior a la fecha inicial.')
      setSaving(true)
      await addRecurrenceRule({
        amountCents,
        kind,
        cadence,
        startsOn,
        endsOn: endsOn || null,
        category,
        priority,
        visibility,
      })
      setAmount('')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar la recurrencia.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="panel mt-5">
    <div className="mb-4"><p className="eyebrow">Proyección automática</p><h2>Programar ingreso o gasto</h2>
      <p className="mt-1 text-sm text-slate-600">Se proyectan fechas virtuales; no se crean pagos ni cargos reales.</p>
    </div>
    <form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => void submit(event)}>
      <label className="field">Tipo recurrente
        <select value={kind} onChange={(event) => {
          const next = event.target.value as 'expense' | 'income'
          setKind(next)
          setCategory(next === 'expense' ? 'Renta' : 'Nómina')
          setPriority(next === 'expense' ? 'essential' : 'important')
        }}>
          <option value="expense">Gasto</option><option value="income">Ingreso</option>
        </select>
      </label>
      <label className="field">Importe recurrente en MXN
        <input required inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
      </label>
      <label className="field">Categoría recurrente
        <input required maxLength={50} value={category} onChange={(event) => setCategory(event.target.value)} />
      </label>
      <label className="field">Frecuencia
        <select value={cadence} onChange={(event) => setCadence(event.target.value as RecurrenceCadence)}>
          <option value="weekly">Semanal</option><option value="biweekly">Quincenal (cada 14 días)</option>
          <option value="monthly">Mensual</option><option value="yearly">Anual</option>
        </select>
      </label>
      <label className="field">Primera fecha
        <input required type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
      </label>
      <label className="field">Última fecha (opcional)
        <input type="date" min={startsOn} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
      </label>
      <label className="field">Prioridad
        <select value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
          {Object.entries(priorityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="field">Visibilidad
        <select value={visibility} onChange={(event) => setVisibility(event.target.value as 'private' | 'shared')}>
          <option value="private">Solo yo</option><option value="shared">Compartido</option>
        </select>
      </label>
      {error && <p className="error-message md:col-span-2" role="alert">{error}</p>}
      <button className="button-secondary md:col-span-2" disabled={saving}>
        <Plus size={18} /> {saving ? 'Guardando…' : 'Programar recurrencia'}
      </button>
    </form>
  </section>
}

const cadenceLabels: Record<RecurrenceCadence, string> = {
  weekly: 'Semanal',
  biweekly: 'Cada 14 días',
  monthly: 'Mensual',
  yearly: 'Anual',
}

function RecurrenceList({ recurrenceRules, deleteRecurrenceRule }: Pick<Store, 'recurrenceRules' | 'deleteRecurrenceRule'>) {
  const [error, setError] = useState('')

  async function remove(rule: RecurrenceRule) {
    if (!window.confirm(`¿Cancelar la proyección recurrente de ${rule.category}?`)) return
    setError('')
    try {
      await deleteRecurrenceRule(rule)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'No se pudo cancelar la recurrencia.')
    }
  }

  return <section className="panel mt-4">
    <h2>Ingresos y gastos programados</h2>
    {error && <p className="error-message mt-3" role="alert">{error}</p>}
    {recurrenceRules.length === 0
      ? <p className="empty-state mt-3">Aún no has programado movimientos recurrentes.</p>
      : <ul className="mt-3 divide-y divide-slate-100">{recurrenceRules.map((rule) => (
        <li className="flex items-center justify-between gap-3 py-3" key={rule.id}>
          <div className="min-w-0">
            <p className="truncate font-semibold">{rule.category} · {cadenceLabels[rule.cadence]}</p>
            <p className="text-sm text-slate-500">Desde {displayDate(rule.starts_on)}{rule.ends_on ? ` hasta ${displayDate(rule.ends_on)}` : ''} · {rule.visibility === 'shared' ? 'Compartido' : 'Privado'}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <strong className={rule.kind === 'income' ? 'amount-income' : 'amount-expense'}>{rule.kind === 'income' ? '+' : '−'}{money(rule.amount_cents)}</strong>
            <button className="icon-button" aria-label={`Cancelar recurrencia ${rule.category}`} onClick={() => void remove(rule)}><Trash2 size={17} /></button>
          </div>
        </li>
      ))}</ul>}
  </section>
}

function FinancialPlanForm({
  addFinancialPlanItem,
  updateFinancialPlanItem,
  initialItem,
  onCancel,
}: Pick<Store, 'addFinancialPlanItem' | 'updateFinancialPlanItem'> & {
  initialItem?: FinancialPlanItem
  onCancel: () => void
}) {
  const [type, setType] = useState<'goal' | 'debt'>(initialItem?.entity_type ?? 'goal')
  const [name, setName] = useState(initialItem?.name ?? '')
  const [target, setTarget] = useState(initialItem?.target_cents == null ? '' : centsToMxn(initialItem.target_cents))
  const [saved, setSaved] = useState(centsToMxn(initialItem?.saved_cents ?? 0))
  const [targetDate, setTargetDate] = useState(initialItem?.target_date ?? '')
  const [priority, setPriority] = useState<Priority>(initialItem?.priority ?? 'important')
  const [principal, setPrincipal] = useState(initialItem?.principal_cents == null ? '' : centsToMxn(initialItem.principal_cents))
  const [annualRate, setAnnualRate] = useState(initialItem?.annual_rate_bps == null ? '' : centsToMxn(initialItem.annual_rate_bps))
  const [minimum, setMinimum] = useState(initialItem?.min_payment_cents == null ? '' : centsToMxn(initialItem.min_payment_cents))
  const [monthlyFee, setMonthlyFee] = useState(initialItem?.monthly_fee_cents == null ? '' : centsToMxn(initialItem.monthly_fee_cents))
  const [dueDay, setDueDay] = useState(initialItem?.due_day?.toString() ?? '')
  const [visibility, setVisibility] = useState<'private' | 'shared'>(initialItem?.visibility ?? 'private')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const input: NewFinancialPlanItem = {
        entity_type: type,
        name,
        principal_cents: type === 'debt' ? mxnToCents(principal) : null,
        annual_rate_bps: type === 'debt' && annualRate.trim() ? mxnToCents(annualRate) : null,
        min_payment_cents: type === 'debt' && minimum.trim() ? mxnToCents(minimum) : null,
        monthly_fee_cents: type === 'debt' && monthlyFee.trim() ? mxnToCents(monthlyFee) : null,
        due_day: type === 'debt' && dueDay ? Number(dueDay) : null,
        target_cents: type === 'goal' ? mxnToCents(target) : null,
        saved_cents: type === 'goal' ? mxnToCents(saved) : 0,
        target_date: type === 'goal' ? targetDate || null : null,
        priority: type === 'goal' ? priority : null,
        visibility,
      }
      if (type === 'goal' && (input.target_cents ?? 0) <= 0) throw new Error('El importe de la meta debe ser mayor a cero.')
      if (type === 'debt' && (input.principal_cents ?? 0) <= 0) throw new Error('El saldo de la deuda debe ser mayor a cero.')
      setSaving(true)
      if (initialItem) await updateFinancialPlanItem(initialItem.id, input)
      else await addFinancialPlanItem(input)
      if (initialItem) onCancel()
      else {
        setName('')
        setTarget('')
        setSaved('0.00')
        setPrincipal('')
        setAnnualRate('')
        setMinimum('')
        setMonthlyFee('')
        setDueDay('')
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar el registro.')
    } finally {
      setSaving(false)
    }
  }

  return <form className="panel grid gap-4 md:grid-cols-2" onSubmit={(event) => void submit(event)}>
    <div className="md:col-span-2"><p className="eyebrow">{initialItem ? 'Editar registro' : 'Organiza tus planes'}</p><h2>{initialItem ? 'Actualizar meta o deuda' : 'Agregar meta o deuda'}</h2></div>
    <label className="field">Tipo de registro
      <select value={type} onChange={(event) => setType(event.target.value as 'goal' | 'debt')}>
        <option value="goal">Meta de ahorro</option><option value="debt">Deuda</option>
      </select>
    </label>
    <label className="field">Nombre
      <input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
    </label>
    {type === 'goal' ? <>
      <label className="field">Importe objetivo en MXN
        <input required inputMode="decimal" placeholder="0.00" value={target} onChange={(event) => setTarget(event.target.value)} />
      </label>
      <label className="field">Ahorro acumulado en MXN
        <input required inputMode="decimal" min="0" placeholder="0.00" value={saved} onChange={(event) => setSaved(event.target.value)} />
      </label>
      <label className="field">Fecha objetivo (opcional)
        <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
      </label>
      <label className="field">Prioridad
        <select value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
          {Object.entries(priorityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </> : <>
      <label className="field">Saldo pendiente en MXN
        <input required inputMode="decimal" placeholder="0.00" value={principal} onChange={(event) => setPrincipal(event.target.value)} />
      </label>
      <label className="field">Tasa anual en % (opcional)
        <input inputMode="decimal" placeholder="Ej. 18.50" value={annualRate} onChange={(event) => setAnnualRate(event.target.value)} />
      </label>
      <label className="field">Pago mínimo en MXN (opcional)
        <input inputMode="decimal" placeholder="0.00" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
      </label>
      <label className="field">Comisión mensual en MXN (opcional)
        <input inputMode="decimal" min="0" placeholder="0.00" value={monthlyFee} onChange={(event) => setMonthlyFee(event.target.value)} />
      </label>
      <label className="field">Día de pago (opcional)
        <input type="number" min="1" max="31" step="1" value={dueDay} onChange={(event) => setDueDay(event.target.value)} />
      </label>
    </>}
    <label className="field md:col-span-2">Visibilidad
      <select value={visibility} onChange={(event) => setVisibility(event.target.value as 'private' | 'shared')}>
        <option value="private">Solo yo</option><option value="shared">Compartido</option>
      </select>
    </label>
    {error && <p className="error-message md:col-span-2" role="alert">{error}</p>}
    <div className="flex flex-col gap-2 md:col-span-2 md:flex-row">
      <button className="button-primary" disabled={saving}><Plus size={18} /> {saving ? 'Guardando…' : initialItem ? 'Guardar cambios' : 'Agregar registro'}</button>
      {initialItem && <button className="button-secondary" type="button" onClick={onCancel}><X size={17} /> Cancelar edición</button>}
    </div>
  </form>
}

function DebtPayoffCalculator({ item }: { item: FinancialPlanItem }) {
  const [payment, setPayment] = useState(item.min_payment_cents === null ? '' : centsToMxn(item.min_payment_cents))
  const [firstPaymentDate, setFirstPaymentDate] = useState(nextDebtPaymentDate(item.due_day))
  const [futureRate, setFutureRate] = useState('')
  const [rateChangeAfterMonths, setRateChangeAfterMonths] = useState('')
  const [result, setResult] = useState<DebtPayoffResult | null>(null)
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      setResult(simulateDebtPayoff({
        principalCents: item.principal_cents ?? 0,
        annualRateBps: item.annual_rate_bps,
        paymentCents: mxnToCents(payment),
        minimumPaymentCents: item.min_payment_cents,
        monthlyFeeCents: item.monthly_fee_cents ?? 0,
        futureAnnualRateBps: futureRate.trim() ? mxnToCents(futureRate) : null,
        rateChangeAfterMonths: rateChangeAfterMonths.trim() ? Number(rateChangeAfterMonths) : null,
        firstPaymentDate,
        dueDay: item.due_day,
      }))
    } catch (simulationError) {
      setError(simulationError instanceof Error ? simulationError.message : 'No se pudo estimar el escenario.')
    }
  }

  const statusText = result?.status === 'paid_off'
    ? 'Liquidación estimada'
    : result?.status === 'payment_too_low'
      ? 'El pago no cubre el interés del primer mes'
      : 'No se liquida dentro del horizonte de 50 años'

  return <details className="mt-4 rounded-xl border border-slate-200 p-3">
    <summary className="cursor-pointer font-semibold">Estimar liquidación</summary>
    <p className="mt-2 text-sm text-slate-600">Escenario informativo con pago mensual fijo; no es una oferta ni una recomendación de crédito.</p>
    <form className="mt-3 grid gap-3 md:grid-cols-2" onSubmit={submit}>
      <label className="field">Pago mensual del escenario en MXN
        <input required inputMode="decimal" value={payment} onChange={(event) => {
          setPayment(event.target.value)
          setResult(null)
        }} />
      </label>
      <label className="field">Primera fecha estimada
        <input required type="date" min={localDate()} value={firstPaymentDate} onChange={(event) => {
          setFirstPaymentDate(event.target.value)
          setResult(null)
        }} />
      </label>
      <label className="field">Tasa anual futura en % (opcional)
        <input inputMode="decimal" min="0" placeholder="Si cambia la tasa" value={futureRate} onChange={(event) => {
          setFutureRate(event.target.value)
          setResult(null)
        }} />
      </label>
      <label className="field">Cambiar después de pagos (1 a 599)
        <input type="number" min="1" max="599" step="1" value={rateChangeAfterMonths} onChange={(event) => {
          setRateChangeAfterMonths(event.target.value)
          setResult(null)
        }} />
      </label>
      <button className="button-secondary md:col-span-2">Calcular escenario</button>
      {error && <p className="error-message md:col-span-2" role="alert">{error}</p>}
    </form>
    {result && <section className="mt-4 rounded-xl bg-slate-50 p-4" aria-live="polite">
      <h3>{statusText}</h3>
      {result.payoffDate && <p className="mt-2">Fecha estimada: <strong>{displayDate(result.payoffDate)}</strong> · {result.months} pagos</p>}
      {result.status === 'payment_too_low' && <p className="mt-2">El interés calculado del primer mes supera o iguala el pago elegido; el saldo no bajaría.</p>}
      {result.status === 'horizon_exceeded' && <p className="mt-2">El saldo seguiría pendiente después de 600 meses.</p>}
      <p className="mt-2">Interés estimado: <strong>{money(result.totalInterestCents)}</strong> · Comisiones: <strong>{money(result.totalFeesCents)}</strong> · Total pagado: <strong>{money(result.totalPaidCents)}</strong></p>
      <h4 className="mt-3 text-sm font-semibold">Supuestos</h4>
      <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>
    </section>}
  </details>
}

function FinancialPlanList({
  financialPlanItems: items,
  deleteFinancialPlanItem,
  recurrenceRules,
  addRecurrenceRule,
  onEdit,
}: Pick<Store, 'financialPlanItems' | 'deleteFinancialPlanItem' | 'recurrenceRules' | 'addRecurrenceRule'> & {
  onEdit: (item: FinancialPlanItem) => void
}) {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function paymentCategory(item: FinancialPlanItem) {
    return `Pago deuda: ${item.name.slice(0, 27)} (${item.id.slice(0, 8)})`
  }

  async function scheduleMinimumPayment(item: FinancialPlanItem) {
    setError('')
    setMessage('')
    if (item.min_payment_cents === null || item.min_payment_cents <= 0) {
      setError('Registra primero un pago mínimo positivo para esta deuda.')
      return
    }
    const category = paymentCategory(item)
    if (recurrenceRules.some((rule) => rule.kind === 'expense' && rule.cadence === 'monthly' && rule.category === category)) {
      setError('Ya existe una proyección mensual para esta deuda. Edítala o cancélala desde Movimientos.')
      return
    }
    try {
      const amountCents = (item.min_payment_cents ?? 0) + (item.monthly_fee_cents ?? 0)
      if (!Number.isSafeInteger(amountCents)) throw new Error('El pago y la comisión exceden el rango seguro.')
      await addRecurrenceRule({
        amountCents,
        kind: 'expense',
        cadence: 'monthly',
        startsOn: nextDebtPaymentDate(item.due_day),
        endsOn: null,
        category,
        priority: 'commitment',
        visibility: item.visibility,
      })
      setMessage(`Se programó ${category} con el pago mínimo y comisión mensual registrados.`)
    } catch (scheduleError) {
      setError(scheduleError instanceof Error ? scheduleError.message : 'No se pudo programar el pago.')
    }
  }

  async function remove(item: FinancialPlanItem) {
    if (!window.confirm(`¿Eliminar ${item.name}?`)) return
    setError('')
    try {
      await deleteFinancialPlanItem(item)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar el registro.')
    }
  }

  return <section className="panel mt-5">
    <h2>Metas y deudas registradas</h2>
    {error && <p className="error-message mt-3" role="alert">{error}</p>}
    {message && <p className="mt-3 rounded-xl bg-mint-100 p-3 text-sm text-petrol-950" role="status">{message}</p>}
    {items.length === 0
      ? <p className="empty-state mt-3">Aún no registras metas ni deudas.</p>
      : <ul className="mt-3 divide-y divide-slate-100">{items.map((item) => {
        const isGoal = item.entity_type === 'goal'
        const targetCents = item.target_cents ?? 0
        const progress = isGoal && targetCents > 0
          ? Math.min(100, Math.round(item.saved_cents / targetCents * 100))
          : 0
        return <li className="py-4" key={item.id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.name}</p>
              <p className="text-sm text-slate-500">{isGoal ? 'Meta de ahorro' : 'Deuda'} · {item.visibility === 'shared' ? 'Compartido' : 'Privado'}</p>
              {isGoal ? <>
                <p className="mt-2 text-sm">Ahorrado {money(item.saved_cents)} de {money(targetCents)} · Restante {money(Math.max(0, targetCents - item.saved_cents))}</p>
                <progress className="mt-2 w-full" aria-label={`Progreso de ${item.name}`} value={progress} max={100} />
                <p className="text-xs text-slate-500">{progress}%{item.target_date ? ` · Fecha objetivo ${displayDate(item.target_date)}` : ''}{item.priority ? ` · ${priorityLabels[item.priority]}` : ''}</p>
              </> : <>
                <p className="mt-2">Saldo pendiente <strong>{money(item.principal_cents)}</strong></p>
                <p className="text-sm text-slate-500">
                  {item.annual_rate_bps !== null ? `Tasa anual ${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(item.annual_rate_bps / 100)}%` : 'Sin tasa registrada'}
                  {item.min_payment_cents !== null ? ` · Pago mínimo ${money(item.min_payment_cents)}` : ''}
                  {item.monthly_fee_cents !== null ? ` · Comisión mensual ${money(item.monthly_fee_cents)}` : ''}
                  {item.due_day !== null ? ` · Día ${item.due_day}` : ''}
                </p>
                <DebtPayoffCalculator item={item} />
                {item.min_payment_cents !== null && item.min_payment_cents > 0 && (
                  <button className="button-secondary mt-3" type="button" onClick={() => void scheduleMinimumPayment(item)}>
                    Programar pago mínimo mensual
                  </button>
                )}
              </>}
            </div>
            <div className="flex shrink-0 gap-1">
              <button className="icon-button" aria-label={`Editar ${item.name}`} onClick={() => onEdit(item)}><Edit2 size={17} /></button>
              <button className="icon-button" aria-label={`Eliminar ${item.name}`} onClick={() => void remove(item)}><Trash2 size={17} /></button>
            </div>
          </div>
        </li>
      })}</ul>}
    <p className="mt-3 text-xs text-slate-500">El estimador permite una tasa futura y comisiones mensuales. Usa «Programar pago mínimo» para incluir el pago registrado en el flujo; los cambios de tasa y comisiones deben actualizarse manualmente. Al registrar el pago real, usa la categoría y fecha de vencimiento de la recurrencia para no duplicar la proyección.</p>
  </section>
}

function FinancialPlanPage({ store }: { store: Store }) {
  const [editing, setEditing] = useState<FinancialPlanItem | null>(null)
  return <div>
    <div className="page-heading"><div><p className="eyebrow">Ahorro y compromisos</p><h1>Metas y deudas</h1></div></div>
    <FinancialPlanForm
      key={editing?.id ?? 'new'}
      addFinancialPlanItem={store.addFinancialPlanItem}
      updateFinancialPlanItem={store.updateFinancialPlanItem}
      initialItem={editing ?? undefined}
      onCancel={() => setEditing(null)}
    />
    <FinancialPlanList
      financialPlanItems={store.financialPlanItems}
      deleteFinancialPlanItem={store.deleteFinancialPlanItem}
      recurrenceRules={store.recurrenceRules}
      addRecurrenceRule={store.addRecurrenceRule}
      onEdit={setEditing}
    />
  </div>
}

function CalendarPage({ transactions }: { transactions: FinanceTransaction[] }) {
  const upcoming = transactions
    .filter((transaction) => transaction.status !== 'cancelled')
    .sort((a, b) => (a.due_on ?? a.occurred_on).localeCompare(b.due_on ?? b.occurred_on))
  return <div><div className="page-heading"><div><p className="eyebrow">Fechas y obligaciones</p><h1>Calendario</h1></div></div>
    <section className="panel">
      {upcoming.length === 0 ? <p className="empty-state">Aún no registras movimientos.</p> : <ol className="calendar-list">{upcoming.map((transaction) => (
        <li key={transaction.id} className="calendar-item">
          <time dateTime={transaction.due_on ?? transaction.occurred_on}>{displayDate(transaction.due_on ?? transaction.occurred_on)}</time>
          <span className="calendar-dot" aria-hidden="true" />
          <div className="min-w-0 flex-1"><p className="font-semibold">{transaction.category}</p><p className="text-sm text-slate-500">{transaction.kind === 'income' ? 'Ingreso' : 'Gasto'} · {priorityLabels[transaction.priority]}</p></div>
          <strong className={transaction.kind === 'income' ? 'amount-income' : 'amount-expense'}>{transaction.kind === 'income' ? '+' : '−'}{money(transaction.amount_cents)}</strong>
        </li>
      ))}</ol>}
    </section>
  </div>
}

function PlannerPage({ store }: { store: Store }) {
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(localDate())
  const [planType, setPlanType] = useState<'single' | 'installments'>('single')
  const [downPayment, setDownPayment] = useState('0.00')
  const [annualRate, setAnnualRate] = useState('0.00')
  const [installmentCount, setInstallmentCount] = useState('12')
  const [upfrontFee, setUpfrontFee] = useState('0.00')
  const [monthlyFee, setMonthlyFee] = useState('0.00')
  const [result, setResult] = useState<{
    evaluation: PurchaseEvaluation
    plan: ReturnType<typeof simulateInstallmentPurchase> | null
  } | null>(null)
  const [alternatives, setAlternatives] = useState<Array<{
    months: number
    monthlyPaymentCents: number
    totalCostCents: number
    status: PurchaseEvaluation['status']
  }>>([])
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const amountCents = mxnToCents(amount)
      const rules = { asOfDate: localDate(), horizonDays: 365 }
      if (planType === 'single') {
        setAlternatives([])
        setResult({
          evaluation: evaluatePurchase(store.snapshot, { amountCents, date }, rules),
          plan: null,
        })
      } else {
        const purchasePlan = {
          priceCents: amountCents,
          downPaymentCents: mxnToCents(downPayment),
          annualRateBps: mxnToCents(annualRate),
          installmentCount: Number(installmentCount),
          firstPaymentDate: date,
          upfrontFeeCents: mxnToCents(upfrontFee),
          monthlyFeeCents: mxnToCents(monthlyFee),
        }
        const scenario = evaluateInstallmentPurchase(store.snapshot, purchasePlan, rules)
        setResult(scenario)
        setAlternatives([6, 12, 24, 36]
          .filter((months) => months !== purchasePlan.installmentCount)
          .map((months) => {
            const alternative = evaluateInstallmentPurchase(store.snapshot, {
              ...purchasePlan,
              installmentCount: months,
            }, rules)
            return {
              months,
              monthlyPaymentCents: alternative.plan.monthlyPaymentCents,
              totalCostCents: alternative.plan.totalCostCents,
              status: alternative.evaluation.status,
            }
          }))
      }
    } catch (evaluationError) {
      setError(evaluationError instanceof Error ? evaluationError.message : 'No se pudo evaluar la compra.')
    }
  }

  const statusText = {
    viable: 'Parece viable según los datos registrados',
    adjustments: 'Podría ser viable con ajustes',
    not_recommended: 'No es recomendable en esta fecha',
    insufficient_data: 'Faltan datos para recomendar',
  }

  return <div><div className="page-heading"><div><p className="eyebrow">Planifica antes de gastar</p><h1>¿Cuándo sí?</h1></div></div>
    <form className="panel grid gap-4 md:grid-cols-2" onSubmit={submit}>
      <label className="field">Importe de la compra en MXN<input required inputMode="decimal" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label className="field">Forma de pago
        <select value={planType} onChange={(event) => setPlanType(event.target.value as 'single' | 'installments')}>
          <option value="single">Pago único</option>
          <option value="installments">A plazos</option>
        </select>
      </label>
      <label className="field">{planType === 'single' ? 'Fecha deseada' : 'Fecha del anticipo y primer pago'}
        <input required type="date" min={localDate()} value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      {planType === 'installments' && <>
        <label className="field">Anticipo en MXN
          <input required inputMode="decimal" min="0" value={downPayment} onChange={(event) => setDownPayment(event.target.value)} />
        </label>
        <label className="field">Número de mensualidades (1 a 60)
          <input required type="number" min="1" max="60" step="1" value={installmentCount} onChange={(event) => setInstallmentCount(event.target.value)} />
        </label>
        <label className="field">Tasa anual fija en % (0 si no aplica)
          <input required inputMode="decimal" min="0" value={annualRate} onChange={(event) => setAnnualRate(event.target.value)} />
        </label>
        <label className="field">Comisión inicial en MXN
          <input required inputMode="decimal" min="0" value={upfrontFee} onChange={(event) => setUpfrontFee(event.target.value)} />
        </label>
        <label className="field">Comisión mensual en MXN
          <input required inputMode="decimal" min="0" value={monthlyFee} onChange={(event) => setMonthlyFee(event.target.value)} />
        </label>
        <p className="text-sm text-slate-600 md:col-span-2">Se calcula una tasa fija y pagos mensuales. Si una cuota queda fuera del horizonte de 12 meses, el resultado será incompleto y no se marcará como viable.</p>
      </>}
      <button className="button-primary md:col-span-2"><ChartNoAxesCombined size={18} /> Evaluar compra</button>
      {error && <p className="error-message md:col-span-2" role="alert">{error}</p>}
    </form>
    {result && <section className={`result-card result-${result.evaluation.status}`} aria-live="polite">
      <p className="eyebrow">Resultado determinista · horizonte de 12 meses</p>
      <h2>{statusText[result.evaluation.status]}</h2>
      <p className="mt-2">Fecha evaluada: <strong>{displayDate(date)}</strong></p>
      {result.evaluation.earliestSafeDate && <p className="mt-2">Fecha más próxima encontrada: <strong>{displayDate(result.evaluation.earliestSafeDate)}</strong></p>}
      <dl className="result-facts">
        <div><dt>Saldo proyectado mínimo</dt><dd>{money(result.evaluation.minimumProjectedBalanceCents)}</dd></div>
        <div><dt>Reserva esencial usada</dt><dd>{money(result.evaluation.requiredReserveCents)}</dd></div>
      </dl>
      {result.plan && <dl className="result-facts">
        <div><dt>Mensualidad estimada</dt><dd>{money(result.plan.monthlyPaymentCents)}</dd></div>
        <div><dt>Interés total</dt><dd>{money(result.plan.totalInterestCents)}</dd></div>
        <div><dt>Comisiones</dt><dd>{money(result.plan.totalFeesCents)}</dd></div>
        <div><dt>Costo total estimado</dt><dd>{money(result.plan.totalCostCents)}</dd></div>
      </dl>}
      {result.evaluation.reasons.map((reason) => <p className="mt-3" key={reason}>{reason}</p>)}
      {result.evaluation.missingData.length > 0 && <div className="mt-4"><h3>Datos que faltan</h3><ul className="list-disc pl-5">{result.evaluation.missingData.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {result.evaluation.assumptions.length > 0 && <div className="mt-4"><h3>Supuestos</h3><ul className="list-disc pl-5">{result.evaluation.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {result.plan && <div className="mt-4"><h3>Calendario de pagos</h3><ul className="list-disc pl-5">{result.plan.payments.map((payment, index) => (
        <li key={`${payment.date}-${index}`}>{displayDate(payment.date)} · {money(payment.amountCents)}</li>
      ))}</ul><ul className="mt-3 list-disc pl-5">{result.plan.assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {result.plan && alternatives.length > 0 && <div className="mt-4">
        <h3>Alternativas de plazo</h3>
        <ul className="mt-2 space-y-2">{alternatives.map((alternative) => (
          <li className="rounded-lg bg-sand-50 p-3 text-sm" key={alternative.months}>
            {alternative.months} meses · {money(alternative.monthlyPaymentCents)} al mes · costo total {money(alternative.totalCostCents)} · {statusText[alternative.status]}
          </li>
        ))}</ul>
      </div>}
      <p className="mt-4 text-sm">Las cifras dependen de la precisión y cobertura de tus registros; no son una garantía.</p>
    </section>}
  </div>
}

function SettingsPage({ store }: { store: Store }) {
  const { user } = useAuth()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  function exportData(format: 'json' | 'csv') {
    setError('')
    setMessage('')
    try {
      const date = localDate()
      if (format === 'json') {
        downloadFile(`planduo-export-${date}.json`, financeExportJson({
          exportedAt: new Date().toISOString(),
          currency: 'MXN',
          openingBalanceCents: store.openingBalanceCents,
          transactions: store.recordedTransactions,
          recurrenceRules: store.recurrenceRules,
          financialPlanItems: store.financialPlanItems,
        }), 'application/json;charset=utf-8')
      } else {
        downloadFile(`planduo-export-${date}.csv`, financeExportCsv({
          transactions: store.recordedTransactions,
          recurrenceRules: store.recurrenceRules,
          financialPlanItems: store.financialPlanItems,
        }), 'text/csv;charset=utf-8')
      }
      setMessage('Exportación preparada con los registros que puedes consultar.')
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'No se pudo preparar la exportación.')
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (deleteConfirmation !== 'ELIMINAR') {
      setError('Escribe ELIMINAR para confirmar la solicitud.')
      return
    }
    if (!supabase || !user) {
      setError('No hay una sesión activa para eliminar la cuenta.')
      return
    }
    setDeleteBusy(true)
    try {
      const { data, error: deleteError } = await supabase.functions.invoke<{ deleted: boolean }>('delete-account', {
        body: { confirmation: 'ELIMINAR' },
      })
      if (deleteError) throw deleteError
      if (!data?.deleted) throw new Error('El servidor no confirmó el borrado de la cuenta.')
      window.location.assign('/')
    } catch (deleteError) {
      setError(deleteError instanceof Error
        ? `${deleteError.message} La sesión debe haberse iniciado recientemente; vuelve a entrar si es necesario.`
        : 'No se pudo completar el borrado. Vuelve a iniciar sesión e inténtalo otra vez.')
    } finally {
      setDeleteBusy(false)
    }
  }

  return <div>
    <div className="page-heading"><div><p className="eyebrow">Privacidad y preferencias</p><h1>Configuración</h1></div></div>
    <section className="panel">
      <h2>Exportar tus datos</h2>
      <p className="mt-2 text-sm text-slate-600">Descarga en CSV o JSON el saldo inicial, movimientos, recurrencias, metas y deudas que tienes permiso para consultar. El archivo se crea solo cuando lo solicitas y no se guarda en PlanDuo.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="button-primary" onClick={() => exportData('json')}>Descargar JSON</button>
        <button className="button-secondary" onClick={() => exportData('csv')}>Descargar CSV</button>
      </div>
    </section>
    <section className="panel mt-4">
      <h2>Asistente y pagos</h2>
      <p className="mt-2 text-sm text-slate-600">El asistente solo envía temas educativos genéricos con consentimiento. Los pagos siguen deshabilitados.</p>
      <Link className="mt-3 inline-block font-semibold text-petrol-800 underline" to="/app/assistant">Abrir asistente</Link>
    </section>
    <section className="panel mt-4">
      <h2>Eliminar cuenta y datos</h2>
      <p className="mt-2 text-sm text-slate-600">Se borran tus registros privados y tu acceso. Si otra persona sigue activa en el hogar, los registros compartidos se conservan y se transfieren a esa persona; si no, se elimina el hogar y sus datos.</p>
      {!deleteOpen
        ? <button className="button-danger mt-4" type="button" onClick={() => setDeleteOpen(true)}>Solicitar borrado permanente</button>
        : <form className="mt-4 grid gap-3" onSubmit={(event) => void deleteAccount(event)}>
          <label className="field">Escribe ELIMINAR para continuar
            <input autoComplete="off" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} />
          </label>
          <p className="text-sm text-slate-600">La operación requiere una sesión iniciada en los últimos 10 minutos. Descarga primero tus datos si quieres conservar una copia.</p>
          <div className="flex flex-wrap gap-2">
            <button className="button-danger" type="submit" disabled={deleteBusy || deleteConfirmation !== 'ELIMINAR'}>
              {deleteBusy ? 'Eliminando…' : 'Eliminar cuenta definitivamente'}
            </button>
            <button className="button-secondary" type="button" disabled={deleteBusy} onClick={() => {
              setDeleteOpen(false)
              setDeleteConfirmation('')
            }}>Cancelar</button>
          </div>
        </form>}
    </section>
    {error && <p className="error-message mt-4" role="alert">{error}</p>}
    {message && <p className="mt-4 rounded-xl bg-mint-100 p-3 text-sm text-petrol-950" role="status">{message}</p>}
  </div>
}

export function AppWorkspace() {
  const { user, signOut } = useAuth()
  const store = useFinanceStore(user?.id ?? null)
  const navigate = useNavigate()
  const [authError, setAuthError] = useState('')

  async function exitAccount() {
    setAuthError('')
    try {
      await signOut()
      navigate('/')
    } catch (signOutError) {
      setAuthError(signOutError instanceof Error ? signOutError.message : 'No se pudo cerrar la sesión.')
    }
  }

  if (store.loading) return <main className="grid min-h-screen place-items-center" aria-busy="true">Cargando tus movimientos…</main>
  if (store.error) return <main className="mx-auto max-w-xl p-6"><h1>No pudimos abrir tu hogar</h1><p className="mt-3" role="alert">{store.error}</p><button className="button-primary mt-5" onClick={() => void store.reload()}>Volver a intentar</button></main>

  return (
    <div className="workspace">
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="workspace-header">
        <Link to="/app" className="brand">PlanDuo</Link>
        <nav className="desktop-nav" aria-label="Navegación principal">
          <NavLink end to="/app"><House size={17} /> Inicio</NavLink>
          <NavLink to="/app/movements"><Wallet size={17} /> Movimientos</NavLink>
          <NavLink to="/app/calendar"><CalendarDays size={17} /> Calendario</NavLink>
          <NavLink to="/app/planner"><CircleDollarSign size={17} /> Planificar</NavLink>
          <NavLink to="/app/assistant"><Sparkles size={17} /> IA</NavLink>
          <NavLink to="/app/goals"><Target size={17} /> Metas</NavLink>
          <NavLink to="/app/partner"><UsersRound size={17} /> Pareja</NavLink>
        </nav>
        <div className="header-actions">
          <button className="icon-button" aria-label="Cerrar sesión" onClick={() => void exitAccount()}><LogOut size={18} /></button>
          <Link className="icon-button" aria-label="Configuración" to="/app/settings"><Settings size={18} /></Link>
        </div>
      </header>
      {authError && <p className="error-message mx-auto mt-3 max-w-6xl" role="alert">{authError}</p>}
      <main id="main-content" className="workspace-content" tabIndex={-1}>
        <Routes>
          <Route index element={<HomePage store={store} />} />
          <Route path="movements" element={<MovementsPage store={store} />} />
          <Route path="calendar" element={<CalendarPage transactions={store.transactions} />} />
          <Route path="planner" element={<PlannerPage store={store} />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="goals" element={<FinancialPlanPage store={store} />} />
          <Route path="partner" element={<PartnerPage />} />
          <Route path="settings" element={<SettingsPage store={store} />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </main>
      <nav className="mobile-nav" aria-label="Navegación principal">
        <NavLink end to="/app" aria-label="Inicio"><House size={19} /><span>Inicio</span></NavLink>
        <NavLink to="/app/movements" aria-label="Movimientos"><Wallet size={19} /><span>Movs.</span></NavLink>
        <NavLink to="/app/calendar" aria-label="Calendario"><CalendarDays size={19} /><span>Agenda</span></NavLink>
        <NavLink to="/app/planner" aria-label="Planificar"><CircleDollarSign size={19} /><span>Plan</span></NavLink>
        <NavLink to="/app/assistant" aria-label="Asistente de IA"><Sparkles size={19} /><span>IA</span></NavLink>
        <NavLink to="/app/goals" aria-label="Metas y deudas"><Target size={19} /><span>Metas</span></NavLink>
        <NavLink to="/app/partner" aria-label="Pareja"><UsersRound size={19} /><span>Pareja</span></NavLink>
      </nav>
    </div>
  )
}
