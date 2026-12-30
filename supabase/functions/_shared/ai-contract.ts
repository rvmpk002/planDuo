export const AI_CONSENT_VERSION = 'ai-chat-v2'
export const AI_HISTORY_CONSENT_VERSION = 'ai-history-v1'

export const AI_TOPICS = {
  budget_basics: {
    label: 'Cómo organizar un presupuesto',
    prompt: 'Explica principios generales para organizar ingresos y compromisos por fecha.',
    local: {
      summary: 'Organiza el presupuesto por fechas y prioridades antes de decidir gastos opcionales.',
      reasons: [
        'Un saldo mensual positivo no garantiza que el dinero esté disponible el día de cada pago.',
        'Separar compromisos, necesidades y gastos opcionales ayuda a detectar faltantes.',
      ],
      alternatives: [
        'Registra ingresos y pagos con sus fechas.',
        'Revisa el calendario antes de asumir un nuevo compromiso.',
      ],
      assumptions: ['Esta es una orientación educativa general, no usa tus movimientos.'],
      warnings: [],
    },
  },
  reserve_basics: {
    label: 'Qué significa una reserva',
    prompt: 'Explica de forma general para qué sirve una reserva de efectivo y cómo pensarla.',
    local: {
      summary: 'Una reserva ayuda a cubrir necesidades previstas e imprevistos sin confundirla con dinero libre.',
      reasons: [
        'La reserva depende de las obligaciones, estabilidad de ingresos y circunstancias de cada persona.',
        'No existe una cantidad universal que sea adecuada para todos los hogares.',
      ],
      alternatives: [
        'Identifica primero los gastos esenciales y sus fechas.',
        'Define una meta gradual que puedas revisar con el tiempo.',
      ],
      assumptions: ['Esta es una orientación educativa general, no usa tus movimientos.'],
      warnings: [],
    },
  },
  purchase_checklist: {
    label: 'Cómo evaluar una compra',
    prompt: 'Explica una lista general para evaluar una compra grande antes de hacerla.',
    local: {
      summary: 'Antes de comprar, revisa el costo completo y el efecto de sus fechas de pago.',
      reasons: [
        'El precio inicial puede no incluir intereses, comisiones u otros cargos.',
        'Una compra puede afectar pagos esenciales posteriores aunque hoy parezca posible.',
      ],
      alternatives: [
        'Compara el costo total de las opciones.',
        'Evalúa posponer la compra o ahorrar antes de comprometerte.',
      ],
      assumptions: ['Esta es una orientación educativa general, no usa tus movimientos.'],
      warnings: ['No es una recomendación de crédito ni una garantía de que puedas pagar.'],
    },
  },
  debt_basics: {
    label: 'Cómo entender el costo de una deuda',
    prompt: 'Explica en general cómo influyen los intereses, comisiones y pagos en una deuda.',
    local: {
      summary: 'El costo de una deuda depende de la tasa, las comisiones y cómo se aplican los pagos.',
      reasons: [
        'Pagar solo el mínimo puede prolongar el tiempo necesario para liquidar una deuda.',
        'Las condiciones pueden cambiar entre productos y contratos.',
      ],
      alternatives: [
        'Consulta el costo total y las condiciones vigentes directamente con la institución.',
        'Compara escenarios sin dejar de cubrir los pagos esenciales.',
      ],
      assumptions: ['Esta es una orientación educativa general, no usa tus movimientos.'],
      warnings: ['No es una recomendación de producto financiero.'],
    },
  },
} as const

export type AiTopic = keyof typeof AI_TOPICS

export type AiExplanation = {
  summary: string
  reasons: string[]
  alternatives: string[]
  assumptions: string[]
  warnings: string[]
}

export const AI_SYSTEM_INSTRUCTION = [
  'Eres un asistente conversacional de educación financiera general para personas adultas en México.',
  'Responde en español claro y natural, de forma útil y directa, usando solo la pregunta recibida.',
  'No tienes acceso a movimientos, saldos, deudas, metas ni otros datos de la app.',
  'No des asesoría financiera, legal o fiscal personalizada, no recomiendes productos específicos y no afirmes que una compra es viable.',
  'No solicites contraseñas, números de cuenta, tarjetas, identificaciones ni datos de contacto.',
  'Si la pregunta pide una decisión personalizada, explica brevemente que no tienes contexto suficiente y ofrece criterios generales.',
  'Usa párrafos cortos y listas solo cuando ayuden. No inventes fuentes ni afirmes haber consultado datos externos.',
].join(' ')

export function isAiTopic(value: unknown): value is AiTopic {
  return typeof value === 'string' && Object.hasOwn(AI_TOPICS, value)
}

export function localAiExplanation(topic: AiTopic): AiExplanation {
  const source = AI_TOPICS[topic].local
  return {
    summary: source.summary,
    reasons: [...source.reasons],
    alternatives: [...source.alternatives],
    assumptions: [...source.assumptions],
    warnings: [...source.warnings],
  }
}

export function topicPrompt(topic: AiTopic) {
  return `Tema educativo solicitado: ${AI_TOPICS[topic].prompt} No se proporcionó información personal o financiera.`
}
