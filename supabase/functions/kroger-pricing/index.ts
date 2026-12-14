import { pricingEndpoint } from './handler.ts'

Deno.serve(pricingEndpoint({
  KROGER_CLIENT_ID: Deno.env.get('KROGER_CLIENT_ID'),
  KROGER_CLIENT_SECRET: Deno.env.get('KROGER_CLIENT_SECRET'),
  KROGER_PROXY_TOKEN_SHA256: Deno.env.get('KROGER_PROXY_TOKEN_SHA256'),
}))
