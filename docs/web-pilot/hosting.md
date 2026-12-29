# Meal Tally accounts and household sync

[Open Meal Tally](https://meal-tally.turntally-family.workers.dev/) on a trusted phone or computer. The Cloudflare pilot went live on December 13, 2026. The original household remains in the browser at the [local address](http://127.0.0.1:5173/). No household data was migrated.

## What a shopper sees

[Sign in on desktop](hosted-sign-in.png) · [Sign in on a phone](hosted-sign-in-phone.png) · [Check your email](hosted-link-phone.png) · [Email limit](hosted-email-limit.png)

Scan the [phone QR code](phone-sign-in-qr.png) to open the sign-in page. It contains only the site address.

Returning users enter their email address and select **Email me a link**. New users choose **Create account**. Use the same spelling as your invitation, including dots in a Gmail username and any plus alias. Open the newest sign-in link on the same device in the same browser profile. If your mail app uses a built-in browser, open the link in the browser you started with. Keep the link private. The original tab checks again when it regains focus.

An inbox prompt does not confirm that an account exists. Sign-in never registers a new address. Check the displayed address and choose **Change email** to correct it immediately. The countdown controls when you can request another link for the same address. **Check sign-in status** checks your session without sending another email. Reloading the app with a pending request restores the instructions without retaining the email address. Choose **Enter email again** to return to the form.

Supabase Auth sends the pilot’s sign-in emails through [Brevo SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP). The [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) are 30 emails per hour across the project and one link request per minute per user, including requests from another device. When the app shows a countdown, let it finish. If the hourly limit appears without a countdown, try again an hour after the latest sign-in email. The exact reset time may vary.

A new browser with no local plan opens an existing cloud plan when available. Sign out from the top bar. This ends the current browser’s Kroger connection and signs out other tabs in that browser profile.

**Use a trusted browser.** Local plans remain on the device after sign-out. Browser storage is unencrypted. Use separate browser profiles on a shared computer. Anyone with access to browser storage can read those copies.

## Registration and account management

1. Open [Meal Tally](https://meal-tally.turntally-family.workers.dev/) in a regular browser. Select [Create account](create-account-phone.png), enter your email and tap **Send verification link**. Use the newest link in the same browser. If the address already has an account, the sign-in link returns you to that account.
2. Choose [Create my household](create-household-phone.png) to start a private, synced sample plan. Use **Set up household** to change the names, meals and targets. The original browser plan stays separate.
3. To join someone else, wait for the owner to invite the address you verified. Select **Check for invitation**, or use the email and code directions below. A pending invitation opens the sharing review. You may join, sign out to decide later, or decline and start a private plan. Creating a second household with an existing membership is blocked.
4. **Account → Leave household** signs an invited adult out and frees their login for another household. Their profile and past entries remain in the original household. The profile stays reserved for them and new invitations are restricted until they return, delete their account or resolve the assignment through support. Only the owner can invite or remove other logins.
5. **Account → Delete account** requires a sign-in within ten minutes and typing **DELETE**. A sole owner permanently deletes their cloud plan, all saved weeks and invitations. Download a backup first and remove other adult logins under **Sync settings → Household access**. Deletion also removes linked profiles, personal logs and historical portions in current and former households the person joined as an invited adult. Other diners keep their portions and progress. Recheck shopping and make a new backup after an erasure. Older backups cannot replace that cloud plan. Delete downloads and browser copies on other devices separately.

If the connection drops during deletion, reconnect in the same tab. The browser checks for confirmation and clears the account’s local plan when deletion is confirmed. If you’re signed out and the result is still unknown, choose **Keep browser copy** or **Permanently erase this browser copy**. Erasing the browser copy cannot complete a cloud deletion. Keep it if it might be your only copy. If you’re still signed in, check **Account** before retrying.

## Household access

[Invite an adult](invite-adult.png) · [Pending invitations](invite-pending.png) · [Enter a code](invite-code.png) · [Review sharing](invite-review.png) · [Manage adults](household-access.png)

1. Open your cloud plan and select **Sync settings → Household access**. You can also open **Household access** from the first page of Household settings. Use **Link** to choose which adult plan opens first for you. This leaves the menu lead unchanged.
2. Select **Invite an adult**. Enter the exact email, choose an available adult plan and review the sharing notice before sending. To add an adult plan first, save it in **Household**. Children and family portions need no login. The invitation reserves the selected profile for seven days.
3. The recipient opens **Review invitation** in the email, enters the same address and one-time code, then reviews the owner’s email and the sharing notice. If a code expires, the owner can choose **Resend code** on the pending invitation. Resending keeps the original seven-day deadline. Use **Cancel invite** to correct a wrong address or profile.
4. Select **Join household** to open the shared plan. Later visits use an individual email sign-in link. Each adult opens on their linked profile and can switch views. Plans, groceries, budgets, measurements, intake and weigh-ins are shared. Kroger connections remain separate. An adult can download a backup. Only the owner can replace the cloud plan.
5. Use **Refresh list** to see who has joined. **Remove** asks for confirmation and ends access on the next connected request. Removing a login preserves that person’s profile and history. Offline screens and downloaded copies cannot be recalled. Change a link or remove its access before deleting the linked profile.

## Sync devices

[Start with a sample](sync-start.png) · [Connect a phone](sync-connect.png) · [Switch copies](sync-settings.png) · [Review a conflict](sync-conflict.png)

1. A newly created household opens its sample plan automatically. Existing owners with an empty cloud plan can use **Sync devices → Start with sample**. A saved browser household stays separate.
2. Sign in on your second device with the same account. If you see **This browser only**, choose **Sync devices → Open cloud plan**. The app remembers the choice for that account in that browser.
3. Try a meal swap, schedule change or grocery check. The other device listens for changes while visible and checks again on return. If a newer version arrives while editing, choose **Review** to load it when ready.
4. **Sync settings → Switch to browser copy** returns to the separate plan on this device. Changes to that copy stay local. Switching leaves the cloud plan in place.

The shared cloud plan includes profiles, family servings, schedules, swaps, grocery checks, manual prices, product matches, budgets, saved drafts and progress history. All adult members can view them. Each device refreshes its own Kroger quotes and connects to Kroger separately. The app keeps the active cloud plan in memory and saves the device preference separately. It never uploads the existing browser plan automatically.

**Moving an existing plan.** For a saved hosted plan, choose **Sync devices → Review browser plan**. Review the summary and confirm the upload. For a plan saved on localhost or another device, download it from **Backups** there. Open the cloud plan, choose **Backups** or **More → Backups** on mobile and review the file. Use the file restore screen when accounts or invitations are linked. The owner selects one imported adult per link. Both replacement paths replace the whole cloud plan, including history, on all connected devices. Download the current cloud backup first if you need to keep it.

**Connection loss and conflicts.** An open cloud plan stays readable while disconnected. For offline reopening, enable the trusted-device option below. If two devices check different items, both changes survive. A conflicting update leaves the saved version intact. While connected, choose **Download my draft** to fetch the latest confirmed weekly archive and save it with your proposed edit. A recovered file can replace newer edits to other household data. Review the current plan before restoring it. If a save loses its response, verify the latest plan before trying again.

If you choose **Keep editing** and submit another edit, **Download my draft** saves the latest attempt. **Download earlier draft** saves the first attempt separately. These files do not combine your changes. Further attempts replace the latest draft. Download any version you want to keep before editing again. If the cloud version is unchanged, **Discard draft and keep editing** clears the recovery drafts. Once another version is available, download your work before choosing **Load latest plan**.

## Offline viewing

1. Open the hosted cloud plan on a trusted device. Under **Sync settings**, enable **Keep a read-only copy on this device**. Wait for **Ready offline**. Repeat for each browser you use.
2. Go offline and reopen the home page. The screen shows the saved time, the exact dates covered, individual meals, recipe directions, the grocery list and prep bags. Editing and live pricing require a connection. Expired or missing copies require sign-in online.
3. Restore service and tap **Reconnect** if needed. Keep the tab open. The app checks access and brings back any open editor with its unsaved input. If the connection dropped during a save, download the draft before choosing **Load latest plan**. Check whether the edit already arrived before trying it again.

The public app files and meal images use a versioned service worker cache. The browser saves an optional copy of three weeks separately. It includes household names, portions, calorie targets and grocery checks. It omits weigh-ins, journals, credentials, email and pricing accounts. Anyone with access to that browser profile can read the saved weeks. Sign-out, switching accounts, a confirmed denial or switching to the browser plan clears the offline copy. A disconnected device learns of remote revocation on reconnect. Turn the option off in **Sync settings** to remove the copy.

## Verification

### 4E pilot results

On December 28, 2026, the tester reported that the hosted [4E release](https://github.com/foxnei1/meal-tally/commit/18e4d1b1241559d636137fec71fd194936b6bffd) passed the two-phone check on two physical Android phones. The tester also created a separate household successfully on desktop.

Live email delivery worked after the tester authorized a new Supabase sending IP in Brevo. If a future sign-in or invitation stalls, [check the blocked SMTP event](#brevo-ip-authorization) before retrying.

These results cover the hosted web app. The native Android build, physical kitchen trials and live Kroger cart authorization have separate checks.

### Test guides and automated checks

Start with the [physical phone check](phone-check.md) or [two-page checklist](phone-check.pdf). The [full walkthrough](two-phone-testing.md) includes more conflict and recovery cases. Reserve the write and restore tests for a disposable cloud household.

The 4E reconnect fix was tested with two isolated, touch-enabled Chrome sessions, synthetic identities and a local database. A grocery save succeeded and its response was deliberately dropped. Tapping **Reconnect** opened the draft recovery controls, and loading the latest plan showed the same checks on both devices. An unsaved budget also survived a separate disconnect. The [regression tests](../../web/src/features/sync/HouseholdSync.test.tsx) cover manual and automatic reconnection.

The live site served the login screen at phone and desktop widths. Direct links reopened sign-in. Signed-out pricing, cart status and cart connection requests returned HTTP 401. A callback without valid proof returned to sign-in. Both Kroger callback targets were checked at the Edge Function, without adding items or placing an order. Customer authorization still needs a live test with a separate Kroger cart.

| Check | Local result |
| --- | --- |
| Build and Worker packaging | Wrangler loaded the asset bundle, the shopper session binding and sign-in rate limit. The build checked all recipe photos, thumbnails and configured local credentials. |
| Browser sign-in | Two sample accounts in the same browser kept separate budgets. A second tab signed out both tabs. The login cookie was inaccessible to page scripts. |
| Mobile sign-in | Simulated the hourly quota and the short resend delay. Verified that reloading the page preserved the pending link, and that opening the link in another tab of the same browser signed in the original tab. |
| API routing | The [Worker](../../web/server/hosted/worker.ts) handles `/api/*` before the app shell. Signed-out pricing was rejected. A signed-in store check returned JSON. |
| Cart handoff | A simulated Kroger sign-in used the registered HTTPS callback and proof key. Two simultaneous identical cart requests produced one accepted addition and one conflict. |

Run from [web](../../web/) with Node 24. These checks use test identities and no real customer credentials.

```sh
npm ci
npm run check
npm run check:worker
```

The last command runs Wrangler with `--dry-run`. The [Worker contract tests](../../web/server/hosted/worker.test.ts) exercise the routing and session logic with test storage and simulated outbound requests. `npm run dev` and `npm run preview` still use the [local server](../../web/vite.config.ts). A standalone copy of `dist` lacks the session endpoint. The built app reports a setup problem if that endpoint is missing.

## Maintaining the deployment

For Android 0.5.2 and later, follow the [profile erasure and Android rollout steps](../android-capacitor.md#erasure-rollout) before reopening the pilot. Confirm both the matching Worker and the signed build are in use.

After deploying a release, run `npm run check:pilot` from `web` with that release’s build in `dist`. It checks the live site against the local bundle and tests signed-out API access without using credentials or sending mail.

1. Choose one stable HTTPS origin. Use the full scheme and host without a trailing slash, path, query or fragment. Configure the Worker with `APP_ORIGIN` and the existing Meal Tally project's `SUPABASE_PUBLISHABLE_KEY`. Use a current publishable key. Keep all credentials and the roster out of the repository, browser bundle and `VITE_` variables. [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) can hold the server settings.
2. Keep the existing private `PILOT_ACCOUNTS` bootstrap roster configured for this install. With `SELF_SIGNUP` enabled, Postgres resolves memberships for verified sign-ins. New owners need no roster edit. Preserve the existing secret bindings when deploying.
3. The [Supabase Auth settings](../../supabase/config.toml) enable signup, require email confirmation, set the HTTPS site URL and allow `/api/auth/callback`, `/api/auth/android` and `/join`. Publish the [email templates](../../supabase/templates/) for this origin. The server binds the link to an HttpOnly browser cookie using [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow). The Worker checks both the confirmed email and the user UUID. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) in the hosted project's Auth dashboard. Use `smtp-relay.brevo.com` on port 587, the verified sender address, **Meal Tally** as the display name, the Brevo SMTP login and a dedicated SMTP key. Keep the key out of the repository. An Edge Function secret alone does not configure Auth.
4. For shopping, provision `KROGER_PROXY_TOKEN` and `KROGER_CART_TOKEN` in the Worker using the separate server credentials corresponding to the [Edge Function digests](../../supabase/README.md). Keep Kroger client credentials in Supabase. Preserve the current local tokens. Add the same HTTPS origin to the cart function as `KROGER_HOSTED_ORIGIN` and release the updated function. Register `<origin>/api/kroger/cart/callback` and `<origin>/api/kroger/cart/android` at Kroger alongside the existing loopback callback. No customer-supplied redirect is accepted.
5. Verify the hosted site using test accounts. Check denied and expired sessions, sign-out across tabs, protected store lookup, callback cancellation and repeat submission behavior. Use a separate test cart and confirm the destination before any live addition. Avoid logging callback query strings, session headers, codes, private accounts or tokens.

**After changing email providers**, keep a working session open and use a separate browser profile to request one link for a registered account. Open it in the requesting profile. Verify delivery, successful sign-in and access to the planner. A successful settings check or a Brevo campaign test alone cannot verify the full flow.

### Brevo IP authorization

When Brevo blocks unknown IPs for SMTP, a new Supabase sending address can interrupt sign-in and invitation emails for any device. The phone or desktop requesting the link has a separate connection.

If Brevo reports [525 5.7.1 Unauthorized IP address](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP), open [Settings → Security → Authorized IPs](https://app.brevo.com/security/authorised_ips). Under **Unauthorized IP addresses**, match the blocked SMTP event to the dedicated key and the time of the Supabase Auth request. Authorize only a trusted, matching entry, then request a fresh link. Leave unfamiliar entries blocked. Brevo [shares this allowlist across API and SMTP keys](https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security).

### Worker sessions

The [Worker configuration](../../web/wrangler.jsonc) routes API calls separately from public assets and enables [redirect rejection](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) on outbound calls. An opaque Secure, HttpOnly cookie identifies a private Durable Object per browser login. It stores Supabase credentials, the identity, an expiring encrypted Kroger ticket and single-use authorization state. It receives no saved household plans. Sessions last at most seven days with refresh during use. The Worker checks household membership on each authorized request and revalidates the account with Auth after five minutes of activity or at refresh. Kroger sign-in expires after ten minutes and the resulting cart connection lasts up to four hours. The session object also schedules cleanup on expiry.

## Household grocery checks

Run `npm test -- server/shopping-sync.test.ts` from `web` for this check alone. The [test runner](../../web/server/shopping-sync.test.ts) creates a disposable in-memory PostgreSQL database with PGlite. It supplies simulated account identities and loads the [test schema](../../supabase/tests/shopping.sql). Keep that schema out of project migrations.

* Two shoppers begin on revision 1. One checks chicken and the other checks rice. Both see both checks on refresh. Revision 2 increases chicken from 100 to 104 oz, clearing only chicken. A stale plan edit fails and the previous revision stays intact.
* Repeating a satisfied request preserves the updater and version. A conflicting edit returns the current row. Changing a package or product clears its check even if the recipe quantity stays the same.
* Anonymous access, another household, a missing identity and a removed member all fail to access the first household’s data. Direct writes, self-enrollment, role changes and cross-household plan references fail.

These tests interleave requests in one database session. They exercise [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and transaction rules using sample purchases. The test schema is separate from the pilot migration.

## Milestone 3A implementation

The [migration](../../supabase/migrations/20261213224123_household_sync.sql) keeps one current versioned household document per household in a private schema. The plan format matches the version 6 browser record. It preserves historical intake references on import even if a file has a higher revision than the current cloud plan. The database uses a separate increasing version for concurrency control. The 3D migration stores resolved weekly versions in a separate table. Download a backup before replacing a plan.

The [Worker](../../web/server/hosted/household.ts) checks the browser session and passes the account’s access token to Supabase RPCs. The database checks membership on every read and commit. Only users with a corresponding membership can connect. The pilot supports one household per account. It never places database administrator keys in the Worker.

The original pilot provisioned empty households manually. From 4E onward, the account creation flow provisions the first plan and owner. Additional devices use the same login.

Each cloud request is limited to 2 MiB, with a separate 2 MiB limit on the encoded database document. Local backup files retain their 16 MiB limit. A full save checks the expected database version. A single grocery edit sends a desired purchase or removal and can merge with independent item edits since the last full save. Changing a meal or price recalculates affected checks in the planner before a new full save. Kroger refresh results, sessions and cart permissions stay out of the household document.

Run `npm test -- server/household.test.ts server/hosted/worker.test.ts src/features/sync` from `web` to test the production migration in disposable Postgres, the Worker boundary and browser behavior. During pilot verification, two isolated Chromium contexts ran the local HTTPS Worker against live Supabase using a temporary test account and separate authenticated sessions. A fixture replaced email delivery. Both grocery checks survived concurrent saves. A schedule change, meal swap and budget edits reached the other browser. A stale edit produced a downloadable draft. Restoring a backup preserved the separate browser copy. Removing the test household while disconnected cleared the open plan after reconnection. The temporary account and household were removed.

## Milestone 3B implementation

Apply the [invitation migration](../../supabase/migrations/20261214004517_household_invitations.sql) after 3A. The [membership handler](../../web/server/hosted/membership.ts) calls the database with the signed-in account. Database membership, roles and active invitations live outside the plan. Backups cannot grant access. Linked adult IDs must survive plan edits. The database limits non-owner edits to related sections of the current revision. Shopping checks still merge independently.

Deploy the [household-access Edge Function](../../supabase/functions/household-access/) with `HOUSEHOLD_ACCESS_SHA256` set to the lowercase SHA-256 hex digest of a dedicated random 64-character hex string. Store the original string in the Worker secret `HOUSEHOLD_ACCESS_TOKEN`. Never add either value to browser configuration. Rotate both together and cancel and reissue pending invitations after rotation. The function verifies the server credential, checks the reserved address and invitation in Postgres, and uses Supabase Auth’s configured SMTP delivery. The Worker holds no Auth administrator credential. Review the Auth diff before applying the template settings. When changing hosts, update the templates, Edge Function redirect and Auth URLs together.

New invitees receive a Supabase Auth invitation. Reinvited confirmed accounts receive a code through the passwordless email template. Each invitation is bound to its Auth ID and exact normalized email. A verified account with a pending invitation can review sharing. Only explicit acceptance with the Worker’s proof matching the stored digest creates the adult membership. Expired, canceled and previously accepted invitations cannot be used. The server checks adult membership on each request. Each browser has its own Kroger session.

The 3B tests simulated email delivery on desktop and phone. A disposable household on the hosted pilot verified a generated invitation code, consent, profile selection, a shared edit and revocation. The [4E pilot](#4e-pilot-results) later verified live email delivery.

## Live updates and plan history

Apply the [weekly history migration](../../supabase/migrations/20261214053533_weekly_plan_history.sql) after 3B, before publishing the Worker. New functions check the household membership and expected generation. The private weekly table has row-level security enabled and no direct client grants. Publication and the household edit commit together. Only an owner can replace history during a confirmed import. Browser-only households keep the same snapshot format in their existing local record.

A visible phone opens an authenticated long poll. After the database confirms membership and the current version, a household-specific Durable Object waits up to 20 seconds. A successful write wakes subscribers. A signal carries no meal or user data. The client reads the authoritative version through the normal membership check. The app also rechecks on focus, reconnect and a fallback timer. Edits on different grocery items still merge under the existing database lock.

Use the production build for offline testing. Development mode skips service worker installation. Run `npm test -- server/household.test.ts src/data/history.test.ts` to exercise the notification, saved-week permissions, restore mapping, device cache and complete and incomplete progress examples.

## Household recipes and ratings

Apply the [recipe version migration](../../supabase/migrations/20261214060350_weekly_recipe_versions.sql) after weekly history and before updating the Worker. It extends the existing private publication function to accept the household recipe versions included in a saved week. An ordinary publication checks that these versions are in the submitted household library. Restore retains its owner check. Existing weeks require no backfill.

The current household document holds approved recipe versions, drafts and ratings under the optional `settings.library` field. The same household permissions and revision checks apply to recipe changes and ratings. Entering feedback or approving a recipe saves the document without publishing a new menu. A frozen week contains only the custom recipes served that week. Drafts and feedback stay out of those snapshots. Refresh open tabs on each device before editing a household with the new fields.

Run `npm test -- src/domain/catalog/library.test.ts src/app/App.test.tsx server/household.test.ts` in `web` to cover approval, member ratings, versioned swaps, backup recovery and database access. For manual checks, [try the sample import](../../web/README.md#household-recipes-and-ratings) in a separate browser plan.

## Milestone 4E release

Apply the following migrations in order after the recipe migration and before releasing the Worker. Skip versions already recorded in the project’s migration history.

1. [Account onboarding](../../supabase/migrations/20261216034651_account_onboarding.sql) creates the private plan and its owner in one transaction.
2. [Account lifecycle guards](../../supabase/migrations/20261227180103_account_lifecycle_guards.sql) recheck the confirmed email, role and household inside the Auth deletion transaction. They also let a verified recipient review an invitation if the mail service stopped before linking it.
3. [Account recovery](../../supabase/migrations/20261227184025_account_recovery.sql) serializes competing invitations and household creation for the same email. It releases pending invitations stranded by earlier races and adds the maintenance operation below. The updated Worker refuses to delete an account until the database reports that its deletion guard is enabled.
4. [Household catalog and join](../../supabase/migrations/20261227214527_household_catalog_and_join.sql) locks the address before accepting an invitation and covers both adult and owner membership. It lets an invited adult make the first permitted edit on an m1a.1 household in m1a.2. Existing plans and saved weeks require no backfill.

Deploy the updated `household-access` function with its existing Worker credential. For deletion, the Worker checks the session, role, household and recent login. The function resolves the account directly through Supabase Auth. The owner cleanup trigger runs inside the Auth deletion transaction and blocks deletion if another adult still belongs to the household. A removed login loses the plan at the next connected membership check.

Review the Auth diff before enabling public signup. Keep email confirmation on, the same callback URL and the existing SMTP settings. Deploy the matching web build and Worker with `SELF_SIGNUP` set to `"true"`. Keep the email limits and Kroger quotas in mind when sharing the URL. Switching off `SELF_SIGNUP` restores the original pilot roster checks and can exclude newly registered owners. Plan for their continued access before changing that setting.

Run `npm run check`, `npm run check:worker` and, after deployment, `npm run check:pilot` in `web`. The hosted check sends no email. Verify real delivery and access on [two phones](two-phone-testing.md).

### Catalog rollout on both phones

Finish pending edits and save any drafts before switching builds. After deployment, reload every open tab on both phones while online, including any installed app. An old tab can still show cached meals. The Worker returns HTTP 400 for an old plan or an unversioned grocery check before writing anything. If a tab says it cannot verify the plan, note the intended change, reload online and check the latest cloud plan before re-entering it.

On a disposable m1a.1 household with two logins, have the invited adult change the weekly budget first. Confirm that both phones see the new value and version without an owner save. Compare an earlier saved week on both phones. Keep the m1a.2 reader available once a plan has been upgraded. An m1a.1-only rollback cannot read that plan.

### Interrupted deletion and Auth maintenance

The app can retry a deletion with a fresh confirmation. An abandoned confirmation expires after two minutes. It still blocks a delayed delete so an old request cannot delete a newly created household. For an independent administrative deletion, first verify the account ID, current membership and intended scope. Check that the earlier request has finished and no deletion is in progress. A database operator can then run `select meal_private.cancel_expired_deletion('<account UUID>'::uuid)` with the verified UUID. A true result means the expired confirmation was removed. A false result means there was no expired confirmation to remove. This operation never deletes an account. The shared-owner protection still applies when the operator retries through Auth.
