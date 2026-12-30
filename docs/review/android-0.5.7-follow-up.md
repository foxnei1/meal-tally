# Meal Tally 0.5.7 · Build 8 review brief

Use the local build 8 archive. The baseline is [build 7](android-0.5.6-follow-up.md) at `c6cc19b`. Build 7 remains intact for comparison. At the time of review, the [live site and QR code](android-0.5.4-rollout.md) served build 5. No rollout, account changes or Play submission are part of this review.

## Reproduce the kitchen finding

Open Pepper sirloin in build 7. The skillet holds vegetables when the cook needs to reheat the sirloin and quinoa. The preparation guide calls for a covered saucepan. The recipe lists only a wide skillet and sharp knife. Its regression test accepted any skillet.

Check [draft 1.3.2](kitchen-directions-1.3.md) against the prior directions. Thirteen of the 20 recipes that mention reheating had no saucepan in their tools. Two more omitted the lid. All 20 should now identify a covered saucepan for each component being reheated. Check the equipment header before reading the steps. Try both fresh ingredients and chilled leftovers, including the two separate steps for citrus salmon.

- Compare the app dialog, the printed recipe, the offline library and the [booklet](../library/recipes.pdf). Check all 48 equipment headers. The instructions for cooking and draining should be visible with the temperature check. The booklet groups preparation on page 2.
- Repeat the [build 7 portion cases](android-0.5.6-follow-up.md#verify-the-corrections) with a quarter serving, a double and two equal vegetable portions with different oil allowances. Check the food thermometer, lentil reheating order, citrus salmon quantity and young-diner guidance.
- Check Letter print previews. A longer draft of the new instructions pushed the end of the Shawarma chicken tabbouleh card onto a second sheet in six previews. The shorter wording should fit all seven swap days and the week 3 meal. Include the kit's print scripts and a visual spot check.
- Verify catalog `m1a.2`, food quantities and purchase yields against build 7. Inspect changes to the [catalog tests](../../reference/python/tests/test_catalog.py) and explain any simulator warnings that the prep guide does not resolve. Physical kitchen trials are still pending.

## Check the packages and the download

Compare the APK, AAB, `apk-web` and a fresh web build. Check both compiled manifests, shared assets, signing identity and Android release metadata. The package identifier is `dev.turntally.mealtally`. Expect one APK signer and the pilot certificate in the [public association file](../../web/public/.well-known/assetlinks.json). Review the Java signature warnings independently. The local certificate is self-signed, and the AAB has no timestamp. The Java verifier in the kit instructions checks each payload entry through JarFile against the pilot certificate.

Test the local browser option on a phone-sized viewport. Verify that signed-out and demo sessions cannot download, a verified unlinked account can, and a stale build 7 APK is rejected. Test a retry with build 8. Review the [installer staging and rollback sequence](../android-installer.md) and the [phone checklist](../android-capacitor.md#install-and-sign-in). Use dry runs and synthetic accounts only.

| Signed candidate | Bytes | SHA-256 |
| --- | ---: | --- |
| Meal-Tally-0.5.7.apk | 10,474,440 | `081da096ddeb4164f55db1d18b998ec3396bd221813dbc8a52650e1d5fc81c07` |
| Meal-Tally-0.5.7.aab | 11,091,689 | `eec9ed5fd3ea260bda0f3d2bcbec00328a0a11f1ac30c922ac7d3cc1e29777fe` |

## Report

Give separate recommendations for the kitchen materials, website and signed Android pilot. List confirmed issues with reproducible steps and evidence. Identify what still requires hardware, live mail, the registered Kroger redirect or physical cooking. Keep [Advanced Protection](https://support.google.com/accounts/answer/9764949?hl=en) enabled. An installation blocked by device policy leaves the installation test incomplete.
