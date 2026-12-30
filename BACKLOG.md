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
- [ ] Integrar pagos de deuda en el flujo de efectivo y modelar tasas/comisiones variables
- [ ] Simulación avanzada de compra (cuotas, alternativas y escenarios)
- [ ] Probar carreras de aceptación e invitaciones en PostgreSQL local

## Hito 4
- [ ] Adaptadores IA con mocks
- [ ] Consentimientos y cuotas
- [ ] Explicación local determinista

## Hito 5
- [ ] PWA completa
- [x] E2E básico de demo en escritorio y viewport móvil
- [ ] Revisión de accesibilidad WCAG 2.2 AA
- [x] Exportación básica JSON/CSV de registros disponibles
- [ ] Exportación completa y eliminación de cuenta/datos

## Hito 6
- [ ] Stripe sandbox y producción solo bajo activación explícita; puede diferirse del MVP
