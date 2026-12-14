// The only dynamic values are the outcome and a fresh server-generated nonce.
export function cartResult(ok: boolean, nonce: string) {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy':
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'nonce-" +
      nonce +
      "'; script-src 'nonce-" +
      nonce +
      "'",
  }
  const body = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Meal Tally · Kroger</title><style nonce="${nonce}">
        body{background:#f3f9fc;color:#062c47;font:16px/1.6 system-ui;margin:6vh auto;padding:24px;max-width:440px}
        main{background:white;border:1px solid #d4e8f0;border-radius:22px;padding:32px}
        strong{color:#00648a}h1{font-size:1.55rem;margin:8px 0}
        button{background:#00577c;border:0;color:white;border-radius:12px;font:inherit;padding:10px 18px;cursor:pointer}
        </style><main><strong>Meal Tally</strong><h1>${ok ? 'Kroger connected' : 'Sign-in didn’t finish'}</h1>
        <p>${ok ? 'Return to Meal Tally to confirm the items. Nothing has been added yet.' : 'Go back to Meal Tally and choose Connect Kroger to try again.'}</p>
        <button>Close this tab</button></main>
        <script nonce="${nonce}">document.querySelector('button').onclick=()=>window.close()</script></html>`
  return { headers, body }
}
