# Meal Tally · Physical phone check

[Fillable checklist](phone-check.pdf) · [Open Meal Tally](https://meal-tally.turntally-family.workers.dev/) · [Detailed troubleshooting and full test](two-phone-testing.md)

## Sign in and shop together

Allow about 15 minutes. Use two trusted phones, two fresh email addresses and regular browser tabs. Mark each check **Pass**, **Fail** or **Blocked**. Note any delay and the exact message before refreshing.

> **Use a disposable household.** Sign out of family accounts first. Signing out clears the offline copy. Stop if you see an existing plan or invitation on A. Keep email links, codes and backups private.

### 1 · Verify email on phone A

1. **A** opens [Meal Tally](https://meal-tally.turntally-family.workers.dev/) and chooses **Create account → Send verification link** with the first test address. **B** waits for the invitation in step 2.
2. Open **Confirm my email** in the browser that requested it. If the mail app opens its own browser, open the link in the original browser instead. Note any extra steps.
3. Tap **Create my household**. Under **More → Household**, name it **Phone Test**. Keep Adult A and Adult B, continue through both profiles and choose **Review plan → Save household**.

**Pass** · The verification email arrived and A sees a synced Phone Test plan.

### 2 · Join from phone B

1. **A** opens **Sync settings → Household access → Link**. Choose Adult A and tap **Use this profile**. Choose **Invite an adult**, enter B’s test address, select Adult B and send.
2. **B** opens **Review invitation** from the email in a regular browser. Enter the invited address and code, tap **Review invitation**, read the sharing terms, check consent and tap **Join household**. Reload both phones.

**Pass** · Both see Phone Test. Each phone opens its own adult profile.

### 3 · Check sync after switching apps

**Both** open this week’s **Groceries**. Check different items at the same time. On B, switch to another app and back. Compare the lists, then reload both phones.

**Pass** · Both checks remain on both phones. Record whether a refresh was needed.

If mail is missing, check the exact address, spam folder and browser profile. For an expired invitation code, A can choose **Resend code** in Household access. Keep both phones signed in for the next checks.

## Reconnect and restore a file

Keep B online during checks 4 and 5. Use the same browser tabs. If a check fails, record what happened before continuing. Skip the restore if either phone shows unexpected data.

### 4 · Reopen the grocery editor

1. **A** opens **Groceries → Store & budget**, types **85** as the weekly budget and leaves it unsaved. Turn on airplane mode with Wi-Fi off. Keep the tab open.
2. In the offline view, try **Groceries** and **Prep**. Restore service and tap **Reconnect** if needed. When the editor returns, check the amount and tap **Cancel**.

**Pass** · The offline controls respond and the editor still shows 85. The budget stays unchanged after canceling.

### 5 · Interrupt a save and reopen offline

1. **A** checks another item and immediately turns on airplane mode with Wi-Fi off. Reconnect without reloading. If offered, choose **Download my draft** before **Load latest plan**. Compare both lists before retrying. If the save finished first, retry once or mark the interruption **Blocked**.
2. On A, enable **Sync settings → Keep a read-only copy on this device**. Wait for **Ready offline**. Go offline again and reload. **B** checks one more item. Bring A online.

**Pass** · A can read the saved plan offline. Both phones agree after reconnecting. The interrupted check may have saved. Unrelated checks must stay intact.

### 6 · Download and restore on A

> **Phone Test only.** Restoring replaces the shared household. Pause edits on B. Never use a recovered draft or a family backup for this check.

1. **A** opens **More → Backups → Download backup**. Find the new JSON file starting with **meal-tally-** in Files or Downloads. Tap **Choose backup** and select that same file.
2. Check the household name and saved weeks. Match both logins to their own profiles. Stop if either is missing. Confirm **Replace household**, then reload both phones.

**Pass** · Both links and grocery checks survive. Remove the test downloads. On A, remove B’s test access under **Sync settings → Household access**. Sign out on both phones.
