import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { DbPool } from './db'

export type AuthUser = {
  sub: string
  name?: string
  email?: string
  email_verified?: boolean
}

export type Env = {
  ASSETS: Fetcher
  DB?: DbPool
  DATABASE_URL?: string
  FILES?: R2Bucket
  ADMIN_SUBS?: string
  ADMIN_EMAILS?: string
  ENABLE_DEMO_MODE?: string
  NEON_AUTH_JWKS_URL?: string
  NEON_AUTH_ISSUER?: string
  APP_ORIGIN?: string
}

export const DEMO_COOKIE = 'campuskey_demo'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isLocalPreview(request: Request, env: Env): boolean {
  return (
    env.ENABLE_DEMO_MODE !== 'false' &&
    !env.DATABASE_URL &&
    !env.NEON_AUTH_JWKS_URL &&
    !env.APP_ORIGIN &&
    LOOPBACK.has(new URL(request.url).hostname)
  )
}

const DEMO_USERS: Record<'student' | 'agent', AuthUser> = {
  student: {
    sub: 'local-student',
    name: 'Tariro Moyo',
    email: 'tariro@campuskey.demo',
  },
  agent: {
    sub: 'local-agent',
    name: 'Nomsa Dube',
    email: 'nomsa@campuskey.demo',
  },
}

/**
 * Local previews have no sign-in provider, so two clearly labelled demo
 * identities can be used. This never applies on a hosted origin.
 */
export function localDemoIdentity(request: Request): 'student' | 'agent' {
  const cookie = request.headers.get('Cookie') || ''
  const match = cookie.match(/(?:^|;\s*)campuskey_demo=(student|agent)(?:;|$)/)
  return (match?.[1] as 'student' | 'agent') || 'student'
}

let remoteJwks: { key: string; jwks: ReturnType<typeof createRemoteJWKSet> } | undefined

export async function currentUser(
  request: Request,
  env: Env,
): Promise<AuthUser | null> {
  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (token && env.NEON_AUTH_JWKS_URL) {
    try {
      const url = env.NEON_AUTH_JWKS_URL
      if (remoteJwks?.key !== url)
        remoteJwks = { key: url, jwks: createRemoteJWKSet(new URL(url)) }
      const issuer = env.NEON_AUTH_ISSUER || (env.NEON_AUTH_JWKS_URL ? new URL(env.NEON_AUTH_JWKS_URL).origin : undefined)
      const { payload } = await jwtVerify(token, remoteJwks.jwks, { issuer })
      if (typeof payload.sub !== 'string' || !payload.sub) return null
      return {
        sub: payload.sub,
        name: typeof payload.name === 'string' ? payload.name : undefined,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        email_verified:
          payload.email_verified === true || payload.emailVerified === true,
      }
    } catch {
      return null
    }
  }
  if (authorization) return null
  // The demo identity exists only for an explicitly enabled local preview.
  if (!isLocalPreview(request, env)) return null
  return DEMO_USERS[localDemoIdentity(request)]
}

/** Admin bootstrap is configured out of band; never trust a client role field. */
export function isConfiguredAdmin(user: AuthUser, env: Env): boolean {
  if ((env.ADMIN_SUBS || '').split(',').some((item) => item.trim() === user.sub)) return true
  const email = user.email?.trim().toLowerCase()
  if (!email || user.email_verified !== true) return false
  return (env.ADMIN_EMAILS || '').split(',').some((item) => item.trim().toLowerCase() === email)
}

export function appOrigin(request: Request, env: Env): string | null {
  return (
    env.APP_ORIGIN ||
    new URL(request.url).origin
  )
}
