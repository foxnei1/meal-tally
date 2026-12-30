import { randomBytes } from 'node:crypto'

export const project = 'https://fvhjcouahfetnfpxbxxv.supabase.co'
export const random = () => randomBytes(32).toString('base64url')
export const cookieName = '__Host-meal-session'

export const headers = {
  'Cache-Control': 'private, no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers })
export const problem = (error: string, status = 400) => json({ error }, status)
export const unavailable = () => problem('Meal Tally couldn’t connect. Please try again.', 503)
export const signedOut = () => json({ status: 'signed-out' })
export const expired = () => problem('Sign in to Meal Tally again.', 401)

export function cookie(response: Response, id = '') {
  response.headers.set(
    'Set-Cookie',
    cookieName + '=' + id + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (id ? 7 * 86400 : 0),
  )
  return response
}

export async function readInput(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) return
  const reader = request.body?.getReader()
  if (!reader) return
  const bytes = new Uint8Array(limit)
  let n = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (n + value.length > limit) {
        await reader.cancel()
        return
      }
      bytes.set(value, n)
      n += value.length
    }
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, n))) as unknown
  } catch {
    return
  }
}

export type Bindings = {
  ANDROID_INSTALLER?: { apk(sha256: string): Promise<Response> }
  PLAY_REVIEW_CODE?: string
  APP_ORIGIN?: string
  SUPABASE_PUBLISHABLE_KEY?: string
  PILOT_ACCOUNTS?: string
  SELF_SIGNUP?: string
  HOUSEHOLD_ACCESS_TOKEN?: string
  KROGER_PROXY_TOKEN?: string
  KROGER_CART_TOKEN?: string
  AUTH_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> }
  SHOPPERS: {
    idFromName(name: string): unknown
    get(id: unknown): { fetch(request: Request): Promise<Response> }
  }
}
export type State = {
  storage: {
    get<T>(key: string): Promise<T | undefined>
    put<T>(key: string, value: T): Promise<void>
    delete(key: string): Promise<boolean>
    deleteAll(): Promise<void>
    setAlarm(time: number): Promise<void>
    deleteAlarm(): Promise<void>
  }
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>
}

export const registration = (env: Bindings) => env.SELF_SIGNUP === 'true' && !!env.HOUSEHOLD_ACCESS_TOKEN
