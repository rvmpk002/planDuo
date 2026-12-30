# PlanDuo

PlanDuo es una aplicación PWA mobile-first para presupuestos personales o de pareja en México. El MVP busca responder si una compra es viable y cuándo podría serlo, usando cálculos deterministas y centavos enteros.

## Estado

Están implementados el **Hito 1** (validado en Supabase local; falta probar un proyecto remoto), el núcleo del **Hito 2** y partes del **Hito 3**: landing, demo ficticia, autenticación, onboarding, movimientos manuales y recurrentes, calendario, dashboard, evaluación determinista de compras, CRUD de metas/deudas y escenario estimado de liquidación. El dato financiero real no se envía a proveedores IA: IA externa está deshabilitada.

## Requisitos

- Node.js 20.19+ o 22.12+
- npm 10 o superior
- Cuenta opcional de Supabase para autenticación y persistencia
- Supabase CLI opcional para migraciones locales

## Arranque

```powers
npm install
cp .env.example .env.local
npm run dev
```

Sin variables de Supabase, la landing y el modo de demostración funcionan sin simular una sesión real. La demo usa exclusivamente movimientos ficticios guardados en el almacenamiento local del navegador. La autenticación y persistencia real requieren configurar Supabase.

Para recorrer la app sin credenciales, abre la landing y elige **Explorar demo**. En demo puedes registrar, editar y eliminar movimientos, recurrencias, metas y deudas, y probar el planificador. No ingreses información financiera real en ese modo.

Las recurrencias se expanden como proyecciones virtuales para calendario y cálculos; no crean cargos, pagos ni movimientos históricos. Las metas y deudas se pueden registrar y editar. El simulador de deuda calcula un escenario con pago fijo, tasa anual dividida entre 12 y sin comisiones; si falta tasa, explicita el supuesto de 0%. No integra esos pagos en el flujo de efectivo. El JSON exporta los registros disponibles; el CSV contiene movimientos registrados.

## Configuración de Supabase

1. Crea un proyecto en Supabase.
2. Obtén Project URL y la Publishable Key desde Connect/API. Para el entorno local, `npx supabase status` muestra la URL y la clave pública (no uses la Secret/Service Role Key en el navegador).
3. Configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env.local`.
4. En Authentication > URL Configuration agrega `http://localhost:5173/onboarding` y las URLs de producción permitidas.
5. Aplica migraciones desde Supabase CLI:

```powers
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push
```

Las migraciones no requieren servicio externo para inspeccionarse. La primera migración crea el usuario, su perfil, su hogar individual y su suscripción Free mediante trigger seguro.

Con Docker Desktop activo, `npx supabase start` levanta la pila local y `npx supabase status` entrega URL y clave pública. Configúralas en `.env.local` y reinicia Vite para conectar la interfaz; no copies ninguna clave secreta al frontend.

## Scripts

```powers
npm run dev
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e
```

Instala el navegador de E2E una vez con `npx playwright install chromium`. La suite corre en escritorio y viewport móvil de 375px; no requiere Supabase.

## PWA y modo sin conexión

En build de producción la app registra un service worker. Solo almacena el shell y assets estáticos; no cachea respuestas de Supabase ni datos financieros. Sin conexión queda disponible el shell de la aplicación, pero las operaciones remotas necesitan red. La demo conserva únicamente sus datos ficticios en el almacenamiento local.

## Esquema principal

```mermaid
erDiagram
  AUTH_USER ||--|| PROFILES : tiene
  AUTH_USER ||--o{ HOUSEHOLD_MEMBERS : pertenece
  HOUSEHOLDS ||--o{ HOUSEHOLD_MEMBERS : contiene
  HOUSEHOLDS ||--o{ INVITATIONS : crea
  HOUSEHOLDS ||--o{ ACCOUNTS : posee
  HOUSEHOLDS ||--o{ TRANSACTIONS : registra
  HOUSEHOLDS ||--o{ RECURRENCE_RULES : programa
  HOUSEHOLDS ||--o{ DEBT_GOALS : contiene
  HOUSEHOLDS ||--o{ SCENARIO_RUNS : conserva
  HOUSEHOLDS ||--o{ AI_USAGE : cuenta
  HOUSEHOLDS ||--|| SUBSCRIPTIONS : tiene
  TRANSACTIONS }o--|| ACCOUNTS : usa
  TRANSACTIONS }o--o| CATEGORIES : clasifica
```

Las políticas RLS exigen membresía activa. Los registros privados requieren además que `owner_user_id` sea el usuario autenticado. La aceptación de invitación se ejecuta en una función transaccional controlada. Las validaciones remotas aún requieren un proyecto Supabase y no se han probado en una instancia conectada.

## Seguridad y privacidad

- No usar `service_role` en el navegador.
- No usar nombres obsoletos o valores reales de proveedores IA.
- No guardar tokens de invitación planos.
- No enviar datos financieros reales a Gemini/Groq sin una evaluación aprobada y consentimiento específico.
- Exportación y eliminación completa se implementarán en Hito 5.

## Pruebas RLS

Con Supabase CLI y Docker disponibles:

```powers
npx supabase start
npx supabase db reset
npx supabase test db
```

Las pruebas de aislamiento SQL están en `supabase/tests/household_isolation.test.sql`. Incluyen usuarios A/B/C, separación privado/compartido para movimientos, metas y deudas, edición compartida y protección contra apropiación de registros. `npx supabase db reset` y `npx supabase test db` se ejecutaron correctamente en la pila local: 19 pruebas pgTAP aprobadas. `npx supabase db lint --schema public` no encontró errores. El lint de todos los esquemas reporta además una referencia faltante en la función de infraestructura `extensions.apply_pg_net_grants`; el esquema `public` pasa. Auth local, onboarding y CRUD básico de movimientos, recurrencias, metas y deudas se probaron con la UI conectada. Esto no sustituye validación contra un proyecto Supabase remoto.

## Documentación de decisiones

- [DECISIONS.md](./DECISIONS.md)
- [BACKLOG.md](./BACKLOG.md)
- [MASTER_SPEC_finanzas_pareja.md](./MASTER_SPEC_finanzas_pareja.md)
