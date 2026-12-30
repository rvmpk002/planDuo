# Decisiones técnicas — PlanDuo

- **Base:** React 19 + TypeScript + Vite. Se prioriza una PWA ligera y mobile-first.
- **Estilos:** Tailwind CSS v4, con paleta accesible verde petróleo y menta.
- **Backend:** Supabase Auth/PostgreSQL/RLS. El navegador usa únicamente variables públicas; secretos quedan fuera del bundle.
- **Dinero:** importes persistidos como `bigint` en centavos. Los importes se validan antes de convertirlos.
- **Privacidad:** las tablas visibles exponen únicamente registros compartidos o propiedad del usuario autenticado.
- **Invitaciones:** el enlace usa un token aleatorio de un solo uso, la base conserva solo su SHA-256, expira en siete días y requiere consentimiento explícito de ambas personas.
- **Borrado de cuenta:** se exige autenticación reciente y confirmación explícita. Los registros privados se borran; si queda una pareja activa, los compartidos se transfieren y la persona restante pasa a ser propietaria. Los saldos de cuentas privadas no se transfieren. Sin otra persona activa, se elimina todo el hogar.
- **RLS:** los campos de hogar, cuenta, propietario y creador son inmutables tras insertar; cambios de visibilidad no permiten apropiarse de un registro compartido.
- **IA:** el chat requiere una clave personal de Gemini por usuario, cifrada con AES-GCM en Supabase usando una clave maestra de Edge Function; nunca se devuelve ni se comparte entre personas. Requiere consentimiento por versión. Solo la pregunta transcrita/escrita llega al proveedor; no se adjuntan registros del hogar ni se guarda historial. Dictado por el servicio de voz del navegador/dispositivo y lectura con voz sintetizada. Cuotas internas: 3 solicitudes diarias y 5 mensuales por usuario; también aplican límites de Gemini. La clave maestra debe respaldarse y no rotarse sin recifrar credenciales.
- **Monetización:** deshabilitada. Stripe no se integra sin credenciales y activación explícita.
- **Demo y persistencia:** no hay modo demo ni almacenamiento financiero en navegador; Supabase es el único origen de los datos del usuario.
- **Motor:** las proyecciones usan centavos enteros, registran pagos del mismo día como salidas antes de ingresos cuando el orden no está definido y no recomienda si faltan saldo inicial o gastos esenciales para estimar la reserva.
- **Recurrencias:** son reglas de proyección virtual, no generan cargos ni pagos. La frecuencia quincenal significa cada 14 días; mensual/anual conserva el día ancla y lo ajusta al último día del mes cuando no existe (incluido 29 de febrero).
- **Metas y deudas:** los saldos se guardan en centavos y la tasa anual en puntos base. El estimador mensual de deuda usa pago fijo, APR/12, interés redondeado hacia arriba al centavo y máximo 600 pagos; sin tasa registrada muestra el supuesto de 0%. No descuenta pagos de la proyección de efectivo ni modela comisiones o tasas variables.
- **Estado actual:** Hito 1, núcleo del Hito 2, partes del Hito 3, y primeras entregas de Hitos 4 y 5 implementados. Adaptadores IA, escenarios de compra, pagos de deuda, exportación y borrado están cubiertos por pruebas unitarias; la base de borrado y sus Edge Functions nuevas aún requieren validación en Supabase remoto. Las carreras simultáneas de invitaciones también quedan pendientes de una prueba PostgreSQL concurrente.
