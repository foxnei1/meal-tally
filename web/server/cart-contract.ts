import * as v from 'valibot'

// Keep customer authorization separate from the read-only pricing credential.
export const callbackPath = '/api/kroger/cart/callback'
export const cartCallback = 'http://127.0.0.1:5173' + callbackPath
export function hostedCallback(origin?: string, android = false) {
  if (!origin || !URL.canParse(origin)) return
  const url = new URL(origin)
  if (url.protocol === 'https:' && url.origin === origin) return origin + (android ? '/api/kroger/cart/android' : callbackPath)
}
export const cartScope = 'cart.basic:write'
export const authorizeUrl = 'https://api.kroger.com/v1/connect/oauth2/authorize'
export const proof = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{43}$/))
export const itemsSchema = v.pipe(
  v.array(
    v.strictObject({
      upc: v.pipe(v.string(), v.regex(/^\d{13}$/)),
      quantity: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(999)),
      modality: v.picklist(['PICKUP', 'DELIVERY']),
    }),
  ),
  v.minLength(1),
  v.maxLength(100),
  v.check(
    (items) =>
      new Set(items.map((i) => i.upc)).size === items.length &&
      items.every((i) => i.modality === items[0].modality),
  ),
)
export type CartItem = v.InferOutput<typeof itemsSchema>[number]
export const submitSchema = v.strictObject({ intent: proof, items: itemsSchema })
export type Status =
  | 'signed-out'
  | 'pending'
  | 'connected'
  | 'denied'
  | 'failed'
  | 'unconfigured'
  | 'sending'
  | 'added'
  | 'uncertain'
export type CartSession = { status: Status; intent?: string }
const schema = v.variant('action', [
  v.strictObject({
    action: v.literal('start'),
    challenge: proof,
    state: proof,
    hosted: v.optional(v.union([v.literal(true), v.literal('android')])),
  }),
  v.strictObject({
    action: v.literal('exchange'),
    hosted: v.optional(v.union([v.literal(true), v.literal('android')])),
    code: v.pipe(v.string(), v.minLength(1), v.maxLength(2048)),
    verifier: proof,
  }),
  v.strictObject({
    action: v.literal('add'),
    ticket: v.pipe(v.string(), v.minLength(40), v.maxLength(16000)),
    items: itemsSchema,
  }),
])
const credentials = v.object({
  access_token: v.pipe(v.string(), v.minLength(1)),
  refresh_token: v.optional(v.string()),
  expires_in: v.pipe(v.number(), v.minValue(1)),
  scope: v.optional(v.string()),
})
export const parseCredentials = (data: unknown) => v.parse(credentials, data)
export const parseCommand = (data: unknown) => v.safeParse(schema, data)
