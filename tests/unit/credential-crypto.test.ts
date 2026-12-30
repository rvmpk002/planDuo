import { describe, expect, it } from 'vitest'
import {
  decryptAiCredential,
  encryptAiCredential,
  importCredentialEncryptionKey,
} from '../../supabase/functions/_shared/credential-crypto'

function randomKeyBase64() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

describe('personal AI credential encryption', () => {
  it('encrypts credentials with a user-bound authenticated ciphertext', async () => {
    const encryptionKey = await importCredentialEncryptionKey(randomKeyBase64())
    const encrypted = await encryptAiCredential(encryptionKey, 'user-one', 'private-gemini-api-key')

    expect(encrypted).not.toContain('private-gemini-api-key')
    await expect(decryptAiCredential(encryptionKey, 'user-one', encrypted))
      .resolves.toBe('private-gemini-api-key')
    await expect(decryptAiCredential(encryptionKey, 'user-two', encrypted)).rejects.toThrow()
  })

  it('rejects invalid master key lengths and tampered ciphertext', async () => {
    const sixteenByteKey = btoa(String.fromCharCode(...new Uint8Array(16)))
    await expect(importCredentialEncryptionKey(sixteenByteKey)).rejects.toThrow('32 bytes')

    const encryptionKey = await importCredentialEncryptionKey(randomKeyBase64())
    const encrypted = await encryptAiCredential(encryptionKey, 'user-one', 'private-gemini-api-key')
    const tampered = `${encrypted.slice(0, -4)}AAAA`
    await expect(decryptAiCredential(encryptionKey, 'user-one', tampered)).rejects.toThrow()
  })
})
