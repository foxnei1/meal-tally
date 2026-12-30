# Meal Tally on Google Play

**Direct Android pilot · 0.5.4 (5) · dev.turntally.mealtally · December 29, 2026**

This is the working disclosure sheet for [Phase 3](roadmap.md#phase-3--google-play). Direct Android testing and remaining product work come first. Registration is pending guidance from Google. No account type has been confirmed. No declarations or releases have been submitted. Keep support cases, credentials, invitation codes and private certificates out of release notes.

The [installation guide](android-capacitor.md) covers direct distribution and the local build 7 review candidate. The [build 4 rollout record](review/android-0.5.3-rollout.md) covers the last database change.

## Before uploading

- [ ] Retain Google's response on account type. The [registration policy](https://support.google.com/googleplay/android-developer/answer/10788890?hl=en) lists health apps under Organization accounts. The [health categories](https://support.google.com/googleplay/android-developer/answer/13996367?hl=en) include nutrition tracking.
- [x] Deploy the matching web app, Worker, database migration, Auth return and cart relay. Verify signed-out routes and both browser demo roles.
- [ ] Finish the [Android rollout steps](android-capacitor.md). Test browser email sign-in, update both devices and verify app handoffs. Confirm the Android return in the Kroger developer console before live cart testing.
- [x] Check both public pages while signed out with JavaScript disabled. Both opened at 360 px with the support contact visible.
- [ ] Review both pages with the publisher. Confirm support coverage, actual provider logs, recovery retention and deletion handling. Check links from the Android sign-in screen and Account dialog.
  - Privacy policy — [local source](../web/public/privacy/index.html) · [public URL](https://meal-tally.turntally-family.workers.dev/privacy/)
  - Account deletion — [local source](../web/public/delete-account/index.html) · [public URL](https://meal-tally.turntally-family.workers.dev/delete-account/)
- [ ] Test the in-app and web deletion flows on synthetic owner, invited adult and unlinked accounts. Address the shared-data question below before certifying deletion.
- [ ] Verify both reviewer roles from a fresh installation. Confirm store and email availability in every intended launch region.

## Store listing draft

**Name** — Meal Tally

**Short description** — Plan meals, compare portions and share a grocery list with your household.

**Full description**

Plan a week of meals with different portions for each adult. Compare ingredients side by side, follow prep directions and check off groceries together. Add your own recipes, save a menu and revisit previous weeks.

Choose nutrition targets and log meals or weigh-ins. Optional reminders can prompt you to check your plan, weigh in, shop, prep or review your fasting schedule. Android can delay reminders.

Sign in by email. Start a private household or join one by invitation. Adult members can see shared nutrition and weight records. An optional offline copy lets you view saved weeks between connections.

Meal Tally is not a medical device and does not diagnose, treat, cure or prevent medical conditions. Consult a qualified healthcare professional for medical advice, diagnosis or treatment.

**Listing decisions** — Suggested category Health & Fitness. The planner is intended for adult account holders. Family servings estimate portions for additional diners. Confirm audience, territories, pricing, ad status, support contact, content rating and the screenshot set with the publisher. Use synthetic adults and sample meals in store images.

## Health apps declaration

Select **Nutrition and Weight Management**. Describe meal planning, nutrient targets, intake and weight records, optional fasting schedules and device reminders. The activity level is a manual nutrition input. This build does not track exercise sessions, connect to Health Connect, read body sensors or perform clinical research. Recheck categories if those features change. Include the disclaimer in the store description and avoid medical claims. See [Health apps declaration](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en) and [Health Content and Services](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en).

## Data safety worksheet

Answer **yes** to collection for the hosted build and **yes** to encryption in transit for the reviewed HTTPS flows. Review the entire release, including optional features. The browser-only mode and internal tests are insufficient to establish production answers. Apply Google's [data types, purposes, exemptions and testing rules](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) to the deployed configuration.

| Proposed category | What leaves the device | Necessity and purpose |
| --- | --- | --- |
| Email address and user IDs | Sign-in and invitation addresses, account, membership and household IDs | Required for hosted access. Invitations optional. Account management, functionality and security. |
| Name and other personal info | Profile and household names, age and the calculation inputs entered for a synced plan | Names accompany synced profiles. Additional inputs vary by plan. Functionality and personalization. |
| Health info and fitness info | Measurements, weight goals, dietary exclusions, meal timing, fasting, nutrition targets, food logs and selected activity level | Plan-dependent. Optional tracking and estimates. Functionality and personalization. Declare fitness data conservatively for the activity setting. |
| Other user-generated content and app activity | Household recipes, edits, ratings, groceries, checked items, schedules and saved weeks | Synced when used. Functionality and personalization. Review app interactions and other actions where applicable. |
| Approximate location and in-app searches | Optional ZIP code for store lookup, chosen store, item searches, shopping method and product codes | Store and product lookup. Review inferred location from network processing. No GPS permission. |
| Other financial info | Optional synced grocery budget, price and product settings | Budget and shopping features. No payment card or completed order data requested. |
| Device or other IDs and diagnostics | Session cookies, network addresses, rate-limit keys, service logs | Assess identifiers, retention and any actual diagnostic fields with hosting providers. The random reminder installation ID remains local. |

**Sharing review.** Cloudflare, Supabase and Brevo process requests, account records and transactional email. Verify their roles and contract terms before applying the service-provider exception. An invited household shares plan data with its members. Confirm the user-directed sharing basis and prominent disclosures before relying on an exception. Kroger receives store and product queries, and selected items, quantities and fulfillment method after cart authorization and confirmation. Review each Kroger transfer separately, including background price refreshes. Do not claim zero sharing based solely on the absence of ads.

**Check the shipped package.** Confirm actual network behavior, SDK inventory, merged permissions, optional versus required collection, temporary processing and provider retention. Content imported locally becomes part of the relevant disclosure when synced. Printing and saving JSON use destinations chosen by the user. There is no advertising or analytics SDK in the reviewed app. Evidence includes [Android manifest](../web/android/app/src/main/AndroidManifest.xml), [session service](../web/server/hosted/worker.ts), [cloud storage](../web/src/data/cloudRepository.ts), [profiles](../web/src/app/household.ts), [Kroger connection](../web/server/hosted/cart.ts) and [offline copy](../web/src/data/offline.ts).

## Account deletion and privacy review

Google requires removal of associated user data, with limited retention exceptions. Read [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) and [User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) before answering the deletion questions.

- **Owner** — A fresh sign-in, typed confirmation and removal of other adult logins are required. Deleting the account removes its cloud household and associated weeks. Check deletion from another device and confirm the previous membership can no longer read the plan.
- **Invited adult** — Leaving or removal ends access and reserves the previous profile. Account deletion removes linked profiles, journals, ratings, personal schedules, historical portions and unbound invitations to the confirmed address. Check both current and former households. Review ambiguous historical assignments and personal information in free text with verified support. Do not certify provider cleanup until it has been verified.
- **Unlinked account** — Confirm removal of login and linked invitations. Check previously unbound invitations separately.
- **All cases** — Test local cleanup, failed or interrupted requests, provider records, expired offline copies, exports, shared-device behavior and independent Kroger accounts. Support should verify identity through the established account flow, record scope and completion, handle processor requests and explain any legitimate retention. Never request a sign-in link, code or household backup by email. Do not promise a deletion deadline until actual operations are confirmed.

## App access for Google reviewers

Mark the app as restricted by login. Google calls for [reusable access](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en). The Worker checks a separate high-entropy code and returns only a demo acknowledgement. It issues no shopper cookie, credential or membership. The app opens a disposable sample database in page memory. Each visit uses the regular planner, account and sync screens with simulated server replies, store, cart and email. No real sign-in link is needed. The sample data ends on refresh, sign-out, sample account deletion or one hour. Android reminders, saved files and printing still use the device.

Set the Worker secret `PLAY_REVIEW_CODE` to a random 32-character or longer URL-safe code. Use at most 128 characters. Leave the secret unset to hide the entry. Keep it out of source, build variables, screenshots, analytics and tickets. Supply it privately through Play Console's App access field. After deploying, run `npm run check:pilot -- --require-review` and repeat both role visits with the actual signed build. Confirm that real accounts still require the normal sign-in flow. Check the demo from all intended launch regions and disclose its simulated services in the submission.

Suggested English instructions for Play Console

1. On the sign-in screen tap **Reviewer demo**, choose **Household owner**, enter the access code supplied here and tap **Start demo**. No email, location or one-time password is required. Use sample information only.
2. Compare the two adults on Today. Open Week and a saved meal. Log a sample weight under Progress and check a grocery item. More opens Reminders and Backups.
3. Try the simulated store under Groceries and Store & budget. Select Kroger, enter ZIP 43001, choose Demo Market, save, match a grocery and review the demo cart. No purchase or provider sign-in occurs.
4. Under Account, inspect privacy and deletion. To delete the sample owner's household, remove the other login through Sync settings and Household access first. Sign out or end the demo. Tap **Return to sign in**, select **Invited adult** and reuse the same code. Each login opens a new household. Demo invitations accept example.test addresses only.

## Internal track

Use the corrected signed AAB after the deployment and device checks. Obtain the Play **app signing** public certificate fingerprint and add it to the site's association file alongside the local pilot certificate. Install through the opt-in link on both phones and repeat supported-link tests. See [Play signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en) and [internal testing](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en). If Google confirms a new Personal account is appropriate, also follow the [closed testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) for production access.
