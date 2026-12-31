import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../src/features/auth/auth-context'
import { AuthPage } from '../../src/features/auth/AuthPage'

function renderAuth() {
  const resetPassword = vi.fn().mockResolvedValue({ error: null })
  const value: AuthContextValue = {
    user: null,
    session: null,
    loading: false,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn().mockResolvedValue({ error: null }),
    resetPassword,
    signOut: vi.fn().mockResolvedValue(undefined),
  }
  render(
    <MemoryRouter>
      <AuthContext.Provider value={value}><AuthPage /></AuthContext.Provider>
    </MemoryRouter>,
  )
  return { resetPassword }
}

describe('auth form', () => {
  it('sends password recovery without requiring a password', async () => {
    const { resetPassword } = renderAuth()
    fireEvent.click(screen.getByRole('button', { name: 'Olvidé mi contraseña' }))
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'persona@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('persona@example.com'))
  })

})
