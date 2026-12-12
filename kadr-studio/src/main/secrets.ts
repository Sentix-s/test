/** API keys encrypted with the OS keychain (DPAPI on Windows) via safeStorage. */
import { safeStorage } from 'electron'
import { all, exec } from './db'

export function setSecret(key: string, value: string | null) {
  if (!value) {
    exec('DELETE FROM secrets WHERE key = ?', [key])
    return
  }
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(`plain:${value}`)
  exec('INSERT OR REPLACE INTO secrets(key, value) VALUES (?, ?)', [key, new Uint8Array(data)])
}

export function getSecret(key: string): string | null {
  const row = all<{ value: Uint8Array }>('SELECT value FROM secrets WHERE key = ?', [key])[0]
  if (!row) return null
  const buf = Buffer.from(row.value)
  if (buf.subarray(0, 6).toString() === 'plain:') return buf.subarray(6).toString()
  try {
    return safeStorage.decryptString(buf)
  } catch {
    return null
  }
}

export function hasSecret(key: string): boolean {
  return all('SELECT 1 FROM secrets WHERE key = ?', [key]).length > 0
}
