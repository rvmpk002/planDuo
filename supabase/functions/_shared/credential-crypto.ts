function base64ToBytes(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

function bytesToBase64(value: Uint8Array) {
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export async function importCredentialEncryptionKey(encodedKey: string): Promise<CryptoKey> {
  const rawKey = base64ToBytes(encodedKey)
  if (rawKey.byteLength !== 32) throw new Error('AI credential encryption key must decode to 32 bytes')
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export async function encryptAiCredential(encryptionKey: CryptoKey, userId: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM',
    iv,
    additionalData: new TextEncoder().encode(userId),
  }, encryptionKey, new TextEncoder().encode(value))
  const packed = new Uint8Array(iv.byteLength + ciphertext.byteLength)
  packed.set(iv)
  packed.set(new Uint8Array(ciphertext), iv.byteLength)
  return bytesToBase64(packed)
}

export async function decryptAiCredential(encryptionKey: CryptoKey, userId: string, encryptedValue: string) {
  const packed = base64ToBytes(encryptedValue)
  if (packed.byteLength <= 12) throw new Error('Stored AI credential is invalid')
  const iv = packed.slice(0, 12)
  const ciphertext = packed.slice(12)
  const plaintext = await crypto.subtle.decrypt({
    name: 'AES-GCM',
    iv,
    additionalData: new TextEncoder().encode(userId),
  }, encryptionKey, ciphertext)
  return new TextDecoder().decode(plaintext)
}
