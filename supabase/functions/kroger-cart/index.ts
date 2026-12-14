import { cartEndpoint } from './handler.ts'

Deno.serve(cartEndpoint({
  KROGER_CLIENT_ID: Deno.env.get('KROGER_CLIENT_ID'),
  KROGER_CLIENT_SECRET: Deno.env.get('KROGER_CLIENT_SECRET'),
  KROGER_CART_TOKEN_SHA256: Deno.env.get('KROGER_CART_TOKEN_SHA256'),
  KROGER_HOSTED_ORIGIN: Deno.env.get('KROGER_HOSTED_ORIGIN'),
}))
