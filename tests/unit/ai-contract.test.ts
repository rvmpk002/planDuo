import { describe, expect, it } from 'vitest'
import { AI_TOPICS, isAiTopic, localAiExplanation, topicPrompt } from '../../supabase/functions/_shared/ai-contract'

describe('educational AI contract', () => {
  it('accepts only predefined topics and creates a fixed generic prompt', () => {
    expect(isAiTopic('budget_basics')).toBe(true)
    expect(isAiTopic('show_my_transactions')).toBe(false)
    expect(isAiTopic({ topic: 'budget_basics' })).toBe(false)
    expect(topicPrompt('budget_basics')).toContain(AI_TOPICS.budget_basics.prompt)
    expect(topicPrompt('budget_basics')).not.toContain('transacciones del hogar')
  })

  it('returns a local explanation without exposing mutable topic definitions', () => {
    const first = localAiExplanation('purchase_checklist')
    first.reasons.push('texto agregado por quien consume la respuesta')
    const second = localAiExplanation('purchase_checklist')

    expect(second.reasons).toEqual(AI_TOPICS.purchase_checklist.local.reasons)
  })
})
