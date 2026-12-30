import { Link } from 'react-router-dom'
import { ArrowRight, LockKeyhole, Sparkles } from 'lucide-react'

export function LandingPage() {
  return (
    <main className="min-h-screen bg-sand-50 text-ink-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <span className="text-xl font-bold text-petrol-950">PlanDuo</span>
        <Link className="rounded-lg border border-petrol-800 px-4 py-2 font-semibold text-petrol-800" to="/auth">Entrar</Link>
      </header>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1.2fr_.8fr] md:items-center">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-mint-100 px-3 py-1 text-sm font-semibold text-petrol-800">
            <Sparkles size={16} aria-hidden="true" /> Decisiones antes de gastar
          </p>
          <h1 className="max-w-xl text-4xl font-bold leading-tight text-petrol-950 md:text-6xl">
            Decidan juntos cuándo sí pueden permitírselo.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-slate-600">
            Planifiquen ingresos, obligaciones y metas con cifras verificables y sin asumir certeza.
          </p>
          <Link className="mt-8 inline-flex items-center gap-2 rounded-xl bg-petrol-800 px-5 py-3 font-bold text-white" to="/auth">
            Crear cuenta <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link className="ml-3 mt-8 inline-block rounded-xl border border-petrol-800 px-5 py-3 font-bold text-petrol-800" to="/demo">
            Explorar demo
          </Link>
        </div>
        <aside className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm" aria-label="Ejemplo de recomendación">
          <p className="text-sm font-semibold text-slate-500">Próxima compra</p>
          <div className="mt-5 rounded-2xl bg-mint-100 p-5">
            <p className="font-bold text-petrol-950">Podría ser viable con ajustes</p>
            <p className="mt-2 text-sm text-petrol-800">Calcularemos fechas, reserva y obligaciones antes de recomendar.</p>
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><LockKeyhole size={16} /> Datos privados y compartidos separados.</p>
        </aside>
      </section>
    </main>
  )
}
