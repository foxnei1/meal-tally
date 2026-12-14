# Kroger pricing and cart for Meal Tally

The [hosted pilot guide](../docs/web-pilot/hosting.md) covers the separate Cloudflare Worker, Supabase Auth sign-in links, private roster and hosted callback. The local setup below continues to work without a Meal Tally account. Hosted cart access requires the updated function and an explicitly configured `KROGER_HOSTED_ORIGIN`. The function accepts a choice of channels and rejects arbitrary callback URLs.

The local pilot calls `kroger-pricing` on the Supabase project `meal-tally` (`fvhjcouahfetnfpxbxxv`). The [local server](../web/server/kroger.ts) accepts same-origin loopback reads and sends validated requests to one fixed HTTPS endpoint. The [function](functions/kroger-pricing/handler.ts) checks its own pricing token before calling the [Kroger client](../web/server/kroger-api.ts). No database, user accounts or household sync are involved.

The browser sends a ZIP code to find stores, or a store, shopping method and search term or product ID to get offers. It receives filtered store and product data. Kroger OAuth tokens stay in the function. Manual prices work offline on the local server.

## Server access

The function accepts a random bearer token from the local server. The server holds `KROGER_PROXY_TOKEN` in the ignored `web/.env.local`. Only the SHA-256 digest of that token is stored in Supabase as `KROGER_PROXY_TOKEN_SHA256`. The token can request grocery pricing. It gives no database or project management access.

The function's `verify_jwt = false` setting lets it verify this dedicated token itself. Keep the [authorization check](functions/kroger-pricing/handler.ts) in place. Missing or incorrect credentials return HTTP 401 before the function reads a request body. See [Supabase function authentication](https://supabase.com/docs/guides/functions/auth). The Cloudflare Worker checks the active shopper session before calling this function. Never send the pricing token to the browser or use a `VITE_` prefix.

## Provision or recover a local server

**The current pilot is already configured.** Replacing the digest revokes the previous server's access.

1. Keep the [Kroger application](https://developer.kroger.com/manage/apps/register) credentials in [Meal Tally’s Edge Function Secrets](https://supabase.com/dashboard/project/fvhjcouahfetnfpxbxxv/functions/secrets) as `KROGER_CLIENT_ID` and `KROGER_CLIENT_SECRET`. The app needs the public [Locations](https://developer.kroger.com/api-products/api/location-api-public) and [Products](https://developer.kroger.com/api-products/api/product-api-public) APIs and uses [server authentication](https://developer.kroger.com/documentation/public/security/service-to-service).
2. On a fresh checkout, run the following from the repository root with Node 24. The command creates a 256-bit token, refuses to overwrite an existing file and prints only its digest.

   ```sh
   node -e "const c=require('node:crypto'),t=c.randomBytes(32).toString('hex');require('node:fs').writeFileSync('web/.env.local','KROGER_PROXY_TOKEN='+t+'\n',{flag:'wx',mode:0o600});console.log(c.createHash('sha256').update(t).digest('hex'))"
   ```

3. Set `KROGER_PROXY_TOKEN_SHA256` to the printed digest in that same project’s [secrets](https://supabase.com/docs/guides/functions/secrets). Restart the local server. Open **Groceries → Store & budget → Kroger** and check a ZIP code and product. After saving a match, reload the app and reopen that week’s groceries. The price should appear automatically.
4. For a separate local-only setup, omit the proxy token and put your own Kroger client ID and secret in the two fields shown in [the template](../web/.env.example). The proxy token takes precedence whenever set.

## Kroger cart setup

Use the same Kroger developer application as pricing. The [public Cart API](https://developer.kroger.com/api-products/api/cart-api-public) requires [customer sign-in](https://developer.kroger.com/documentation/public/security/customer). In [Kroger Developers](https://developer.kroger.com/manage/apps), enable the public Cart API if offered separately and add this **Web Redirect URL** exactly, without a trailing slash.

```text
http://127.0.0.1:5173/api/kroger/cart/callback
```

Run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` inside `web` and use [the local app](http://127.0.0.1:5173/). A Kroger redirect mismatch means the URL needs to be registered for the app whose client ID is stored in Supabase. See [Kroger’s troubleshooting guide](https://developer.kroger.com/documentation/support/api-troubleshooting/troubleshooting).

The [cart function](functions/kroger-cart/handler.ts) uses a dedicated bearer token and the existing Kroger app credentials. The pricing key cannot start a shopper session. Customer authorization uses `cart.basic:write`, a single-use state and S256 PKCE. The [local server](../web/server/cart.ts) keeps an encrypted ticket in memory, bound to an HttpOnly session cookie. Sign-in attempts expire in ten minutes. Shopper sessions last at most four hours. Disconnect clears the local session. No customer token, cart history or order data goes into the plan.

For a fresh server only, after provisioning pricing, run the following from the repository root. This appends a separate key to the ignored local environment file and prints its digest. Changing the digest in Supabase revokes other servers using the previous key.

```sh
node -e "const fs=require('node:fs'),f='web/.env.local',c=require('node:crypto'),t=c.randomBytes(32).toString('hex');if(/^KROGER_CART_TOKEN=/m.test(fs.readFileSync(f,'utf8')))throw Error('Cart token already exists');fs.appendFileSync(f,'\nKROGER_CART_TOKEN='+t+'\n');console.log(c.createHash('sha256').update(t).digest('hex'))"
```

Store the digest as `KROGER_CART_TOKEN_SHA256` in Meal Tally’s Edge Function Secrets. Restart the local server. To check the connection without adding any items, follow the [review walkthrough](../web/README.md#review-a-kroger-cart) and stop before **Add to Kroger cart**. Disconnect when using a shared browser. The function sends a single request after explicit confirmation. An uncertain result requires review on Kroger before any further additions. See [Kroger acceptable use](https://developer.kroger.com/documentation/public/getting-started/acceptable-use).

Check and deploy the cart function separately from the repository root.

```powershell
Set-Location supabase/functions/kroger-cart
deno check --frozen index.ts
deno lint
Set-Location ../../..
supabase functions deploy kroger-cart --project-ref fvhjcouahfetnfpxbxxv --use-api
```

## Verify and deploy changes

Run from the repository root. The web checks exercise the function and the local server with simulated responses. Deno checks the deployed entry point. The final command updates only the pricing function on the pilot project.

```powershell
Set-Location web
npm run check
Set-Location ../supabase/functions/kroger-pricing
deno check --frozen index.ts
deno lint
Set-Location ../../..
supabase functions deploy kroger-pricing --project-ref fvhjcouahfetnfpxbxxv --use-api
```

The web and Edge runtimes share the same client. Keep Valibot versions in the npm and Deno lockfiles aligned. Do not commit local token files, vendor responses or customer data.
