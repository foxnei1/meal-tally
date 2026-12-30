# Meal Tally 0.5.8 · Android build 9

[Signed-in download](https://meal-tally.turntally-family.workers.dev/android) · [Installation and device checks](../android-capacitor.md#install-and-sign-in) · [Publishing and rollback](../android-installer.md)

Build 9 incorporates the [build 8 equipment corrections](android-0.5.7-follow-up.md) and the external kitchen review. The app, offline library and booklet use [directions 1.3.3](kitchen-directions-1.3.md). Sirloin + chickpeas, Spanish potato tortilla, white bean and egg skillet and chickpea shakshuka now heat the legumes in the skillet. The regression checks start with cooked ingredients so missing instructions are detectable even if a step never mentions reheating. The nutrition catalog, purchase yields and database schema are unchanged.

## Signed files

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Meal-Tally-0.5.8.aab | 11,091,762 | `083862ed28d85b7a622346fb0bd3ca39d91dddaf04db381974005bb2f91b46de` |
| Meal-Tally-0.5.8.apk | 10,474,492 | `c4be924be10ea63abee53c8f6bb8cc855b2610f22fd7fa99c38b1b9cf642395c` |

## Local verification

- Passed 201 Python tests, 39 golden fixtures, 374 web tests, 4,250 fuzz cases with seed 20261229, and both Worker dry runs.
- Verified the 26-page booklet against all 48 recipes. All 144 app printouts and 447 offline previews fit one Letter sheet each in Chrome.
- Verified the compiled package identifiers, versions, links and signing identity. All 494 AAB payload entries matched the upload certificate. The APK and AAB contained 126 matching web files.
- Simulated 19 two-phone scenarios and seven probes, including a verified sign-in, corrupt file rejection, a matching APK download and sign-out.

## Pilot checks

Publish the private installer and corresponding web version together. The [build 5 release record](android-0.5.4-rollout.md) identifies the previous pair. Confirm the hosted site and signed-out checks, then verify the displayed version and download with a disposable test login. On eligible Android phones, update one installation in place and try a fresh install on the other. Keep Advanced Protection enabled on restricted phones and use the browser option there.

Physical kitchen trials and real phone behavior require separate evidence. Hold live cart authorization until the Kroger Android redirect is registered. Keep the AAB local pending the Play release phase.
