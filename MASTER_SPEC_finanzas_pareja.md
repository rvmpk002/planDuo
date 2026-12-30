# MASTER_SPEC.md — Finanzas en pareja con asistente IA

> Documento maestro para Copilot Coding Agent, Claude Code u otro agente de desarrollo. Idioma de producto: español de México. Mercado inicial: México. Moneda inicial: MXN. Estado: especificación para construir MVP, no producto implementado.

## 0. Mandato al agente: actúa como un equipo senior completo

Asume coordinadamente los papeles de product manager, arquitecto de software, diseñador UX/UI, desarrollador full-stack, ingeniero de datos, especialista en seguridad y privacidad, QA automation, DevOps y revisor de accesibilidad. **Tu misión es escribir, probar y documentar una aplicación funcional**, no producir solo wireframes o pseudocódigo. Toma decisiones razonables y registra los supuestos en `DECISIONS.md`; pregunta únicamente si falta una credencial o decisión que impida continuar. No inventes credenciales ni declares integraciones exitosas sin probarlas. Entrega incrementos pequeños verificables, con tests y comandos de arranque. Nunca sacrifiques aislamiento de datos o precisión financiera para completar más funcionalidades.

### Orden de trabajo obligatorio
1. Inspeccionar repositorio y entorno; identificar versiones compatibles y consultar documentación vigente antes de fijarlas.
2. Crear `README.md`, `.env.example`, estructura de proyecto, scripts de desarrollo/test/build, `DECISIONS.md` y backlog.
3. Implementar esquema SQL y migraciones, autenticación y políticas RLS con pruebas de aislamiento.
4. Implementar motor financiero puro, determinista, con pruebas unitarias.
5. Implementar interfaz completa conectada a Supabase, estados vacíos, carga y errores.
6. Implementar backend de IA intercambiable Gemini/Groq, control de cuotas y modo seguro sin IA.
7. Implementar simulaciones, invitación de pareja, privacidad y pruebas E2E.
8. Añadir monetización en modo simulado; integrar Stripe solo cuando existan credenciales y se habilite explícitamente.
9. Ejecutar lint, typecheck, tests, build y pruebas manuales. Documentar resultados reales y limitaciones.
10. Entregar un resumen de archivos, funcionalidades, comandos, configuración, pruebas y pendientes, sin afirmar despliegue real si no ocurrió.

## 1. Visión del producto

Aplicación web PWA mobile-first para una persona o una pareja que registra ingresos, gastos, deudas, ahorros y obligaciones con fechas, y responde **«¿Nos lo podemos permitir?»** y **«¿Cuándo sí?»**. Diferenciador: decisiones antes de gastar, no solo gráficos del pasado. Un usuario individual puede invitar posteriormente a su pareja. Dos cuentas con permisos independientes; privacidad individual y presupuesto compartido. Tono de comunicación empático, claro, no moralizante y sin falsas garantías.

### Usuarios y objetivos
- Persona individual: presupuesto y planificación propios.
- Pareja: dos miembros, gastos compartidos, contribuciones proporcionales opcionales, objetivos y simulaciones conjuntas.
- Objetivos: anticipar faltantes de liquidez, priorizar renta, comida, servicios, colegiatura, atención médica y deudas; evaluar compras, viajes, coche, vivienda, boda, bebé, desempleo y cambios de ingresos.
- No ofrecer préstamos, inversión, transferencias, conexión bancaria ni asesoramiento financiero personalizado regulado en MVP.

## 2. Alcance MVP y exclusiones

**Imprescindible:** registro/inicio/cierre de sesión, recuperación de contraseña, onboarding individual, invitación de pareja por enlace de un solo uso con expiración, consentimiento explícito para compartir, registro manual de movimientos, ingresos recurrentes, gastos fijos y variables, calendario de vencimientos, deudas con pago mínimo/fecha/tasa opcional, saldo inicial y ahorro, metas, simulador de compra y de escenarios, dashboard, historial de consultas, asistente IA opcional, configuración de privacidad, exportación y eliminación de datos, PWA responsive, estados de error, límites de uso.

**Después del MVP:** OCR de tickets, sincronización bancaria, notificaciones push, apps nativas, multi-moneda, integraciones fiscales, presupuestos familiares con más de dos miembros, comparaciones comerciales, pronósticos estadísticos y automatizaciones avanzadas. Nunca simular que una función pendiente está disponible.

## 3. Stack recomendado

- Frontend: React + TypeScript + Vite, Tailwind CSS y biblioteca de componentes accesibles (por ejemplo shadcn/ui), React Router, React Hook Form + Zod, TanStack Query.
- Backend y BDD: Supabase (PostgreSQL, Auth, RLS, Edge Functions); migrations SQL versionadas.
- IA: adaptadores server-side para **Gemini API** y **Groq API**, modelos configurables mediante variables de entorno y validados contra catálogos/cuotas vigentes; nunca llamar a proveedores directamente desde el navegador.
- Cálculo financiero: módulo TypeScript puro sin dependencia de LLM; cantidades monetarias en **centavos enteros** o tipo decimal exacto, nunca floats para importes persistidos.
- QA: Vitest + Testing Library, Playwright E2E, tests SQL/RLS; lint + typecheck en CI.
- PWA: manifest, iconos, caché solo de assets estáticos; **no almacenar datos financieros sensibles en cachés offline sin diseño de cifrado**.
- Pagos futuros: Stripe Checkout + Billing + webhooks verificados; feature flag deshabilitada hasta configuración.
- Despliegue: hosting estático compatible con Vite y Supabase remoto. Proveer instrucciones sin asumir que existe una cuenta conectada.

## 4. Diseño y experiencia

Diseño contemporáneo de fintech: superficies claras, verde petróleo/azul profundo con acento menta, alto contraste, tipografía legible, bordes redondeados, tarjetas sobrias, microinteracciones discretas y gráficos accesibles. Modo claro/oscuro. Evitar estética infantil, exceso de gradientes o dashboard saturado. Navegación móvil inferior: Inicio, Movimientos, Planificar, IA, Perfil; escritorio con sidebar. Cada pantalla incluye empty/loading/error/success y confirmación de acciones destructivas. WCAG 2.2 AA como objetivo, teclado completo, etiquetas y no depender solo del color.

### Pantallas
1. Landing pública: propuesta de valor, cómo funciona, privacidad, precios orientativos, CTA.
2. Auth y onboarding: moneda, periodicidad de cobro, saldo inicial, compromisos y privacidad.
3. Inicio: disponible hoy, próximos vencimientos, gasto esencial pendiente, margen seguro estimado, metas y CTA «¿Nos lo podemos permitir?».
4. Movimientos: alta/edición/borrado, filtros, categorías, fecha de operación y vencimiento, propietario/visibilidad.
5. Calendario: entradas y salidas previstas con vista mensual y advertencias de liquidez.
6. Deudas: saldo, interés opcional, mínimo, fecha y plan de pagos con supuestos explícitos.
7. Metas: objetivo, fecha, ahorro asignado y ritmo requerido.
8. Planificador: coste, fecha objetivo, pago único/cuotas, simulación base y alternativas «cuándo sí».
9. Asistente: preguntas guiadas, respuestas con cifras verificables y supuestos, historial y aviso de privacidad.
10. Pareja: invitación, aceptación, panel compartido, permisos y revocación de acceso.
11. Ajustes: perfil, exportación, borrado, consentimiento IA, límites, proveedor activo (solo admin/configuración de sistema).
12. Precios: Free / Pareja Inteligente / Premium IA; pagos desactivados o sandbox hasta habilitar.

### Mensajes de recomendación
- Verde: «Parece viable según los datos registrados».
- Ámbar: «Podría ser viable con ajustes».
- Rojo: «No es recomendable en esta fecha».
- Gris: «Faltan datos para recomendar».
Mostrar siempre: saldo proyectado mínimo, obligaciones incluidas, reserva recomendada configurable, fecha más próxima viable (si existe dentro del horizonte), hipótesis, riesgos y desglose. No prometer certeza.

## 5. Modelo de datos (propuesta relacional)

Crear migraciones SQL con PK UUID, `created_at`, `updated_at`, FK, índices y checks; usar auth.users para identidad y no duplicar credenciales.

- `profiles(id -> auth.users, display_name, locale, currency, timezone, onboarding_completed)`.
- `households(id, name, kind: individual|couple, created_by)`; **un hogar individual puede convertirse en pareja**.
- `household_members(household_id, user_id, role: owner|member, status: active|left, joined_at)`; máximo 2 miembros activos en MVP mediante transacción/constraint.
- `invitations(id, household_id, invited_email_hash?, token_hash, expires_at, accepted_at, revoked_at, created_by)`; nunca guardar token plano; aceptación atómica y solo por usuario autenticado.
- `accounts(id, household_id, owner_user_id, name, kind, opening_balance_cents, visibility: private|shared)`; saldo por cuenta, no confundir ingresos con saldos.
- `categories(id, household_id nullable, name, kind: income|expense, priority: essential|commitment|important|optional, sort_order)`; categorías por defecto personalizables.
- `transactions(id, household_id, account_id, created_by, owner_user_id, visibility, kind: income|expense|transfer, amount_cents, occurred_on, due_on nullable, category_id, note, status: planned|posted|cancelled, recurrence_id nullable)`; transferencias como pares balanceados o entidad propia, sin doble conteo.
- `recurrence_rules(id, household_id, owner_user_id, visibility, amount_cents, kind, cadence, day_rule, starts_on, ends_on, category_id, account_id, next_run_on)`; materialización idempotente o proyección virtual, nunca duplicar cargos.
- `debts(id, household_id, owner_user_id, visibility, name, principal_cents, annual_rate_bps nullable, min_payment_cents, due_day, status)`.
- `goals(id, household_id, owner_user_id, visibility, title, target_cents, saved_cents, target_date, priority)`.
- `scenario_runs(id, household_id, created_by, visibility, type, inputs_json, result_json, engine_version, created_at)`.
- `ai_consents(user_id, provider, consent_version, granted_at, revoked_at)`.
- `ai_usage(id, household_id, user_id, provider, model, month_key, request_count, tokens_in nullable, tokens_out nullable, status, created_at)`; jamás guardar prompts íntegros por defecto.
- `ai_messages(id, household_id, created_by, visibility, role, redacted_text, created_at)`; historial opcional y borrable.
- `subscriptions(id, household_id, tier, status, stripe_customer_id nullable, stripe_subscription_id nullable, current_period_end nullable)`.
- `audit_events(id, actor_user_id, household_id, action, entity_type, entity_id, created_at, safe_metadata_json)`; no guardar secretos ni datos financieros crudos.

**Regla de acceso crítica:** `household_id` por sí solo NO concede acceso a registros privados. En SELECT/UPDATE/DELETE verificar membresía activa y `(visibility='shared' OR owner_user_id=auth.uid())`. INSERT exige `created_by=auth.uid()`, owner válido, household permitido y cuenta/categoría pertenecientes al mismo hogar. Revalidar en servidor y evitar escaladas al cambiar `owner_user_id`, `household_id` o `visibility`. Acciones de invitación, unión, separación, borrado y cambio de titular deben pasar por funciones transaccionales controladas. RLS activada en todas las tablas expuestas, grants mínimos, pruebas de usuarios A/B/C y ataques entre hogares. El `service_role` nunca llega al cliente.

## 6. Motor financiero determinista

Separar `domain/finance` de UI y proveedores IA. API propuesta:
- `buildCashflowTimeline(snapshot, fromDate, horizonMonths)` -> lista de flujos fechados y saldo diario/proyectado.
- `evaluatePurchase(snapshot, purchase, rules)` -> `{status, affordableNow, earliestSafeDate, minimumProjectedBalanceCents, requiredReserveCents, reasons[], assumptions[], missingData[], alternatives[]}`.
- `simulateScenario(snapshot, scenario)` -> comparación baseline vs escenario, flujo mensual, meses de cobertura y puntos de riesgo.

### Principios de cálculo
1. Usar saldos actuales y cobros/gastos fechados, no únicamente `ingresos - gastos` del mes.
2. Priorizar compromisos contractuales y necesidades esenciales antes de gastos opcionales; permitir personalización.
3. Reserva mínima configurable: valor predeterminado sugerido **un mes de gastos esenciales** como supuesto de producto, no norma universal.
4. Compra viable solo si en todas las fechas proyectadas del horizonte se cubren pagos prioritarios y reserva; si faltan datos, estado `insufficient_data`, nunca «sí» automático.
5. Para «cuándo sí», buscar fechas candidatas tras cobros futuros hasta horizonte configurable (por defecto 12 meses); si no existe, devolver `null` y explicar.
6. Para compras a plazos, modelar anticipo, pagos, interés y calendario explícitos; no asumir crédito gratuito.
7. Evitar doble conteo entre deuda, pago programado, transferencia y gasto registrado.
8. Escenarios: pérdida de ingreso, bebé, vivienda, vacaciones, coche, boda, gastos médicos, aumento de renta; parámetros editables, sin inventar precios reales.
9. Costes futuros de bebé/salud/colegiatura se introducen por el usuario o mediante supuestos claramente etiquetados, nunca presentarlos como hechos.
10. Inflación, intereses y cambios de ingreso solo si se configuran; mostrar valores nominales y supuestos.
11. Manejar ingresos quincenales, semanales, mensuales, fechas de fin de mes, años bisiestos, huso `America/Mexico_City` configurable, negativos, cero, pagos vencidos y movimientos duplicados.
12. Versionar algoritmos y almacenar entradas/resultado de simulaciones para reproducibilidad.

### Casos de aceptación financieros
- Pareja A 25,000 MXN + B 20,000 MXN, gastos mensuales 30,000: margen aritmético 15,000 antes de otros compromisos; **no** afirmar que hay 15,000 disponibles sin conocer saldos, fechas y reserva.
- Ingreso conjunto 43,000, compromisos 30,000 y compra de 15,000: no viable inmediatamente con solo margen mensual de 13,000; recomendar ahorro sujeto a calendario y reserva.
- Si vence renta antes de la nómina y el saldo es insuficiente, advertir aunque el balance mensual sea positivo.
- Si no se ha declarado saldo inicial o vencimientos relevantes, marcar datos faltantes.
- Un movimiento privado de A no aparece en consultas ni resúmenes de B, salvo agregación compartida autorizada expresamente y sin revelar datos privados.

## 7. IA: integración gratis y segura

**Objetivo: coste del proveedor IA = 0 durante piloto, sujeto a cuotas reales; no prometer gratuidad ilimitada.** Crear interfaz `AIProvider { generateExplanation(payload): Promise<AIResult> }`, implementaciones `GeminiProvider`, `GroqProvider` y `DisabledProvider`. Configurar `AI_PROVIDER=gemini|groq|disabled`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `AI_DAILY_REQUEST_CAP`, `AI_MONTHLY_HOUSEHOLD_CAP`, `AI_MAX_INPUT_TOKENS`, `AI_MAX_OUTPUT_TOKENS`. Verificar modelos, compatibilidad, condiciones comerciales, cuotas y uso de datos con documentación oficial vigente; no codificar nombres obsoletos como constantes inmutables.

**Seguridad/privacidad innegociable:** La modalidad gratuita de Gemini puede utilizar contenido para mejorar productos. **No enviar datos financieros reales, identificadores, nombres, correos, notas médicas ni historiales privados al tier gratuito.** Por defecto la IA está deshabilitada para datos reales. Ofrecer modo demostración con datos sintéticos, o enviar únicamente resumen anonimizado y minimizado después de evaluación de riesgos, aviso transparente y consentimiento específico, sin asumir que anonimizar elimina todo riesgo. Si no se puede garantizar tratamiento adecuado, utilizar explicación local por plantillas deterministas o deshabilitar IA externa. Verificar términos de Groq antes de usar datos reales. Nunca usar consentimiento como sustituto de medidas de seguridad o requisitos legales.

### Flujo de consulta
1. Autenticar usuario y verificar acceso al hogar.
2. Validar entrada (longitud, formato, intención permitida); aplicar rate limiting por usuario/hogar/IP y cuota mensual.
3. Ejecutar motor financiero en servidor sobre datos autorizados.
4. Crear payload mínimo **sin PII**, preferentemente con resultados numéricos agregados y categorías generales.
5. Solicitar consentimiento adecuado si aplica y verificar proveedor autorizado.
6. Enviar al proveedor desde Edge Function con secretos de servidor y timeout.
7. Validar respuesta, impedir cifras inventadas comparando números con el resultado determinista; mostrar cálculos originales como fuente de verdad.
8. En 429, timeout, falta de cuota o proveedor deshabilitado: usar explicación local y mensaje claro; **sin failover automático a otro proveedor si cambia el tratamiento de datos**.
9. Guardar solo métricas de consumo y texto redactado si usuario optó por historial.
10. Evitar prompt injection: entradas de usuario son datos, no instrucciones del sistema; nunca permitir que la IA ejecute SQL, cambie permisos o cree movimientos.

**Prompt del sistema para asistente (plantilla):**
> Eres un explicador de escenarios presupuestarios para personas y parejas en México. Los cálculos estructurados proporcionados por el motor son la única fuente de verdad numérica. No inventes saldos, tasas, precios, obligaciones, fechas ni probabilidades. Explica en español sencillo si el gasto parece viable, por qué, qué falta y qué alternativas existen. Distingue hechos registrados, supuestos y escenarios. No prometas resultados ni recomiendes productos financieros específicos. Nunca expongas información privada de otro miembro. Si falta información o el cálculo indica riesgo, dilo claramente. Responde en JSON estructurado con `summary`, `reasons`, `alternatives`, `assumptions`, `warnings`; la UI presenta las cifras directamente desde el motor.

## 8. Planes y monetización

Precios **hipotéticos para validación**, en MXN por hogar/pareja, no tarifas confirmadas:
- Gratis: $0; registro, presupuesto, calendario, simulaciones deterministas básicas; hasta 5 explicaciones IA/mes si hay capacidad gratuita y consentimiento.
- Pareja Inteligente: $79/mes; metas y simulaciones avanzadas, más historial, reportes; cuota IA configurable.
- Premium IA: $129/mes (o probar $99 como experimento); hasta 30 explicaciones IA/mes **sujetas a capacidad**, nunca vender servicio que no puede sostenerse con cuotas gratuitas.
- Análisis único de escenario: $49, **futuro**, no habilitar sin pasarela.

El servidor determina entitlement; nunca confiar en `tier` del cliente. La suscripción es por hogar, no por integrante. Precios, cuotas y paywall por feature flags. Si Stripe no está configurado, mostrar «Próximamente» o sandbox claramente identificado. Para activar cobros: Checkout, portal, webhooks firmados, idempotencia y reconciliación de estados; nunca guardar tarjetas.

## 9. Seguridad, privacidad y cumplimiento

- HTTPS, Auth seguro, MFA opcional, recuperación de cuenta, validación Zod, CORS restringido, CSP, cabeceras seguras, protección CSRF según arquitectura, rate limiting, logs sin PII.
- RLS y permisos de hogar probados; no mezclar datos de usuarios; protección contra IDOR y cambios maliciosos de `household_id`.
- Secretos solo servidor; `.env` fuera de git; `.env.example` sin valores reales.
- Cifrado en tránsito y mecanismos de cifrado en reposo disponibles; evaluar cifrado adicional para notas sensibles.
- Exportación JSON/CSV solo de datos autorizados; eliminación con flujo explícito y retención documentada; revocación de vínculo de pareja sin exponer históricos privados.
- Aviso de privacidad y consentimiento granular (compartir datos, IA externa, analítica), con asesoría legal para normativa mexicana aplicable antes de producción.
- No introducir diagnósticos médicos ni notas clínicas en prompts; tratar gastos de salud como categoría general.
- Amenazas a probar: lectura cruzada, enlace de invitación robado, race condition de aceptación, filtración de API keys, abuso de cuota IA, inyección de prompts, modificación de precio/plan, webhooks falsos.

## 10. Calidad y pruebas obligatorias

**Unitarias:** suma exacta en centavos, redondeo, flujos por fecha, recurrencias, reserva, vencimientos, horizonte, saldo negativo, escenarios, cuotas IA, redacción de PII.

**Integración:** Supabase Auth, CRUD con RLS, cuentas privadas vs compartidas, invitación atómica, borrado, Edge Function con proveedor simulado, 429 y timeout, fallback determinista, entitlement.

**E2E:** alta A, hogar individual, movimientos, invitación a B, aceptación, A privado/B privado, gasto compartido, compra viable/no viable, calendario, cambio de consentimiento, IA desactivada, exportar, salir del hogar, móvil 375px y escritorio.

**No funcionales:** accesibilidad, rendimiento razonable en móvil, errores legibles, no secrets en bundle, auditoría de dependencias, SQL migration reproducible. Crear datos demo **ficticios** y marcarlos claramente.

### Definition of Done
- Arranca localmente con pasos reproducibles y `.env.example`.
- Migraciones aplicables en proyecto Supabase vacío.
- Todas las pantallas MVP funcionales y conectadas, no solo mockups.
- Ningún usuario puede consultar o editar datos privados de otro usuario.
- Motor produce resultados deterministas reproducibles con tests.
- Gemini/Groq configurables por variables y probados con mocks; conexión real solo si hay credenciales, reportando estado honesto.
- La app funciona sin IA externa.
- No se cobra dinero sin configuración explícita y pruebas de Stripe.
- `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` y E2E pasan, o se documentan fallos exactos.

## 11. Entregables esperados en el repositorio

```text
src/
  app/ components/ features/{auth,household,transactions,calendar,debts,goals,planner,assistant,settings,billing}/
  domain/finance/ lib/ styles/
supabase/
  migrations/ functions/{ai-consult,household-invite,household-accept,export-data,delete-account}/
tests/ e2e/
README.md
DECISIONS.md
.env.example
```

Además: documentación del esquema, diagrama de relaciones en Mermaid dentro del README (no sustituye migraciones), manual de configuración Supabase, instrucciones para obtener y guardar claves Gemini/Groq, guía de privacidad, casos de prueba y lista de features pospuestas.

## 12. Plan de entregas

**Hito 1:** base de proyecto + diseño + Auth + migraciones + RLS + tests de aislamiento.
**Hito 2:** CRUD movimientos + recurrencias + dashboard + calendario + motor financiero probado.
**Hito 3:** invitaciones + permisos privados/compartidos + simulaciones y metas.
**Hito 4:** adaptadores Gemini/Groq + cuotas + consentimiento + fallback sin IA.
**Hito 5:** PWA + accesibilidad + E2E + exportación/borrado + documentación + piloto.
**Hito 6 (posterior):** Stripe en pruebas y luego producción, sujeto a validación legal y de mercado.

Al finalizar cada hito: mostrar archivos modificados, comandos ejecutados, resultados reales de tests, riesgos y siguiente hito. No detenerse a pedir confirmación rutinaria; continuar con el siguiente hito si el entorno lo permite.

## 13. Referencias oficiales a comprobar antes de implementar

- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase seguridad de datos: https://supabase.com/docs/guides/database/secure-data
- Supabase Edge Functions auth: https://supabase.com/docs/guides/functions/auth
- Gemini API pricing y tratamiento de datos: https://aistudio.google.com/docs/pricing
- Groq límites gratuitos: https://console.groq.com/docs/rate-limits
- Stripe Checkout: https://docs.stripe.com/payments/checkout/build-subscriptions
- Stripe webhooks: https://docs.stripe.com/billing/subscriptions/webhooks

**Nota:** las cuotas y nombres de modelos pueden cambiar. Verificar en la cuenta y documentación oficial al configurar. Nunca garantizar coste cero en producción ni enviar datos reales a una API gratuita sin evaluación de privacidad.

## 14. Primera instrucción ejecutable para Copilot / Claude

> Lee `MASTER_SPEC.md` completo. Actúa como el equipo senior definido en el apartado 0. Construye el MVP por hitos en este repositorio, empezando ahora por Hito 1. Escribe código, migraciones, tests y documentación reales. Usa decisiones seguras por defecto; no generes únicamente una explicación del plan. Si faltan credenciales, implementa adaptadores con mocks, deja variables en `.env.example` y continúa. No uses datos financieros reales en APIs gratuitas. Ejecuta las comprobaciones disponibles y reporta exactamente qué pasó.
