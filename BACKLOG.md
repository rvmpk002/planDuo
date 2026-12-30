# Backlog de implementación

## Hito 1 — implementado; validado en Supabase local
- [x] Proyecto React/TypeScript/Vite
- [x] Scripts de desarrollo, test y build
- [x] Variables de entorno sin secretos
- [x] Registro, inicio, cierre y recuperación de contraseña
- [x] Onboarding individual
- [x] Esquema inicial y migraciones
- [x] RLS de perfiles, hogares y tablas privadas/compartidas
- [x] Invitación aceptable con enlace solo por hash
- [x] Pruebas iniciales de dinero y contrato RLS

## Hito 2 — núcleo implementado
- [x] CRUD manual de movimientos
- [x] Recurrencias semanales, cada 14 días, mensuales y anuales; proyección virtual sin materializar cargos
- [x] Motor financiero determinista inicial
- [x] Dashboard y calendario
- [x] Planificador de compra con fecha objetivo
- [x] Probar Auth, onboarding, CRUD básico y aislamiento contra Supabase local

## Hito 3
- [x] Invitaciones de un uso con hash, expiración, revocación y consentimiento explícito
- [x] Interfaz de pareja y aceptación autenticada
- [x] CRUD de registro de metas y deudas, progreso de ahorro y visibilidad privada/compartida
- [x] Estimador informativo de liquidación de deuda con pago fijo y supuestos explícitos
- [x] Programar pagos mínimos de deuda en el flujo mediante recurrencias y simular comisión mensual/cambio futuro de tasa
- [x] Simulación de compra a plazos con anticipo, calendario, tasa y comisiones, comparación de plazos alternativos y resultado incompleto si excede el horizonte
- [x] Probar rechazo de invitación duplicada, enlace reutilizado y tercera membresía
- [ ] Probar carreras simultáneas de aceptación e invitaciones en PostgreSQL local

## Hito 4
- [x] Adaptadores Gemini/Groq con pruebas simuladas y límites de respuesta
- [x] Consentimiento por proveedor, control de cuotas diarias/mensuales y Edge Function protegida
- [x] Chat educativo de texto libre con dictado y respuestas habladas; no adjunta registros financieros de PlanDuo
- [ ] Validar migraciones y Edge Function en Supabase remoto tras configurar los secretos de cifrado/modelo

## Hito 5
- [x] PWA instalable con caché limitada al shell estático, sin almacenar datos ni respuestas financieras
- [x] E2E básico de demo en escritorio y viewport móvil
- [ ] Revisión completa de accesibilidad WCAG 2.2 AA; agregados enlace para saltar al contenido, foco visible y objetivos táctiles
- [x] Exportación JSON/CSV completa de los registros financieros disponibles según RLS
- [x] Exportación completa y borrado de cuenta/datos con transferencia de registros compartidos
- [ ] Aplicar y verificar migraciones y Edge Functions en Supabase remoto

## Hito 6
- [ ] Stripe sandbox y producción solo bajo activación explícita; puede diferirse del MVP
