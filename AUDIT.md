# Project audit, 2026-12-27

One place for the state of the project: UX, architecture, security, release. Measured on `main` at `b7e84a6d` (2.2.63).
It takes over the open points of the older audits (`AUDIT_REPO.md`, `plugin/PROJECT_AUDIT.md`, `plugin/PRODUCT_AUDIT.md`,
`plugin/STYLE_AUDIT.md`, `plugin/SIZE_AUDIT.md`; deleted 2026-12-27, in the git history); `design-system/AUDIT.md` stays the reference for tokens and components.

This repository is public. Security points are named here without the details that would help an attack; those go to a
private advisory (see [SECURITY.md](SECURITY.md)). **Measured** means a tool or test showed it, **read** means seen in the code.

## Next

| When | What | Effort |
| --- | --- | --- |
| Now | R1 to R3: microphone in the store forms, privacy text online, the Android memo fix | S |
| Now | S1, S2: two hardening steps in the extension and on Android | S each |
| Now | D1: test voice memos on real phones, confirm `a/` and `b/` on byphil Cloud | S |
| Next | U4: size of small buttons | S to M |
| Next | S3, S4: prompt guard, dependency updates | S |
| Next | A1: split `feedManager.js`, `mainScreen.js`, `styles.css`, one per weekly round | M each |
| Later | U5 Android in more languages, A3 media out of Git, S6 fewer host permissions | L |

Suggestion: no new feature until "Now" is done. In the 28 days before this audit the project grew by about 19,400 lines on
four platforms, and what is missing is on the release side, not in the features.

## Release

| Id | Finding | Basis | State |
| --- | --- | --- | --- |
| R1 | Microphone, dictation and memos are missing from the App Store privacy answers and the Play forms (permissions, data safety). Play may ask for a declaration of the microphone foreground service: check in the console | read | open, Phil confirms the answers |
| R2 | The privacy policy did not mention the microphone, nor the `declarativeNetRequestWithHostAccess` permission | read | text written in this round; not published, translations follow |
| R3 | Android: a sync during a recording deleted the running recording | read, test | fixed in this round with a test, not released |
| R4 | iOS `PrivacyInfo.xcprivacy` lists no collected data types although `store/app-privacy.md` names five | read | open |
| R5 | Chrome dashboard: justification for `declarativeNetRequestWithHostAccess` was missing | read | text written, to be pasted; the rest of that file still says "AI Summary Helper" |

## Security

What holds: message table with caller and payload checks, sanitizer for model output, `no-unsanitized` as a lint error, CSP
`'self'`, secret scan in CI, authenticated encryption with checked record names, MCP relay on loopback with a token.

| Id | Finding | Severity | Effort |
| --- | --- | --- | --- |
| S1 | Some background actions accept broader input than they need; no path from an ordinary web page was found | medium | S |
| S2 | Android protects the library's login less strictly than the account session | low to medium | S |
| S3 | Page text goes into prompts without a guard sentence (issue #47); the sanitizer limits what a manipulated answer can do | low to medium | S |
| S4 | npm: 8 high in `cheerio`'s dependencies (build scripts only, no compatible fix), 1 critical in a dev tool (fixable), 2 moderate in the published `mcp/` package (fixable, PRs #233 and #206) | low | S |
| S5 | Some files of a library place are checked less strictly than records | low | M, needs a format step |
| S6 | `<all_urls>` at install (issue #42) | trust, store review | L |
| S7 | GitHub Actions pinned by tag, not by commit | low | S |
| S8 | `mcp/` has no tests | risk of regressions | M |

## UX

Extension measured with axe-core 4.14 on the demo build: start, library, feeds, notes, settings, models, storage and home, light and
dark, 400 and 360 px, library also in Arabic. No page scrolls sideways, no script errors; notes, settings, models and storage: no violations.
U1, U2, U4, U6 and U9 are measured; U7, U10 and U12 were seen in screenshots, U8 in both; U3, U5 and U11 are counted in the code.

| Id | Finding | Where | Effort |
| --- | --- | --- | --- |
| U1 | **Fixed 2026-12-27.** The title is now the button (`cardTitle.js`), the card a plain list item; j/k work in Feeds again. Library cards are one control with more controls inside (30 of 30), and the list role is broken; the feed list too | `#articleList`, `#feedItemList` | M |
| U2 | **Fixed 2026-12-27.** Time of an item: contrast 2.99:1 light, 4.11:1 dark; needed 4.5:1. The token check does not see it | home, `.hm-link-when` | S |
| U3 | **Fixed 2026-12-27.** 13 text fields have a placeholder but no label | `popup.html` | S |
| U4 | Star 24×20 px, two home buttons 18×18 and 15×16 px; needed 24×24 | `.star-button`, `.hm-dayline-*` | S |
| U5 | Android is English only: about 213 fixed texts, no string resources; iPhone has 12 languages, the extension 25 locale folders | `mobile/android` | L |
| U6 | **Fixed 2026-12-27.** German: "Zusammenfassen" fills or overflows its tab; at 360 px it is cut (78 px in 72) | bottom navigation | S |
| U7 | The floating Save button covers rows in Settings, and shows on the overview where nothing is edited | settings | S |
| U8 | Dates in the library follow the browser, not the chosen language ("Dec 27, 2026 von …") | `articleManager.js:1084` | S |
| U9 | Visible text and accessible name differ: feed source, day headings, topic bubbles | feeds, home | S |
| U10 | **Fixed 2026-12-27.** Emoji beside icons: 🧹 in Storage, ✨ in a settings subtitle | `popup.html` | S |
| U11 | **Fixed 2026-12-27.** The name was spelled in two ways, with a capital P and without; now "byphil" everywhere. The changelog keeps the old spelling | 5 and 52 places in the source | S |
| U12 | Home at 1280×850: the dock covers the end of "Latest" | home | S |
| U13 | More text is faded with `opacity` as in U2 and probably misses 4.5:1; found in the code, not measured | `.st-when`, `.card-model`, `.feed-dur` and others in `styles.css` | S |

## Architecture

Overview and trust boundaries: [ARCHITECTURE.md](ARCHITECTURE.md). Tests: 313 extension, 245 Android, 182 iOS, all passing (one
extension test, `test190`, failed once and passed on retry).

| Id | Finding | Effort |
| --- | --- | --- |
| A1 | **Started 2026-12-27** (see `REFACTORING.md`): `main.lua` 2,574 → 2,269 lines, `mainScreen.js` 1,778 → 1,473, `feedManager.js` 2,955 → 2,883. Open: the shared state of `feedManager.js`, the 1,444-line function in `mainScreen.js`, `styles.css` (6,976 lines, 1,845 of them generated tokens) | M each |
| A2 | Three sync engines must change together. The format was only described in private notes; now [library-sync-v1.md](plugin/formats/library-sync-v1.md) | done |
| A3 | 519 MB of tracked files, 329 MB of them blog media | L |
| A4 | Colours outside the token check: opacity and `color-mix` can lower contrast unseen (see U2) | S |
| A5 | Sounds of deleted memos can stay in the library place; a recording is lost if the app is killed while recording | M |
| A6 | Old pull requests to close or merge: #7, #11, #20, #223, #224, #225, #227. Flaky tests: #96, #209, #228 | S |
| A7 | **Check written 2026-12-27** (`server/health.sh` in the private scripts repository), not yet on the server. No uptime check for `api.byphil.eu` | S |

## Older audit points

| Point | State |
| --- | --- |
| Tests in the repository and in CI, also for pull requests | done |
| Secret scan, `no-unsanitized`, dead-code check (`knip`) in CI | done |
| Web accessible resources narrowed, dynamic URLs in Chrome | done |
| Payload checks per background action | done |
| Privacy policy from one source, Limited Use sentence, licence files, issue templates | done |
| SVG icons instead of emoji | done |
| Design tokens, contrast check for every theme, breakpoints | done, see A4 |
| Focus trap and Escape in sheets | done (`sheet.js`) |
| Minified pdf.js, slimmer locale files | done |
| Site knows whether the extension is installed; campaign links to the store | done for the thanks page and the links |
| Splitting the large modules and `styles.css` | open, A1 |
| Host permissions on demand | open, S6 |
| Guard against instructions in page text | open, S3 |
| Media out of Git | open, A3 |
| CSP on the website | open, S |
| Minifying our own JS and CSS | open; package 4.1 MB deflated, 1.8 MB of it locales |
| Notice when an article is cut for the model (#45) | open |
| pnpm workspaces, shared package | dropped: no need at this size |
| Error telemetry | dropped: against the privacy promise |

## Not covered

Voice memos on real phones, the native apps by eye, onboarding, the byphil backend (its code is not in this repository),
performance. The accessibility check is automatic; it does not replace a run with a screen reader.
