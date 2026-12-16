import { Buffer } from 'node:buffer'
import { createHash, timingSafeEqual } from 'node:crypto'
import { delivery, removeAccount } from './handler.ts'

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
    const input = await req.json()
    const project = env('SUPABASE_URL')
    const key = env('SUPABASE_SERVICE_ROLE_KEY')
    return Response.json(input?.action === 'delete'
      ? await removeAccount(input, project, key)
      : await delivery(input, project, key))
  } catch {
    return new Response(null, { status: 503 })
  }
})
