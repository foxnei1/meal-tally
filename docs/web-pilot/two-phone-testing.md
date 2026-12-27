# Meal Tally · Two-phone test guide

[Print the four-page checklist](two-phone-testing.pdf) · [4D results](../stabilization.md) · [Sign-in help](hosting.md)

For a first pass on physical phones, use the [short phone check](phone-check.md) or [two-page form](phone-check.pdf). The full walkthrough below also covers simultaneous edits, saved portions, conflict recovery and a Saturday-to-Sunday check.

## Get both phones ready

Set aside about 30 minutes together, plus a short Saturday-to-Sunday check. Keep this guide open on a computer or print it. Use ordinary browser tabs on two trusted phones. Keep both screens awake during the sync tests.

**After a deployment, reload both phones online before editing.** Preserve any pending work first. For a test household created on an earlier build, run the [catalog upgrade check](hosting.md#catalog-rollout-on-both-phones) before the owner saves anything.

> **Protect your family plan.** Only the quick check below is suitable for a real household. Tests 1–10 use a separate, disposable cloud household. A new tab, a new browser or a second phone signed into the same account still reaches the same cloud data.

### Quick check · Existing household

1. Open [Meal Tally](https://meal-tally.turntally-family.workers.dev/) on both phones. Use existing authorized accounts. Open each sign-in link in the browser that requested it. If using one account, finish signing in on A before requesting a link on B and respect the resend timer.
2. If you see **This browser only**, use **Sync devices → Open cloud plan** and verify the name. If there is no existing cloud plan, skip this check. Never upload a browser copy for this test.
3. Compare **Sync settings → Version**, then close settings. Select the same adult, week and date. Compare one meal, its portions and the **Groceries** checked count. Leave everything unchanged.

**Pass** · Both phones show the same household, version and details. One login on two phones checks viewing only. It cannot verify invitation delivery or separate permissions.

If no email arrives, check the exact address, including dots or a plus alias. New visitors must choose **Create account**. Use **Check sign-in status** to check an existing session without requesting another email.

### Before test 1 · Create a test login on A

- Sign out on both phones and reload [Meal Tally](https://meal-tally.turntally-family.workers.dev/). Signing out removes the saved offline copy. Use two different test addresses that can receive email. Keep your family login separate.
- **Phone A** chooses **Create account**, enters a fresh test email and taps **Send verification link**. Open **Confirm my email** in the requesting browser. Tap **Create my household**. Expect a synced sample plan. If an existing plan or invitation appears, stop and check the address.
- **Phone B** waits for the invitation in test 1. Do not create a second household. Each login can belong to one household.

Record the date, hosted release, both phone models, OS versions and browsers. Mark each test **Pass**, **Fail** or **Blocked**. If a step fails, record the exact message before refreshing. Keep sign-in links, codes, addresses and backup files private.

## Link two adults and shop together

### 1 · Invite the second adult

1. **A** verifies the test email in the top bar. Under **More → Household**, name the sample **Phone Test**. Keep Adult A, Adult B and their defaults. Tap **Continue** through both profiles, then **Review plan** and **Save household**.
2. **A** opens **Sync settings → Household access → Link**. Select **Adult A → Use this profile**. Choose **Invite an adult**, enter B’s exact email, select **Adult B** and tap **Send invitation**.
3. **B** opens **Review invitation** from the email in a regular browser. Enter the invited address and code. Review the owner and sharing terms, consent and tap **Join household**. If mail is missing, check spam and the exact spelling on A. Use **Resend code** for an expired code.

**Pass** · A taps **Refresh list** and sees both links. Reload both phones. A opens Adult A and B opens Adult B in Phone Test. Under **More → Backups**, B can download but only A can replace the household.

### 2 · Record a meal for the restore test

1. **B** opens **More → Progress → Log today**. For the fictional Adult B, set **Daily intake → As planned** and tap **Save entry**. Open **View original portions** and note the date, version number and one ingredient portion. In the saved week’s **Prep** tab, note an ingredient and its raw amount.
2. **A** selects Adult B to check the same entry and original portions under **More → Progress**. A switches back to Adult A. **Both** return to **Today**, wait for **Synced** and open the same week in **Groceries**.

**Pass** · Both see the same saved portions. Note the starting **Version** in Sync settings. Start with an empty checklist. Pick three items and record them as X, Y and Z. Stay on this week for tests 3–7.

### 3 · Check two items at once

**Both** open **Groceries** with the same starting count. Count down together. A checks X as B checks Y. Keep both lists visible for up to a minute. Note how long it takes to see both changes, then reload both phones.

**Pass** · X and Y stay checked on both phones and the count rises by two. If an update needs a reload, record that separately. If a check disappears, stop and capture both counts.

For the next two tests, keep both phones online. If a **Newer plan available** notice takes longer than a minute, cancel the edit and mark that test **Blocked**. Avoid refreshing with an unsaved edit.

## Recover a conflict and verify history

### 4 · Try to clear an outdated list

1. **B** unchecks Y. Wait until both phones show only X checked. **A** taps **Clear checks** and leaves the confirmation open.
2. **B** checks Y again and waits for **Synced**. **A** waits for **Newer plan available** without closing the confirmation, then taps **Clear all**.

**Pass** · A gets a conflict. Tap **Load latest plan** on A, discarding only this test clear. Both phones still show X and Y. If A already shows Y before confirming, cancel and repeat from one check.

### 5 · Save two distinct files on A

1. **A** opens **More → Schedule** for Adult A. Change this week’s **Daily 18:6** start from noon to 10:30 AM. Keep the editor open without applying.
2. **B** checks Z. When A shows **Newer plan available**, A taps **Use schedule**. If prompted about changed purchases, review and choose **Save and update list**. Expect a conflict.
3. **A** stays online and taps **Download my draft**. Verify **recovered-meal-tally-…Z.json** in Files or Downloads before tapping **Load latest plan**. Then choose **More → Backups → Download backup** to save **meal-tally-…Z.json**.

**Pass** · You have two files. The live plan still shows noon and X, Y, Z. If either file is missing or starts with **unsaved-**, stop. Keep both unencrypted files private.

### 6 · Restore the full file, then the recovered file

> **Phone Test only.** Each restore replaces the entire cloud household. The recovered file preserves saved week versions but may overwrite more recent checks, settings and logs.

1. **B** stays on **Today**. **A** opens **More → Backups → Choose backup**. Preview the full file first. Record **Saved week versions** from each file’s preview. Under **Keep household access**, map each login to its own adult. Stop if either login is missing, a name is wrong or the saved week count drops.
2. **A** checks the confirmation and taps **Replace household**. Wait for **Backup restored**. Reload both phones. Verify the result below. Repeat with the recovered file. Its preview should have at least as many saved versions as the full file.

**Pass** · The full file restores noon and X, Y, Z. The recovered file restores 10:30 AM and may omit Z. After each restore, check both adult links and B’s original portions from test 2. Compare the saved prep amount. From the main menu open **Prep → Print prep sheet** to check labels. Cancel printing.

## Check offline access and reconnect

### 7 · Interrupt a save

**A** checks one more grocery and immediately turns on airplane mode with Wi-Fi off. **B** stays online. Bring A back online without closing the tab. If A offers an unconfirmed edit, download it before choosing **Load latest plan**. Check B’s list before retrying anything.

**Pass** · Both phones agree after reconnecting. A save can reach the server before the connection drops. Either the original or updated check can survive. Unrelated checks must stay intact. If the save finished before the interruption, mark the interruption **Blocked** and retry once.

### 8 · Reopen offline, then catch up

1. **B** opens **Sync settings**, enables **Keep a read-only copy on this device** and waits for **Ready offline**. Note the week dates and checked count. Close settings.
2. **B** enables airplane mode with Wi-Fi off and reloads the site in the same browser. Look for **Offline · Read only**, the saved time and the same week dates. Open a recipe, **Groceries** and **Prep**. Try to toggle a grocery.
3. **A** changes one check while B is offline. **B** restores the connection and taps **Reconnect** if needed. Return to **Groceries** on both phones.

**Pass** · B could read the saved plan without editing. After reconnecting, both phones show A’s change and the same cloud version.

### 9 · Cross Sunday with a saved copy

**B** refreshes online on Saturday (Chicago time), confirms **Ready offline** and notes the three date ranges. On Sunday, disable Wi-Fi and cellular data on B before opening the site. Compare the dates. Reconnect and reload both phones. Leave both clocks unchanged.

**Pass** · Offline shows the original saved dates. Online, the current week starts Sunday on both devices. If you cannot cross Sunday yet, mark this test **Blocked** and leave access in place.

### 10 · Remove test access last

**A** confirms **Phone Test** in **Sync settings**, then selects **Household access → Remove → Remove access** for B. **B** reconnects and reloads. Confirm A still has Adult B’s meals and history.

**Pass** · B loses access. Delete test downloads. To retire a test login, sign in again with that exact address. Verify it under **Account → Delete account** before typing **DELETE**. Deleting the test owner also erases Phone Test. Keep your family account.

**Results** · Report test numbers, devices, release and any delay. For failures, include the action, message and result after reconnecting. Crop private details from screenshots.
