import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../src/features/auth/auth-context'
import { AuthPage } from '../../src/features/auth/AuthPage'

afterEach(cleanup)

function renderAuth(initialEntry = '/auth') {
  const resetPassword = vi.fn().mockResolvedValue({ error: null })
  const signInWithGoogle = vi.fn().mockResolvedValue({ error: null })
  const value: AuthContextValue = {
    user: null,
    session: null,
    loading: false,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGoogle,
    signUp: vi.fn().mockResolvedValue({ error: null }),
    resetPassword,
    signOut: vi.fn().mockResolvedValue(undefined),
  }
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthContext.Provider value={value}><AuthPage /></AuthContext.Provider>
    </MemoryRouter>,
  )
  return { resetPassword, signInWithGoogle }
}

describe('auth form', () => {
  it('sends password recovery without requiring a password', async () => {
    const { resetPassword } = renderAuth()
    fireEvent.click(screen.getByRole('button', { name: 'Olvidé mi contraseña' }))
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'persona@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }))
    await waitFor(() => expect(resetPassword).toHaveBeenCalledWith('persona@example.com'))
  })

  it('offers Google authentication for sign-in and signup and preserves invite redirects', async () => {
    const { signInWithGoogle } = renderAuth(`/auth?next=${encodeURIComponent(`/invite/${'a'.repeat(64)}`)}`)
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))

    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledWith(
      `${window.location.origin}/invite/${'a'.repeat(64)}`,
    ))
  })

  it('displays errors returned by the Google provider', async () => {
    const { signInWithGoogle } = renderAuth()
    signInWithGoogle.mockResolvedValue({ error: new Error('Google OAuth no está configurado') })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Google OAuth no está configurado')
  })
})
