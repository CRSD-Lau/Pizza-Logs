# Changelog

All notable user-visible, operational, security, and compatibility changes are recorded here. Pizza Logs deploys continuously from `main`; release tags are stable snapshots rather than separate supported product lines.

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning for tagged releases.

## [Unreleased]

### Security and reliability - 2026-12-23

- Patch es-toolkit, Prisma's transitive mysql2 dependency and Cheerio's parse5 and DOM utility dependency paths. Keep existing direct library versions and Prisma major version. A small Node 24 compatibility bridge restores the removed isTag export from domhandler while delegating traversal and text extraction to upstream patched domutils. No migrations or stored report changes.
- Verify the public liveness and dependency readiness JSON endpoints in the existing deployment and weekly smoke workflow, with bounded retries and timeouts.

### Performance - 2026-12-21

- Load DPS and HPS kill rankings for all visible bosses in one database query. Ties now follow the leaderboard API’s player and participant ID order.

### Added - 2026-12-21

- Add an optional local PostgreSQL backup command with compressed archives, checksum manifests, full archive decoding, configurable retention and an isolated synthetic restore test. Backups stay outside Git checkouts. Scheduling is disabled by default and no hosted service is added.

### Security - 2026-12-21

- Pin Cheerio's selector parser to css-what 8.1.0 and refresh semver to 6.3.2 to address the selector parsing/serialization and range parsing advisories. The selector override requires the supported Node 24 runtime; the Armory fixture suite covers its existing consumers.
- Refresh the npm and Python maintenance groups and paired CodeQL actions. Regenerate universal Python hash locks using Python 3.14, constraining development dependencies to the runtime lock. The production Python image and database schema are unchanged.

### Security - 2026-12-07

- Patch the development toolchain to cross-spawn 7.1.1 for [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f).
- Refresh the web dependencies and the hash-locked FastAPI and Uvicorn pins. Update the parser development lock to filelock 4.3.0. No database migration is required.

### Security - 2026-12-02

- Patch the development-only `minimatch` and `cross-spawn` dependency paths.
- Refresh the pinned Python runtime image and apply Alpine security updates in both containers. The image scan identified outdated BusyBox, OpenSSL and zlib packages.
- Refresh the npm maintenance group and the paired CodeQL actions. No database migration is required.

### Fixed - 2026-11-15

- Run independent upload milestone candidates through four shared worker slots instead of one serial transaction queue. Keep historical and weekly candidates for the same player/boss/mode/metric ordered, preserve response order, and drain active writes before returning a failure. This reduces post-save waiting without changing award rules or exhausting the ten-connection database pool.
- Reuse validated combat-log records for upload previews, removing a complete archive decompression and tokenization pass. Cache repeated GUID/type-flag identity checks with bounded retention. Bound the combined worker by the configured processing deadline instead of independent 60-second cutoffs, while retaining whole-file validation, cancellation and resource limits.
- Keep Halion's hidden-realm phase in the same unmarked attempt when bounded Corporeality evidence connects it. Prevent false phase-one wipes and truncated kill durations while preserving separate fresh pulls and boss-death boundaries. Parser provenance advances to 1.1.6; stored reports are not automatically reparsed.

### Maintenance - 2026-10-19

- Update parser FastAPI to 0.143.2, Pydantic to 2.14.1, and Ruff to 0.17.1 with regenerated Python hash locks.
- Update Next.js and its ESLint configuration to 16.4.2, React and React DOM to 19.3.1, Better Auth to 1.7.10, and Playwright to 1.64.1. Keep the existing Next ESLint directory adapter active for the new plugin version so the vulnerable glob dependency chain is not reintroduced.

### Fixed - 2026-10-04

- Date raids from their own recorded event session when a combat log contains older nonraid activity. Parser 1.1.5 keeps encounters aligned with full-session analytics, including logs spanning several raid nights. Existing reports match their stored analytics by event times, correcting dates and full-session totals without re-uploading or changing database rows. Old dated report and player links redirect to the corrected date where unambiguous; missing or ambiguous analytics fall back to recorded fight dates.

### Fixed - 2026-10-03

- Resolve raid player report classes from validated Armory and roster observations for the report's realm, matching the main player profile. Keep the heading, class icon, name colour and class comparison group consistent when the combat log inferred the wrong class. Existing reports receive the display correction without re-uploading or changing recorded metrics.
- Replace the pinned Next ESLint plugin's vulnerable glob dependency with a private directory adapter backed by tinyglobby. Preserve the plugin's root-directory lookup contract and keep dependency auditing enabled. The adapter is development-only and omitted from the production dependency tree.

### Maintenance - 2026-10-01

- Remove the scheduled UwU reference-drift workflow and its live GitHub checker after the inspected fork was intentionally deleted. Preserve offline regression fixtures, historical attribution, and optional codebase comparison using an explicitly supplied local snapshot. Runtime, builds, tests, and CI do not require a live UwU repository.

### Fixed - 2026-09-30

- Resume heuristic encounter detection after marked attempts in full parsing and upload previews, preserving later unmarked kills such as Halion after two marked wipes. Preserve pending pulls when marker coverage changes, adopt matching late starts without duplicate attempts, and ignore malformed or unmatched markers with aggregate warnings. Keep the optimized preview scan for fully marked logs. Parser provenance advances to 1.1.4. Existing reports are not reparsed; the unavailable source log for issue #131 means its historic recovery remains unverified.
- Refresh only the transitive brace-expansion and fast-uri lock entries to patched versions so the required dependency audit passes before release.
- Keep the weekly browser acceptance fixture in the active raid week when CI runs before Wednesday's 09:00 UTC reset.

### Maintenance - 2026-09-21

- Update dotenv to 18.0.1, Uvicorn to 0.53.0, and Ruff to 0.16.8, with regenerated Python hash locks and verified environment-file precedence. Keep CodeQL initialization and analysis on the same 4.38.1 revision and group future CodeQL updates together.

### Security

- Require current upload-rule acknowledgement before processing and reject cross-site browser uploads. Bound actual streamed bytes and size agreement, concurrent web requests and upload starts; retain safe public errors and reject parser redirects.
- Validate the full combat-log contents, reject ZIPs containing unrelated files or multiple logs, and bound parser record, identity and encounter-buffer complexity. Reject disabled legacy routes before multipart body spooling.
- Remove original uploaded filenames from public encounter APIs while retaining administrator metadata and report statistics.

### Added

- Add realm filters to raids, players, bosses, weekly results and leaderboards, including all-time averages. Keep the selection in browsing links and pagination, scope player search, and open same-name characters on their correct realm.

- Add a dated News & Updates section below the homepage upload form, with recent product highlights and a link to the full changelog.

- Add the Wrath HD language selector beside player search on public pages, opening the current page and its filters in Google Translate in a new tab.

- Add durable owner email notifications for each newly stored log and a once-daily UTC traffic/operations digest. A separate Railway cron worker retries delivery without delaying uploads and includes clearly labelled live Railway usage estimates when its worker-only billing token is authorized.

- Publish onsite privacy and terms pages with direct footer links and sitemap entries. Clarify required uploader names, public report retention, and direct browser requests to Google and game CDNs; keep one authoritative privacy notice.

- Add a full Armory character sheet to main player profiles: grouped stats, professions, dual-spec talent trees and glyphs, achievement/category browsers, lifetime statistics, reputation, collections and arena history. Cache sections independently with source timestamps and stale fallbacks; preserve raid analytics and lazy gear previews.

- Add an unchecked per-upload agreement, upload rules/public-data notice, and site-wide bug-report guidance linked to the repository, with separate private security reporting and honest service/security limitations.
- Document the upload security audit, confirmed fixes, regression coverage and remaining anonymous-abuse, antivirus and worker-isolation limits.
- Share the guild roster's crest and skeleton loading state across public navigation, report pages and authenticated diagnostics/history, with reduced-motion support and preserved redirect/not-found checks.

### Changed

- Exclude all wipes strictly under 60 seconds from default encounter lists and counts, regardless of deaths. Include short pulls restores them; kills, unknown outcomes and stored combat metrics remain unchanged.
- Advance parser provenance to `1.1.3` for combat-flag player identity recognition and Lich King scripted-phase segmentation. Existing reports retain their original parser provenance and are not recalculated automatically.

- Show each player once per weekly DPS/HPS ranking, using their best qualifying attempt before selecting the top ten, on the weekly page and API.

- Restore the optional guild or raid-group field to the visible upload details so reports from different communities can be identified before selecting a combat log.
- Correct Railway notification cost estimates by converting projected resource quantities with published Railway rates instead of displaying raw usage units as dollars. Replace collapsed notification text with a responsive card-and-table email layout for daily digests and upload alerts.
- Preload the existing local branding fonts with matched fallback metrics and reserve viewport-relative space during page loading to reduce font reflow and footer movement as content streams in.

### Fixed

- Keep heroic Lich King Harvest Souls and Fury of Frostmourne phases in one coherent attempt. The combined pull now retains its original difficulty evidence and resolves to one kill or wipe instead of producing extra `UNKNOWN` fragments.
- Recognize players from compatible WotLK combat-log identity flags instead of relying on a realm-specific GUID prefix. Icecrown `0x07` uploads now retain player names, damage, healing, absorbs and damage taken; previously affected reports require a new upload.
- Warn when a substantial detected encounter contains no recognized player metrics, preventing unsupported identity formats from silently producing plausible-looking zero reports.
- Hide decorative accordion chevrons from assistive technology; the button's expanded state continues to describe whether the section is open.
- Raise the uploaded TXT, LOG and ZIP limit from 100 MiB to 1 GiB, retaining the 1 GiB expanded-log ceiling and existing archive, complexity, concurrency and timeout safeguards. Recommend ZIP for faster transfer and document that large uploads can still exceed processing limits.
- Default player summaries and histories to metrics relevant to recorded roles/specs, with Show all metrics for secondary output and full detail for mixed or uncertain roles. Add Damage, Healing and All raid-table views and role-based chart defaults with explicit DPS, HPS, APS, Healing + absorbs /s and DTPS choices; preserve zero values, source links and URL preferences.
- Apply the approved Molten Charcoal palette across public and admin pages, reports, charts, loading states and the optional intro: warm charcoal surfaces, ember-orange accents and cream text, preserving WoW class, spell-school and status colors.
- Refresh the README banner, shared-link artwork, browser and install icons, notification icons and page metadata with matching branding and versioned image references. Keep the original Pizza Warriors crest and existing site/report URLs.

## [1.0.0] - 2026-09-06

The first stable product release defines the current canonical Warmane/WotLK analysis scope. See the [1.0.0 release contract](docs/releases/1.0.0.md) for compatibility commitments, operating boundaries and release validation requirements. The existing 0.1.1 snapshot remains part of the release history.

### Added

- Document the stable product scope for published report links, bounded UUID streaming uploads and canonical parser primitives, with explicit compatibility and bug-fix semantics.
- Add Pizza Warriors artwork to the existing guild-roster loading state, mobile installation and startup, Apple home-screen icons, and upload notifications. Preserve the roster skeleton and existing route-loading boundaries; browsing does not wait for a forced splash screen.

### Changed

- Replace the geometric gold mark with the approved Pizza Warriors crest across navigation, the optional guild intro, browser icons, URL-share artwork, README branding and the repository social-preview artwork. Preserve the gold/navy palette, the 44-pixel header crest and existing accessible intro controls.
- Match the optional intro crest to its navy backing and clip the image to a circle, including the mobile reduced-motion preview, so black square corners cannot show over the cinematic.
- Set the product package and deployment-version fallback to 1.0.0. Parser provenance remains independently versioned at 1.1.1 with metric schema 1 and the canonical-v1 profile.
- Reconcile the quality review with recorded production MFA acceptance and the owner's accepted streaming/reupload decision for issue 75.

### Upgrade notes and known limitations

- This release adds no migration, parser behavior change or analytics recalculation relative to 0.1.1. Existing reports and parser provenance are preserved. Older installations still require the migrations and administrator setup described in the 0.1.1 upgrade notes.
- Interrupted uploads require reupload under the accepted [upload recovery decision](docs/adr/0004-durable-upload-boundary.md). Raw combat logs are not retained as a recovery service, and completed duplicate files continue to return their stored reports.
- Full representative UwU parity remains unproven ([issue 73](https://github.com/CRSD-Lau/Pizza-Logs/issues/73)); reference differences are not automatically canonical parser defects. Native scheduled backups and isolated provider recovery remain deferred under the owner's Hobby-plan decision ([issue 74](https://github.com/CRSD-Lau/Pizza-Logs/issues/74)). Neither issue is closed by the stable version number, and no enterprise availability or recovery guarantee is introduced.
- Release publication requires the reviewed revision's required checks, successful Railway rollout and production smoke/visual verification. This changelog records the release contents; it does not establish that deployment or publication has completed. Existing browser, installed-app and social-client caches may retain earlier artwork until refreshed.

## [0.1.1] - 2026-09-06

This snapshot includes the cumulative product features, fixes, security changes, and operating changes merged since 0.1.0.

### Added

- Raid-over-raid comparison on global player profiles shows every recorded raid, with dated lines across the complete boss roster, individual highlighting and visibility controls, DPS/effective HPS controls, and paginated source values. The default combines normal and heroic kills of the same raid size to show complete mixed-mode runs; exact-mode filters remain available, and every recorded value identifies its actual difficulty. Uses stored successful kills independently of the latest-50 summary, preserving missing values and recorded zeros.
- Top-three all-time average DPS and effective HPS panels on leaderboards, using equally weighted logged boss attempts (including wipes and short pulls), at least 10 valid-duration appearances, visible fight counts, and boss/difficulty filters.
- Private administrator account provisioning, authenticator enrollment, single-use recovery codes and an account security page, with no paid authentication service.
- Public third-party license notices and owner-confirmed Veo/ChatGPT media provenance with Git introduction dates; sale or transfer clearance is outside the current site's scope.
- Additional independently captured UwU mode, outcome, spell and target comparisons, with explicit mismatch classifications; current evidence is 14 exact cases and 12 visible differences, not full parity.
- Read-only database evidence capture and restoration comparison covering row content, enums, schema, migration history and report totals.
- Full runtime-image vulnerability/SBOM gates, parser tests on the production OS, 90-day CI evidence retention and an exact media provenance register.
- A pinned, offline UwU differential lab, explicit compatibility manifest and monthly reference-drift check. Current evidence does not establish complete UwU parity.
- Nullable parser/metric provenance on new uploads, database integration tests, dependency readiness endpoints and headless responsive/accessibility acceptance in CI.
- Maintained acquisition risk assessment, surface inventory, service objectives and durable-upload ADR.
- Branded social preview plus canonical Open Graph, Twitter, sitemap, robots, and web-app manifest metadata.
- Content Security Policy and modern browser security headers.
- CodeQL, dependency review, Dependabot, CODEOWNERS, immutable GitHub Action pins, and production-container CI builds.
- Weekly dependency audits and a manifest-to-hash-lock consistency gate.
- Hash-locked Python runtime/development dependencies and an unprivileged parser image.
- Maintained architecture, development, operations, security, privacy, license, and ADR documentation.

### Changed

- Show the short-pull disclaimer and inclusion control only on the individual raid session containing those pulls; remove repeated notices from other pages and raid-history cards without changing counting or stored attempts.
- Refactor the players directory around one normalized class identity from matching, dated Warmane Armory and roster snapshots, with combat-log fallback. Keep class colours, icons, filters, counts and quick looks consistent, preserve realm-specific profile links, and support cached gear, short-screen scrolling and prompt retries after Armory failures.
- Make parser upload-event logs explicitly single-line at the logging boundary, retaining JSON escaping and validated correlation IDs.
- Generate headless upload samples from synthetic constants, restrict upload targets to credential-free HTTP(S) loopback URLs, and reject redirects before they can forward upload bytes.
- Wait for the reopened character model to be ready before comparing viewer-request counts across headless acceptance surfaces.
- Keep character quick looks dismissed by Escape when the closing tooltip exposes its avatar beneath the pointer; preserve deliberate hover and keyboard reopening.

- Remove em dashes from site copy, page and social metadata, and missing-value displays. Simplify upload messages, directory descriptions and admin help text; retain canonical raid URLs and report calculations.
- Compact the expandable boss directory into full-width raid rows with responsive boss-link grids, visible raid counts, and a clearer selection summary.

- Display raid Kill Time, Fight Time and full-session Duration in whole seconds, retaining recorded millisecond precision for calculations.

- Refined the full site layout with consistent metric groups, paired encounter totals/rates, quieter borders, compact leaderboards and roster rows, grouped filters, and shared admin/report spacing across desktop and mobile. Recorded values, analytical scopes, upload behavior, and administrator access remain unchanged.

- Require account-level backup eligibility and subscription-cost checks before native Railway recovery setup; document the Pro-plan gate, owner-operated PITR activation and isolated restore validation.
- Record production administrator MFA and current-device sign-out acceptance, including stored-session deletion and a fresh same-browser login requirement, plus owner acceptance of direct streaming with reupload after interruption; durable upload orchestration remains a separate future request.
- Add an All Boss Attempts default raid-summary view alongside Successful Boss Fights. Keep headline, player and target totals on the same selected fights, include every stored attempt in the all-attempt view, and preserve selection through report navigation. Short-pull controls change the encounter list and its counts without changing either summary; existing reports need no re-upload.

- Standardize report amounts and rates with exactly two decimals and K/M abbreviations (`13.93K`, `4.20M`, `1,234.57M`), matching charts, tables and tooltips. Percentages, decimal seconds and scaled binary file sizes also use two decimals; counts, ranks, levels and GearScore retain grouped whole numbers. Preserve clock-style durations, UTC dates, missing-value handling, mobile metric labels and explicit death/kill/wipe count words across public and admin pages.
- Keep recent player history chronological, expose every spell in expanded breakdowns and paginate the complete admin upload inventory with accurate visible/total counts.
- Remove unscoped player crowns, historical-award sorting and unreliable award-derived best figures. Add alphabetical name/class browsing, guild filtering before pagination, and complete upload-based raid history pagination.
- Put uploading first, make the guild cinematic optional, request notifications only on explicit opt-in, and provide a primary report link after both new and duplicate uploads.
- Add difficulty filters, real weekly attempt dates and fight links, report section shortcuts, accessible search announcements and keyboard navigation, a tablet-safe header, compact short-pull details, readable status colors and visitor-facing recovery pages. Historical awards explicitly show rank when achieved.

- Keep the centered character quick look consistent across guild, raid and player pages: preserve a valid cached appearance during partial Armory failures, identify cached outfits, and show loading, missing-appearance and unavailable-WebGL states in the shared portrait.
- Focus raid summaries, player totals/rates and target breakdowns on successful boss fights, excluding wipes and between-fight trash while retaining encounter adds. Add ascending/descending player-table sorting on desktop and mobile, and keep complete session totals in a separate collapsed section. Existing reports use stored encounters without reprocessing.
- Keep collapsed breakdown controls out of keyboard navigation and brighten two fallback player-name colors so players with an unknown class remain readable on dark report surfaces.
- Exclude recorded wipes under one minute with no recorded deaths from default public wipe/pull counts. Show a short-pull count and an Include short pulls control; preserve every stored attempt, short kill, death-bearing wipe, unknown outcome and combat metric. The policy also applies to existing reports without reprocessing.
- Keep unknown outcomes separate from wipe totals on the boss index.
- Parser 1.1.1 counts effective player and owned-pet healing to NPCs, pets and totems in encounter totals and HPS, correcting omitted Valithria healing. Existing stored reports are not automatically recalculated.
- Recognize Fel Synergy healing as owner-exclusive evidence for a controlled permanent pet, recovering supported pet damage attribution without treating generic healing as ownership.
- Fit the hover character viewer to the full portrait height and lower its camera framing so tall headgear and feet remain visible.
- Move the parser to a digest-pinned supported Alpine/Python runtime, removing the observed Debian package findings while retaining hash locks and non-root execution. Matched local parsing is 7–16% slower with lower peak memory; see the runtime runbook.
- Persist complete uploads atomically with bounded conflict retries and completed-file deduplication; incomplete historical uploads require maintainer recovery.
- Correct environmental incoming damage and explicit calendar-day session boundaries in both quick previews and final reports without rewriting historical reports.
- Aggregate boss/weekly statistics in PostgreSQL; fix weekly cutoff, milestone rank eligibility and player aggregate statistics.
- Restore fresh database bootstrap, verify legacy migration adoption, normalize the historical roster index name, package the migration engine for offline startup, honor runtime database schemas and bound database/upstream operations.
- Associate upload field labels, improve supporting-text and admin-control contrast, and label weekly versus recorded all-time achievements within the existing visual design.
- Restore the Choose File button's file-picker action and expose upload progress/error announcements to assistive technology.
- Upgraded Next.js and `eslint-config-next` to 16.3.1, Python to 3.14, Uvicorn to 0.52.3, and `pip-tools` to 7.6.1.
- Public uploads now use only the bounded UUID streaming protocol and persist parser-observed byte size.
- Agent/contributor work now uses short-lived task branches, issues/PRs, ADRs, and the changelog instead of a long-lived `codex-dev` plus mandatory Obsidian handoffs.
- Intro rendering writes canonical generated files directly to `public/animations`.

### Security

- Apply Alpine's `libuuid` 2.42.3-r1 security update in the existing parser runtime, preserving the pinned Python/Alpine base, Python lockfiles and unsuppressed image scan gate.
- Replace the shared-secret admin login and header/body bypasses with password plus MFA, server-side session checks, database-backed throttling, exact-origin mutation checks and immediate session revocation. Deployment requires owner configuration and enrollment before admin access is available.
- Bound parser transport, archive metadata and physical lines; retain worker capacity and temporary files until cancelled work actually exits. ZIP members support stored/deflate compression only.
- Remove unused installer tools from runtime images and update vulnerable transitive npm dependencies. The follow-up parser image replaces the affected Debian base; the original findings and rollout implications remain documented.
- Removed the unauthenticated upload-row listing and query-string admin import endpoint.
- Removed arbitrary parser filesystem access and disabled legacy multipart/debug/stream routes by default.
- Sanitized untrusted Slack pull-request text and public upload/parser errors.
- Added compressed-size enforcement to every upload path and removed the public fallback that bypassed modern archive controls.
- Isolated streamed-upload temp files behind server-generated names and made external HTML entity decoding single-pass.

### Removed

- Duplicate generated intro media, unused UI/helpers/constants/dependencies, stale tooling scripts, and obsolete project-vault/status documents.
- Public imported agent-chat transcripts and the stale GitHub wiki workflow.

### Upgrade notes and known limitations

- The product package is 0.1.1. Parser provenance remains independently versioned at 1.1.1 with metric schema 1 and the canonical-v1 profile; this release does not relabel stored parser results.
- The legacy shared-secret administrator flow and bypasses were removed. Existing admin cookies and callers must use the password/MFA account flow; follow the [administrator setup and recovery guide](docs/operations/admin-access.md).
- Public uploads use the bounded UUID streaming protocol. Legacy multipart/debug/stream parser routes remain disabled by default. Interrupted uploads require reupload; there is no newly added durable background upload service.
- Upgrades from the old snapshot include the committed database migrations, private authentication tables, and parser provenance fields. Follow the [Railway migration and rollout runbook](docs/operations/railway.md), preserve a verified backup, and inspect the target migration ledger. This release updates version metadata and the changelog; it adds no new migration, parser change, or analytics change beyond current main.
- Parser correctness changes apply to newly parsed uploads. Historical report values are not automatically recalculated, and reuploading an identical file returns its existing completed report. Historical corrections require separately reviewed maintainer recovery or reprocessing with the original log and a verified backup; this release adds no automatic correction workflow.
- Full representative UwU parity remains unproven ([issue 73](https://github.com/CRSD-Lau/Pizza-Logs/issues/73)). Native scheduled backups and isolated provider recovery remain deferred under the owner's current Hobby-plan decision ([issue 74](https://github.com/CRSD-Lau/Pizza-Logs/issues/74)). Publishing this snapshot does not close either issue or establish enterprise recovery targets.

## [0.1.0] - 2026-04-26

### Added

- First public release with Skada-aligned combat-log parsing, ICC raid support, player statistics, boss pages, leaderboards, uploads, and Railway deployment.

[Unreleased]: https://github.com/CRSD-Lau/Pizza-Logs/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/CRSD-Lau/Pizza-Logs/releases/tag/v1.0.0
[0.1.1]: https://github.com/CRSD-Lau/Pizza-Logs/releases/tag/v0.1.1
[0.1.0]: https://github.com/CRSD-Lau/Pizza-Logs/releases/tag/v0.1.0
