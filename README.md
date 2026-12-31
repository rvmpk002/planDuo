# PlanDuo

PlanDuo es una aplicación PWA mobile-first para presupuestos personales o de pareja en México. El MVP busca responder si una compra es viable y cuándo podría serlo, usando cálculos deterministas y centavos enteros.

## Estado

Están implementados el **Hito 1**, el núcleo del **Hito 2**, partes del **Hito 3** y la primera entrega del **Hito 4**: landing, autenticación, onboarding, movimientos manuales y recurrentes, calendario, dashboard, evaluación determinista de compras, CRUD de metas/deudas, escenario estimado de liquidación y chat educativo con dictado y lectura en voz alta. La IA externa requiere que cada persona agregue su propia clave de Gemini; el chat no recibe los registros de PlanDuo.

## Requisitos

- Node.js 20.19+ o 22.12+
- npm 10 o superior
- Proyecto Supabase para autenticación y persistencia remota
- Supabase CLI opcional para migraciones locales

## Arranque

```powers
npm install
cp .env.example .env.local
npm run dev
```

La aplicación requiere Supabase configurado para iniciar sesión y cargar o guardar información. Si faltan las variables de Supabase, las operaciones se bloquean; no hay modo demo ni almacenamiento alternativo de datos financieros en el navegador.

Las recurrencias se expanden como proyecciones virtuales para calendario y cálculos; no crean cargos, pagos ni movimientos históricos. Desde una deuda puedes programar el pago mínimo y su comisión mensual como recurrencia; si registras el pago real con la categoría programada y la misma fecha, la proyección no lo duplica. El estimador permite una comisión mensual y un cambio futuro de tasa configurables, con supuestos visibles. El planificador calcula anticipo, mensualidades, intereses y comisiones, compara plazos alternativos y solo recomienda si el calendario completo cabe en el horizonte de 12 meses.

## Configuración de Supabase

1. Crea un proyecto en Supabase.
2. Obtén Project URL y la Publishable Key desde Connect/API. Para el entorno local, `npx supabase status` muestra la URL y la clave pública (no uses la Secret/Service Role Key en el navegador).
3. Configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env.local`.
4. En Authentication > URL Configuration agrega `http://localhost:5173/onboarding`, `http://localhost:5173/**` para redirecciones de invitación y las URLs de producción permitidas.
5. Para habilitar Google, activa el proveedor Google en Authentication > Providers y configura el OAuth Client ID y Client Secret creados en Google Cloud. Usa como URI de redirección de Google la URL de callback que muestra Supabase (normalmente `https://<project-ref>.supabase.co/auth/v1/callback`). Añade también los destinos de la aplicación a la lista de URLs permitidas en Authentication > URL Configuration.
6. Aplica migraciones desde Supabase CLI:

```powers
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push
```

Las migraciones no requieren servicio externo para inspeccionarse. La primera migración crea el usuario, su perfil, su hogar individual y su suscripción Free mediante trigger seguro.

Con Docker Desktop activo, `npx supabase start` levanta la pila local y `npx supabase status` entrega URL y clave pública. Configúralas en `.env.local` y reinicia Vite para conectar la interfaz; no copies ninguna clave secreta al frontend.

## Publicación en Vercel

`vercel.json` reescribe las rutas de la SPA a `index.html`. Esto permite abrir directamente rutas como `/auth`, `/onboarding` y `/app`, incluidas las redirecciones de confirmación de correo de Supabase.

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

## Datos y conexión

Los movimientos, recurrencias, metas y deudas se consultan y guardan en Supabase. Se mantienen en memoria mientras se renderiza la aplicación, no en almacenamiento del navegador. La sesión de Supabase también se mantiene solo en memoria; al recargar la página, hay que iniciar sesión de nuevo. El service worker almacena únicamente el shell y recursos estáticos para instalación; nunca intercepta ni guarda solicitudes/respuestas de Auth, API o datos financieros.

## Asistente con voz

El asistente permite escribir o dictar preguntas, muestra la respuesta en un chat y la lee en voz alta. El dictado depende del reconocimiento de voz del navegador/dispositivo; el proveedor recibe la transcripción, no el audio directamente. Por defecto, el historial solo vive en memoria y no se guarda. Si la persona activa por separado “Guardar mis preguntas y respuestas”, se conserva en `ai_chat_messages` en Supabase, aislado por usuario mediante RLS; se puede desactivar el guardado sin borrar lo anterior, o borrar explícitamente todo el historial.

El administrador debe elegir un modelo vigente en Google AI Studio, generar una clave maestra aleatoria de 32 bytes para cifrar las claves personales y después aplicar las migraciones y desplegar la función:

```powers
npx supabase db push
npx supabase functions deploy ai-consult
```

La migración `202612300006_ai_chat_history.sql` crea la tabla de historial con permisos de lectura y borrado propios para cada usuario. Aplícala antes de activar la persistencia del historial en la interfaz.

Genera la clave maestra una sola vez (por ejemplo, con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`) y registra `GEMINI_MODEL` y `AI_CREDENTIALS_ENCRYPTION_KEY` en los secretos de Edge Functions de Supabase. Respalda la clave maestra de forma segura: si se pierde o se cambia, las claves guardadas deberán volver a cargarse. Nunca guardes estos valores en `.env.local`, en Git ni con prefijo `VITE_`.

Cada persona crea su propia clave de Gemini en Google AI Studio y la agrega desde el chat; iniciar sesión con Google en PlanDuo no la crea automáticamente. La aplicación la cifra con AES-GCM en el servidor, no la devuelve al navegador y la usa solo para esa cuenta. PlanDuo no aplica cuotas diarias o mensuales de consultas; también aplican los límites propios de esa clave/proyecto de Gemini. Cada persona debe aceptar el consentimiento; las preguntas se envían a Google, pero no se adjuntan movimientos, saldos, metas ni otros registros del hogar. El servicio de voz del navegador/dispositivo puede procesar el audio según sus propias condiciones. No se garantiza disponibilidad ni gratuidad ilimitada.

El borrado de cuenta requiere haber iniciado sesión en los últimos 10 minutos y confirmar escribiendo `ELIMINAR`. Los registros privados del solicitante se borran. Si queda otra persona activa, se conserva lo compartido, se le transfieren los registros y la propiedad del hogar; los saldos iniciales de cuentas que eran privadas no se transfieren. Si no queda otra persona activa, se elimina el hogar completo. El secreto de servicio solo se usa en Edge Functions.

Para habilitar ese flujo, aplica las migraciones y despliega `delete-account` en Supabase:

```powers
npx supabase db push
npx supabase functions deploy delete-account
```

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
- La integración educativa envía solo temas predefinidos y requiere consentimiento específico; nunca agregar datos financieros del hogar a las solicitudes.
- El JSON y CSV incluyen movimientos, recurrencias, metas y deudas visibles según RLS. El borrado de cuenta está implementado en la Edge Function protegida; aún falta aplicar y validar la migración en el proyecto remoto.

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
