import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { AuthContext, type AuthContextValue } from '../../src/features/auth/auth-context'
import App from '../../src/App'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))

vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: mocks.from },
}))
vi.mock('../../src/features/auth/AuthPage', () => ({
  AuthPage: () => <p>AUTH PAGE</p>,
}))
vi.mock('../../src/features/auth/OnboardingPage', () => ({
  OnboardingPage: () => (
    <>
      <p>ONBOARDING FORM</p>
      <input aria-label="Sample text field" defaultValue="previous text" />
    </>
  ),
}))
vi.mock('../../src/features/workspace/Workspace', () => ({
  AppWorkspace: () => <p>WORKSPACE PAGE</p>,
}))
vi.mock('../../src/features/household/HouseholdPages', () => ({
  InviteAcceptancePage: () => <p>INVITATION PAGE</p>,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderApp(path: string, onboardingCompleted: boolean) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    single: vi.fn().mockResolvedValue({
      data: { onboarding_completed: onboardingCompleted },
      error: null,
    }),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  mocks.from.mockReturnValue(query)

  const authValue: AuthContextValue = {
    user: { id: 'user-1' } as User,
    session: null,
    loading: false,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGoogle: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn().mockResolvedValue({ error: null }),
    resetPassword: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
  }
  render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('account onboarding routes', () => {
  it('sends an already-configured account to the workspace after sign-in', async () => {
    renderApp('/auth', true)

    expect(await screen.findByText('WORKSPACE PAGE')).toBeInTheDocument()
    expect(screen.queryByText('ONBOARDING FORM')).not.toBeInTheDocument()
  })

  it('redirects a configured account away from onboarding', async () => {
    renderApp('/onboarding', true)

    expect(await screen.findByText('WORKSPACE PAGE')).toBeInTheDocument()
    expect(screen.queryByText('ONBOARDING FORM')).not.toBeInTheDocument()
  })

  it('shows onboarding only when Supabase says it is incomplete', async () => {
    renderApp('/auth', false)

    expect(await screen.findByText('ONBOARDING FORM')).toBeInTheDocument()
  })

  it('selects existing text when a field receives focus so new typing replaces it', async () => {
    renderApp('/onboarding', false)
    const field = await screen.findByRole('textbox', { name: 'Sample text field' }) as HTMLInputElement
    fireEvent.focus(field)

    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe('previous text'.length)
  })
})
