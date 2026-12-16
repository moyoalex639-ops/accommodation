import { createAuthClient } from '@neon/auth'

const authUrl = import.meta.env.VITE_NEON_AUTH_URL || ''

export const neonAuthClient = authUrl ? createAuthClient(authUrl) : null

let cachedToken: { value: string; expiresAt: number } | null = null
let pendingToken: Promise<string | null> | null = null

export async function getNeonAccessToken(): Promise<string | null> {
  if (!neonAuthClient) return null
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000)
    return cachedToken.value
  if (pendingToken) return pendingToken
  pendingToken = (async () => {
    const result = await neonAuthClient.token()
    const value = result.data?.token
    if (!value) {
      cachedToken = null
      return null
    }
    let expiresAt = Date.now() + 5 * 60_000
    try {
      const payload = JSON.parse(atob(value.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')))
      if (typeof payload.exp === 'number') expiresAt = payload.exp * 1000
    } catch {
      // Keep a short cache when the token's expiration is not readable.
    }
    cachedToken = { value, expiresAt }
    return value
  })().finally(() => {
    pendingToken = null
  })
  return pendingToken
}

export function clearNeonAccessToken(): void {
  cachedToken = null
}
