import { Buffer } from 'node:buffer'
import { createHash, timingSafeEqual } from 'node:crypto'
import { delivery } from './handler.ts'

const env = (key: string) => Deno.env.get(key) ?? ''
Deno.serve(async (req) => {
  const hash = env('HOUSEHOLD_ACCESS_SHA256')
  const match = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)
  if (
    req.method !== 'POST' || !match || !/^[a-f0-9]{64}$/.test(hash) ||
    !timingSafeEqual(createHash('sha256').update(match[1]).digest(), Buffer.from(hash, 'hex'))
  ) {
    return new Response(null, { status: 403 })
  }
  try {
    return Response.json(
      await delivery(await req.json(), env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')),
    )
  } catch {
    return new Response(null, { status: 503 })
  }
})
