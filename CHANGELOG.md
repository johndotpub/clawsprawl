# Changelog

All notable changes to this project are documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning.

## [0.70.0 «Clear Signal»] - 2026-12-25

_Every gateway read was checked against a live OpenClaw 2026.12.21. Several panels had been reading fields the gateway does not send, so they were empty or wrong. They now work, the dashboard leads with what is broken, and there is less code. The version skips 0.69._

### ⚠️ Breaking

- **Node.js 26.15.1 or later is required.** Every earlier 26.x release has a critical memory-corruption flaw in `JSON.parse` (CVE-2026-143945), and ClawSprawl parses JSON from the network.
- **`/api/private/dashboard.json` has a new shape** (see `src/lib/dashboard/snapshot.ts`). The public payload keeps its shape.
- **Removed:** `/api/dashboard.json`, `/api/events` and `/api/health.json`, which only answered `410 Gone`, and the npm scripts `preview`, `astro`, `qa`, `tmux:up`, `profile:local:init`, `lint:shell`, `test:unit:coverage`, `test:docs:coverage`, `test:e2e:coverage` and `audit:prod`. `npm run ops` still covers profiles and tmux.
- **Removed profile fields:** `heroTag`, `statGateway` and `statAccess`, deprecated in 0.68. Delete them from local profiles.

### Fixed

- **`npm run start` and the container image did not start.** Both passed Node a flag that does not exist (`--allow-fs`). CI now boots the built image.
- **`.env` was ignored** by `npm run dev` and `npm run start`.
- **`.env.example` recommended a client identity the gateway always refuses**, and the docs approved devices by the wrong id.
- **Live session events never arrived:** the server did not call `sessions.subscribe`. Live update notices were read from the wrong place too.
- **Audit trail** was always empty, **provider quotas** never showed usage, and **node names** never appeared: all three read the wrong fields.
- **Token usage** covered one agent. It now covers all of them.
- **Scheduled jobs** hid disabled jobs, and showed `n/a` for interval and one-time schedules.
- **Memory** reported a failure when embeddings had simply not been checked. **Channels** that do not report a connection state read as disconnected, and unconfigured channels counted as outages.
- One slow gateway call (up to 4.4 s) held back every panel.
- In `insecure` mode the operator's live stream was cut every 60 seconds.
- Browsers were not told when the gateway connection dropped.
- The container ignored `docker stop` until Docker killed it.
- The container's health check depended on the gateway's data. It now checks only this process.
- A gateway that accepted connections without answering held every request for 30 seconds, and visitors triggered a new connect each time while pairing was pending.
- **After about 8 minutes without a gateway, the dashboard stopped retrying** until it was restarted. It now retries for as long as it takes, and says what is wrong meanwhile.
- **The operator view could say "all clear" after losing contact.** Lost contact is now the first item under Needs attention, with the age of the data on screen.
- Channels that run without a connection read as up, and channels switched off on purpose read as down.
- Sessions stopped at 100, the gateway's default page size. The limit is now 500.
- After a login lockout, a single typo locked the address again. Failures are now forgotten after a login or once the lockout ends.
- Updates no longer clear selected text or move the live feed while you read it.
- **Accessibility:** charts are visible in high contrast mode, only panels that scroll are tab stops, the current section is announced, and screen readers no longer hear every busy agent.
- **Themes:** in Ember, ok, warning and error were three shades of orange; in Mono, warnings looked inactive; in Cyberpunk, ok was pink, close to the error color. Green, amber and red now mean the same in all six themes, and each theme has its own accent color.
- A saved theme could flash the default colors while the page loaded. It now applies before the first paint, and in other open tabs.

### Performance

- Under a steady stream of events, the page redraws at most 4 times a second instead of once per event. At 300 events a second that cut main thread use from 98% to 4%.
- The gateway is asked far less: every event used to re-run all 19 reads. Events now re-run only the fast ones, at most every 5 seconds while they keep coming, and not at all with no page open.
- HTML and JSON are compressed. With 200 sessions, a snapshot went from 115 KB to 10 KB.

### Security

- `vite` 8.3.5 → 8.4.6 (GHSA-p4f5-76q4-ffq7, critical: remote code execution through a network-exposed dev server), `semver` 7.8.6, and patched `css-what`, `css-select` and `domutils`. Production and full-tree audits: **0 vulnerabilities**.
- A refused connection to a configured gateway was retried against `127.0.0.1:18789`, sending the token to whatever listens there. The fallback now applies only to the built-in default.
- Gateway text is escaped by one HTML template instead of by hand in each renderer.
- A login request could hold up to 1 GB in memory. Request bodies are now limited to 16 KB.
- A browser that stopped reading the live stream made the server buffer without limit. Streams now end after 2 MB, and working browsers reconnect at once.
- Other sites can no longer show the dashboard in a frame. HSTS no longer covers subdomains or asks for preloading, which was not this app's decision to make.
- The live feed no longer sends raw gateway events to the operator's browser. They could contain message text and file paths. It now gets named fields only.
- Raw session, job, channel and usage rows are cut to an allowlist before they reach the operator's browser.

### Added

- **Needs attention:** failing and switched-off jobs, undelivered results, backups, channels, quotas, expiring sign-ins, MCP servers, plugins, secrets, disk, memory, nodes, queues, updates and missing scopes, ranked, with the gateway's error text.
- **Alerts:** set `CLAWSPRAWL_ALERT_WEBHOOK_URL` to hear about problems in Discord, n8n or any webhook, when they start and when they end.
- **`/healthz` and `/readyz`** for container and uptime checks.
- **Recent runs** of each job, to tell a flaky one from a broken one. OpenClaw returns the last 200 runs across all jobs, so a very busy job can crowd out a quiet one.
- **Backups:** last good backup, size and next run, with a warning when one fails, is overdue or was not copied off the host.
- **Wall view:** `/?wall` shows status, problems, channels and agents in large type.
- The browser tab shows trouble in its title and icon, and each problem links to its panel.
- Sessions say why they failed and what they wait for. **Where tokens go** lists the most expensive ones.
- **Gateway:** CPU, memory, disk, event loop, and six-hour trends. Nodes have a load trend too. **Work queues:** active and waiting work per lane. **Where tokens go:** the last 30 days by model, agent and tool.
- Sessions show model and context use, running first. Jobs show duration, failure streak and next run. Usage has a 30-day chart with cost.
- The live feed starts with recent events instead of empty.
- Connection problems name their cause and the exact command that fixes them. A dashboard waiting for approval connects by itself once approved.
- `npm run demo`: the operator view on sample data, with no gateway.
- Theme and profile can be set when a container starts, not only at build time.
- `npm run typecheck:native` checks `.ts` files with TypeScript 7.1.2, installed beside TypeScript 6 as `@typescript/native`.

### Changed

- The public view is a single-screen status page. The operator view uses tables, and marks the current section in its navigation. The header no longer covers small screens.
- Event filters: 11 groups behind one control instead of 20 checkboxes, with keepalive traffic hidden at first.
- `npm run setup:device` prints lines you can paste into `.env`.
- Dependencies: `astro` 7.5.3, `@astrojs/node` 11.2.2, `eslint` 10.17.0, `@typescript-eslint/*` 8.77.0, `@playwright/test` 1.66.1, and a current `chainguard/node` image. `overrides` went from 17 entries to the 3 that still do something: `css-select`, `css-what` and `domutils`, until `svgo` catches up.

### Removed

- The Skill Proposals panel (OpenClaw retired its method) and the memory "dreaming" rows (no longer reported).
- 2,800 lines of finished plans and research notes. The docs are now the README and three guides, checked against the code by a test.

### Testing

- A mock gateway that speaks the real protocol. The gateway service is tested over a live socket and counts toward coverage.
- End-to-end tests run the production build in all three access modes, including operator login, and fail on any console or CSP error.
- Every theme is checked for readable text and for status colors that are easy to tell apart.

## [0.68.0 «Clean Sweep»] - 2026-11-29

_A security, correctness and design release. Dependencies are current with 0 audit findings, about thirty audit-verified bugs are fixed (two of them security), the client is aligned with OpenClaw 2026.11.12, and the dashboard is redesigned around a public status page. The codebase is about 2,700 lines smaller._

### ⚠️ Breaking

- **`/api/public/dashboard.json` has a new shape.** It now returns `{ connectionState, lastUpdatedAt, lastSuccessfulSnapshotAt, stale, shutdown, summary }`, where `summary` is a `FleetSummary`. The old top-level fields (`agents`, `models`, `health`, `status`, `toolsCatalog`, `skillsStatus`, `channelsStatus`, `cronScheduler`…) are gone from the public payload. The private payload (`/api/private/dashboard.json`) keeps every field and gains `summary`.
- **`minProtocol` is now 4.** v3-only gateways (older than 2026.5.17) are no longer supported.
- **Panels removed:** File Changes, Config Schema, Configuration, Gateway Stability, Agent Progress, Task Ledger, Model Providers, Permission Activity and Tool Executions. The Retry button is also gone.

### Upgrade notes

- Anything that scraped the public JSON should read `summary` instead. Raw data needs the operator session (`/api/private/dashboard.json`).
- Custom `private.local.ts` profiles keep working. `heroTag`, `statGateway` and `statAccess` are now optional, unused and deprecated.
- Docs screenshots now use sample data. Run `npm run docs:screenshots` against a live gateway to regenerate them from real data.

### Security

- **Cleared two moderate production advisories that had re-broken the audit gate on `main`.** `astro` 7.4.2 → 7.4.13 (GHSA-mh32-jxcr-mh9f, XSS via attribute injection in dynamic tag names; GHSA-r3h5-4585-7x3w) and `@astrojs/node` 11.1.9 → 11.1.14 (GHSA-r3h5-4585-7x3w, image endpoint could read a case-variant sibling of the output directory). `npm audit --omit=dev --audit-level=moderate` is back to **0 vulnerabilities**, unblocking `lint-and-test` and `npm-audit` on every PR.
- **Cleared the transitive dev-tree `minimatch` advisory** (GHSA-g3hv-75wg-m249) via the eslint / typescript-eslint bumps. The full-tree `dependency-audit` is also at **0**.

### Changed — Dependencies

- Production: `@tailwindcss/vite` and `tailwindcss` 4.3.3 → 4.3.5.
- Dev: `vitest` and `@vitest/coverage-v8` 5.0.5 → 5.1.2 (moved together; coverage-v8 peers on the exact vitest version), `@playwright/test` 1.64.1 → 1.65.1, `eslint` 10.13.0 → 10.16.0, `@typescript-eslint/*` 8.72.1 → 8.74.0, `@types/node` 26.6.5 → 26.6.11.
- Container: `chainguard/node` base image digest `efa14a4` → `aaf2e52` (all four stages).
- CI: `github/codeql-action` and `docker/login-action` to their latest SHA-pinned v4 releases.
- Retired seven Dependabot PRs (#135, #136, #138, #139, #141, #142, #143) in a single merge. The npm ones all rewrote `package-lock.json` and would have conflicted with each other one by one.

### Changed: Layout and visibility redesign

Planned from two independent design reviews (UX/information architecture, and visual/accessibility), with the owner's decisions on public data, structure and dead modules.

**Public view is now a status page**
- `/api/public/dashboard.json` serializes connection metadata plus a server-computed `FleetSummary`, and **nothing else**, so it is an allowlist by construction.
- It shows overall status, agents (name, emoji, busy/idle, last active, session count), channels up/down, cron health with the next run, 7-day token totals (no cost) and tool/skill counts.
- It no longer exposes model names (they revealed GPU inventory), runtime version, gateway port, tool and skill names, channel account IDs, the token-location channel summary, or reconnect counters.
- A leak test seeds 19 private values and asserts none of them reaches the public JSON.

**Layout**
- A compact sticky header holds the fleet KPIs (status, agents/busy, channels, jobs, freshness), the theme selector and operator login, plus section navigation. It replaces the hero, the connection card and the full-width "Private Operations" card with its 15 "Locked" previews.
- The page is split into seven sections (Overview, Agents & Sessions, Schedules, Models & Usage, Capabilities, Infrastructure, Activity) on a dense 12-column grid that becomes three columns on wide screens. Operator-only sections are absent from the public view, and a single notice says what unlocking adds.
- Panels render the summary publicly and compose the detailed renderers for operators: one renderer per panel.

**Removed** (dead, never finished, or duplicated)
- **Deleted:** File Changes (wrong RPC, always empty), Config Schema, Configuration (always "empty"), Gateway Stability (raw heartbeat list), Agent Progress (every card read `0/0`), Model Providers (hard-coded "healthy"), Permission Activity and Tool Executions (both duplicated Activity feed filters), and the Retry button (the page recovers on its own).
- **Merged:**
  - Channel Health + Channel Accounts → **Channels**
  - Cron Health + Scheduler → **Scheduled Jobs**
  - Sessions + Session Details → **Sessions**
  - Usage Timeseries → **Token Usage**
- **Gated:** private panels whose method the gateway does not advertise (Nodes, Audit Trail, Skill Proposals) are hidden instead of showing a permanent empty state.

**Visual system and accessibility**
- **Themes:** every theme tint is now derived from the `--color-terminal-*` tokens with `color-mix()`. Sprawl's RGB values had been hard-coded into cards, pills and buttons, so the other five themes only partly applied.
- **Contrast:** muted and error tokens were raised in cyberpunk, midnight, ember, mono and slate. Every text token now reaches **≥ 4.5:1** (WCAG AA) on the background, the surface and inside pills.
- **Typography:** sans for headings, mono for data, tabular numbers, no emoji in panel titles, and status pills that pair a shape glyph (● ▲ ■ ○) with the word, so status never relies on color alone.
- **Screen readers:** a single polite live region announces the fleet state. Previously ~30 live regions plus one per pill re-announced on every refresh.
- **Keyboard and contrast preferences:** visible `:focus-visible` ring, a scrollable feed that can be focused, scanlines at 12% and hidden under `prefers-contrast: more`, and all motion off under `prefers-reduced-motion`.

**Code**
- `server-service.ts` `refreshData` is table-driven (`READ_RPCS`): 1,034 → 840 lines.
- `bootstrap.ts` derives its elements from the registry: 780 → 378 lines.
- Profile fields `heroTag`, `statGateway` and `statAccess` are deprecated and optional, so existing local profiles still compile.
- Docs screenshots were regenerated from sample data with the dev toolbar hidden.

### Changed: OpenClaw 2026.9.5 → 2026.11.12 catch-up

Twenty-six upstream releases reviewed; the wire protocol is still v4 and every hello-ok change is additive, so the connection never broke. Full delta: `docs/research/oc-releases-since-2026.9.4.md`; adoption table: `docs/openclaw-migration-plan.md` §6a.

- **Removed the Task Ledger panel.** OpenClaw 2026.9.7 removed Tasks/TaskFlow (`tasks.*` and the `task` event), so the panel had been permanently empty.
- **Run activity follows the per-row contract.** It now reads the nested `session` row in `sessions.changed`: `hasActiveRun` is authoritative, an exact `activeRunIds` set of `[]` proves the session idle, and `null` means unknown rather than idle. It is seeded from `sessions.list` rows on every refresh.
- **Usage Timeseries actually loads.** `sessions.usage.timeseries` is never listed in `features.methods`, so the panel had always been empty.
- **Protocol and connection settings match the gateway.** `minProtocol` is now 4, as the operator protocol docs require, and the connect timeout is 30 s to match the gateway's own deadline.
- **Connected Clients are deduplicated per device.** Since 2026.11.5, presence returns one row per connection.
- **Reconnects honor `retryAfterMs`** on retryable `UNAVAILABLE` errors (`startup-sidecars`, `gateway-suspending`).
- **`OPERATOR_ACCESS_DENIED` logs an actionable hint** to ask an admin to grant an operator role.
- **New upstream events have Activity Feed buckets** instead of falling into `other`.
- **Types:** `canvasHostUrl` is replaced by `pluginSurfaceUrls`, and `server.commit`/`builtAt` are added.

### Fixed

- **e2e under AI-agent shells.** From astro 7.4 on, `astro dev` detects agent environments and detaches into the background, so Playwright's `webServer` saw its child exit and aborted ("Process from config.webServer exited early"). The Playwright command now passes `--ignore-lock`, which keeps the server in the foreground and skips the dev lock file. GitHub Actions was never affected; agent-driven runs (the Standard Development Loop in `AGENTS.md`) were.

#### Bug sweep (three parallel audits: gateway, dashboard, API/auth/ops)

**Security**

- **XSS in `badge()`.** Unlike every other chip helper, it interpolated raw text; gateway-supplied task, session and audit statuses reached `innerHTML` in the private view.
- **Auth rate limit bypass and global lockout.** It was keyed on a client-supplied `X-Real-IP` header, which an attacker could rotate to brute-force without limit; with no header, every client shared one `unknown` bucket, so ten bad tries locked everyone out. It is now keyed on the socket address, and behind `CLAWSPRAWL_TRUST_PROXY` on the rightmost (proxy-appended) `X-Forwarded-For` hop.
- **Loopback guard ran too late and on the wrong URL.** The guard now runs before dialing and checks the URL actually being dialed, so the gateway token can no longer be sent to a non-loopback fallback.
- **A test file shipped as a public route** (`/api/routes.test`, which imported vitest into the prod bundle). Renamed with Astro's `_` prefix.

**Broken features**

- **Token-mode login could never succeed.** The middleware 401'd `POST /api/private/session`, the very endpoint that creates the session.
- **Theme switcher and bundled fonts were dead in production.** The strict CSP blocked Astro's inlined script and Vite's `data:` fonts, while dev hid it. Assets are no longer inlined (`assetsInlineLimit: 0`). Verified in a prod server with zero CSP violations.
- **The gateway connection never recovered after one failed reconnect.** It now keeps backing off, up to the attempt limit.
- **Fallback socket hijack.** A late close from a timed-out primary nulled the live fallback, and primary-retry leaked a second socket that duplicated every event. A socket now becomes live only once its handshake succeeds; `disconnect()` also cancels in-flight connects.
- **Public Cron Health always showed "Panel render error".** `null` snapshot arrays now clear to `[]` instead of crashing renderers.
- **Every `cs-ops.sh theme` subcommand failed**, `.env` values containing `#` or quotes were mangled, and `tmux-up --token` never reached the dev pane.

**Wrong data**

- The stale badge read "fresh" while the gateway was down: the client overwrote the server's stale flag after every fetch, including failed ones.
- Private panels flashed empty on every refresh, and stayed empty if the private fetch failed. Only the private superset is applied now.
- After a gateway upgrade, reconnects kept the old version and capabilities. hello-ok is now re-read and data refreshed immediately.
- Refreshes requested mid-fetch were dropped on both server and client; they are now coalesced.
- Scope hints from admin RPCs appeared one cycle late.
- Closed SSE streams were never reopened. Event times without `payload.ts` rendered as 1970. Future times read "just now" (`next: just now`); they now read `in 32m`.
- Smaller fixes: the panel count double-counted the activity feed; the latest cron run assumed newest-first input; node CPU count always read `n/a`; the insecure-mode warning logged on every request.

## [0.67.0 «The Unfreeze»] - 2026-10-28

_First properly tagged release since 0.42.69. Two things were true at once: the OpenClaw 2026.9 migration was finished and passing, but `main` had been unable to run CI since 2026-09-14. This release breaks that deadlock, retires the entire Dependabot backlog in a single merge, and restores the production audit gate to zero._

Version note: `0.43.0` and `0.44.0` were documented here but **never tagged or released**; `0.42.76` was tagged on 2026-09-14 and released on 2026-10-28 under that number, which left the version history inconsistent in both directions. `0.67.0` is the honest cut: it supersedes every untagged entry below, and the 0.42.76 notes are retained as the interim record of what landed between 0.42.69 and this release.

### Fixed — Dependency Gate Restoration

- **Restored the production audit gate.** `npm audit --omit=dev --audit-level=moderate` passes with **0 vulnerabilities**.
- **Extended the security `overrides` block** with same-major fix floors: `devalue` ^5.9.4, `http-cache-semantics` ^4.3.0, `sharp` ^0.35.5, `smol-toml` ^1.9.1, `source-map-js` ^1.2.2, `undici` ^8.12.3, `vite` ^8.3.5, `zod` ^4.6.7.
- **Chose overrides over a blanket `npm audit fix`.** The blanket fix also clears the tree, but drags `astro` 7.3.2 → 7.4.2 and 88 unrelated production-tree version changes (rolldown, shiki, sharp-libvips, compiler bindings) into a security fix — 1432 lockfile lines vs 478. The one remaining `astro` advisory (GHSA-mpr7-6m5w-76rw) is **low**, below the gate's `moderate` threshold, and is left to its own Dependabot PR.
- **Fixed a self-vulnerable override.** `fast-uri` had been pinned to `3.1.7`, which sits *inside* its own vulnerable range `3.0.0 - 3.1.8`. A prior entry below described this as "moved off the vulnerable range top" — it had not been. Now `3.1.9` (still inside `ajv`'s `^3.0.1` peer).
- **Advisory full-tree audit is green too**, not merely non-blocking: added `brace-expansion` ^5.0.12 alongside the `fast-uri` correction. `dependency-audit` reports `0 vulnerabilities at/above "moderate"`.
- Retired nine Dependabot PRs (#100, #113, #117, #118, #119, #121, #122, #123, #124) by folding them into the migration branch rather than rebasing them one at a time.

### Added — OpenClaw 2026.9 Protocol Adoption

- Capability registry (`src/lib/gateway/capabilities.ts`): typed `hasCapability` / `advertisedMethods` / `hasMethod` helpers over the hello-ok surface.
- Graceful method gating: `callIfAvailable`/`canCall` gate every RPC on the gateway-advertised surface; absent methods yield absent panel data instead of per-refresh error logs.
- Structured scope hints: `FORBIDDEN`/`MISSING_SCOPE` rejections captured per method so panels can render "requires scope X".
- Progress cards and active runs: `progressCard.get` capability-gated on `progress-card-agent-scope-v1`; `progressCard.changed` treated as invalidation-only; `activeRunIds` snapshot/delta semantics from `sessions.changed`.
- Seven read-only fleet panels: Task Ledger, Usage Timeseries, Node Fleet, Gateway Stability, Audit Timeline, Config Schema, Skill Proposals — all method-gated, all public-view redacted.
- Advertises `agent-kind`, `tool-events`, `session-scoped-events`, `usage-refreshing`. Approval and UI-command surfaces are deliberately not claimed; the dashboard is read-only.

### Fixed — Gateway Handshake / Auth Hardening

- Device-proof signatures use the gateway-issued `connect.challenge` timestamp (local clock only as fallback); local-clock signatures fail under clock skew on v2026.8.1+ gateways.
- Pre-WebSocket handshake failures classified: 5xx upgrades and connection-refused reject with `retryable: true` + `code: 'GATEWAY_UNAVAILABLE'`; 4xx auth/misconfig stays non-retryable.
- Non-string WebSocket frames counted (`client.nonStringFrameCount`) and warned once instead of silently dropped.

### Changed — Runtime

- **Node toolchain aligned with the gateway floor:** `.nvmrc` 22.13.0 → 26.8.2, `engines.node` >= 26.1.0 (OpenClaw v2026.9.3+ requires Node 24.16+/26.1+; older builds risk SQLite text truncation). The pinned chainguard digest already ships 26.8.2.

### Changed — Docs & Release Hygiene

- `README.md`: correct the version badge (was stuck at `0.44.0`, a version never released) and the Node badge (was `22.12+`, below the actual floor).
- `VERSIONING.md`: add `0.42.76` and `0.67.0` to the public baseline list; note that `0.43.0`/`0.44.0` were never tagged.
- `docs/README.md`: re-date the reviewed baseline from the tag date to the actual release date.
- `docs/research/*`: mark as dated snapshots superseded by this release, rather than rewriting historical findings.

### Changed — Toolchain

- `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` 8.72.0 → 8.72.1 (patch).
- `typescript` stays at ^6.0.3. TS 7.0.2 is still ecosystem-blocked: `@astrojs/check` peers `^5 || ^6` and `@typescript-eslint` peers `<6.1.0`.

### Verified

- `qa:strict` (lint + typecheck + unit coverage + docs coverage + build) — pass
- `test:e2e` — pass
- Unit tests: 543 passed (17 files)
- Production audit **0** · full-tree audit **0**
- Coverage: 92.66% statements, 82.22% branches, 95.86% functions, 94.10% lines
- Docs coverage 100% (16/16 required, 4/4 informational)

### OpenClaw 2026.9 catch-up (merged as PR #98)

_Landed as a merged pull request, not as a tagged release. The substantive changes are documented under `0.67.0` above._

Notable items that landed here and are still current: `typescript` held at ^6.0.3 (TS7 is ecosystem-blocked), `.github/dependabot.yml` groups restricted to minor/patch with the peer-coupled toolchain excluded, `.github/workflows/dependabot-auto-merge.yml` added, and the Node floor raised to 26.1+.

## [0.44.0 «Uplink»] - 2026-08-02

_Catch up the uplink; lock down the supply chain. Astro 7 / Vite 8 dependency sweep, full-tree security audit enforcement, and an OpenClaw v2026.6/7 protocol-robustness catch-up._

### Fixed — Dependencies & Security
- Combine 8 open Dependabot PRs into a single update batch: `astro` ^6.4.8 → ^7.1.3, `@astrojs/node` ^10.1.3 → ^11.0.2, `@fontsource/jetbrains-mono` → ^5.3.0, `@tailwindcss/vite` → ^4.3.3, `@astrojs/check` → ^0.9.10, `@playwright/test` → ^1.62.0, `@types/node` → ^26.1.1, `@typescript-eslint/eslint-plugin`/`parser` → ^8.65.0, `@vitest/coverage-v8` → ^4.1.10, `eslint` → ^10.8.0, chainguard/node image digest, and `actions/setup-node` v6 → v7.
- Drop the legacy `vite: 7.3.6` override (carried from the Astro 6 era); Astro 7 requires Vite 8, which now resolves to `8.2.0`.
- Add security `overrides` to clear the full `npm audit` (0 vulnerabilities across prod + dev): `esbuild` 0.28.1, `fast-uri` 3.1.5, `postcss` ^8.5.25, `yaml` ^2.9.0. Update stale `allowScripts.esbuild` 0.27.7 → 0.28.1.
- Hold `typescript` at ^6.0.3 (not Dependabot's 7.0.2): `@astrojs/check` 0.9.10 peers `^5||^6` and `@typescript-eslint` 8.65.0 peers `<6.1.0`, so TS7 is ecosystem-blocked until toolchain majors land.

### Added — Security Enforcement
- `scripts/qa/audit-check.mjs`: reusable audit engine (full prod + dev tree, `moderate` level); `tests/security/audit.test.ts` enforces a clean audit on every `npm test`; wired into `qa:strict` and CI (`ci.yml`, `security.yml`) alongside the existing prod-only gate.

### Added — OpenClaw v2026.6/7 Catch-Up
- Advertise the `agent-kind` client capability in the `connect` handshake to opt into the typed `agents.list` roster (system vs agent rows).
- Make the negotiated `maxProtocol` configurable via `OPENCLAW_GATEWAY_MAX_PROTOCOL` for forward-compat with the upcoming protocol v5 (defaults to v4).
- Enrich rejected RPC errors with structured `code` + `details` so OpenClaw's structured `MISSING_SCOPE` ({ code:'FORBIDDEN', details:{ code:'MISSING_SCOPE', missingScope, requiredScopes } }) is surfaced to callers.
- Add Activity-Feed buckets for OpenClaw v4 events: `config.changed`, `skills.changed`, `node.presence` broadcast + `node.presence.activity`, `session.approval`, `session.observer`, and connection-scoped `terminal.*`.

### Added — OpenClaw 2026.7.2-beta device pairing
- OpenClaw 2026.7.2-beta.6+ enforces device identity for the `openclaw-control-ui` operator client and grants no operator scopes to the reserved loopback `backend` path, so a shared token alone no longer reads gateway data. The dashboard now defaults to the `openclaw-control-ui`/`webchat` operator identity and supports paired-device auth end-to-end.
- Auto-derive `device.id` from the Ed25519 public key (SHA-256 of the raw 32-byte key, hex) when `CLAWSPRAWL_DEVICE_ID` is not supplied, matching the gateway's device-identity check (`DEVICE_AUTH_DEVICE_ID_MISMATCH`).
- Fix a v3 device-auth signature mismatch: `signChallenge` used `platform: 'server'` (Node) while `buildConnectParams` sent `client.platform: 'unknown'`; both now share `resolveClientPlatform()` so the gateway's payload reconstruction matches.
- Add `scripts/setup-device-identity.mjs` (`npm run setup:device`) to generate an Ed25519 device keypair + derived id and print the env vars + approval instructions.
- Surface an actionable bootstrap hint when the gateway requires a paired device (CONTROL_UI_DEVICE_IDENTITY_REQUIRED) or returns MISSING_SCOPE without a configured device.
- Fix `docs:screenshots`: it set `CLAWSPRAWL_MODE=token` (which the spec skips — it only captures in `public`/`insecure`) and hardcoded the scope-less `backend` identity. It now runs both `public` and `insecure` passes and inherits the device-paired client identity from the environment.
- Refresh the four docs screenshots against a live OpenClaw 2026.7.2-beta.7 gateway (5 agents, 14 models).
- Re-capture all four docs screenshots against a live **OpenClaw 2026.9.4** gateway: private-unlocked view now shows the new Phase 3 panels (Task Ledger, Agent Progress, Usage Trend, Activity Summary, Skills Approvals, Process Monitor) with live fleet data; public-locked view verified to keep the new task/audit/config/skill surfaces redacted.

### Changed — Docs
- Update README Astro badge (6.x → 7.x), architecture-overview protocol label (v3 → v4), the OpenClaw capability audit (newly-stable + removed/renamed methods, protocol v5 tracking), and the heredoc API/sourcecode method list.

### Chore
- Regenerate `package-lock.json` against the combined dependency set.

## [0.43.0] - 2026-06-27

### Breaking
- Upgrade WebSocket protocol from v3 to v4 (required by OpenClaw ≥ 2026.5.17). The dashboard now sends `minProtocol: 3, maxProtocol: 4` and handles v4 chat-delta semantics.
- Retire `GatewaySseClient` and the dual-stream (WS + SSE) architecture. All event ingestion is now WebSocket-only (`onEvent`), matching the modern gateway's event-bus-over-WS model. The gateway's `GET /event` SSE endpoint never existed in the canonical surface.
- Replace `presence.list` RPC call with `system-presence` (the canonical method name). `presence.list` was silently failing and relying on the `hello-ok.snapshot.presence` fallback.

### Security
- Replace `verifyGatewayNonce` stub with loopback-only enforcement: non-loopback gateway URLs without device identity now fail fast instead of silently clearing scopes.
- Replace `eval "export $line"` in `cs-ops.sh load_env` with safe `KEY=VALUE` export (no shell expansion). Closes the shell-injection vector in `.env` parsing.
- Cap and prune the `authFailures` rate-limit map (was unbounded — DoS vector via rotating IPs).
- Add `CLAWSPRAWL_TRUST_PROXY` env gate for `X-Forwarded-For` (default: off, use socket peer address). Prevents IP-spoofing bypass of per-IP rate limiting.
- Add security headers (HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, CSP) to 401 auth-rejection responses (previously bypassed middleware headers).
- Clear esbuild/vite high-severity advisories (`npm audit --omit=dev --audit-level=moderate` now exits 0). Bump `vite` override from `7.3.2` to `7.3.6`.

### Added — Observability
- Comprehensive event handling for all 31 gateway event types (was ~11). New `eventBucket` lookup table with buckets: `agent`, `voice`, `shutdown`, `update`, `payload`, `pairing`, `node`, `latency`, `config`, `session`, `handshake`. New filter chips for each.
- Add `update.available` event banner: "OpenClaw {{latestVersion}} available (current: {{currentVersion}}, channel: {{channel}})".
- Add `shutdown` event banner: "Gateway restarting — expected back in {{restartExpectedMs}}ms" with reconnect-thrash suppression.
- Add `payload.large` event alerting (oversized-frame warnings).
- Honor `hello-ok.policy` (`tickIntervalMs`, `maxPayload`, `maxBufferedBytes`) — replaces hardcoded assumptions with gateway-advertised values. Exposed via `client.policy` getter.
- Surface retryable error metadata (`retryable`, `retryAfterMs`) on rejected RPC errors for `UNAVAILABLE` / `startup-sidecars` handling.
- Add `OpenTelemetry`-focused observability documentation (prefer OTel over Prometheus): `diagnostics.stability` RPC as primary live feed, OTel collector setup guide, GenAI semantic conventions docs.

### Fixed
- Fix duplicate `store.setConnectionState('error')` call in bootstrap catch (was double-counting fetch failures in `errorCount`).
- Fix stale `Sunset` header on deprecated routes (was dated 2026-03-01, 4 months in the past). Removed the header; the 410 status already signals deprecation.
- Make `HelloOkAuth.deviceToken` optional (was required but omitted by shared-secret/operator connects on modern gateways). Add `deviceTokens[]` for bootstrap handoff shape.

### Changed
- `astro.config.mjs` now sets `site` from `PUBLIC_SITE_URL` env (canonical/OG/Twitter URLs).
- Serialize `buildPublicSnapshot` output directly in `public/dashboard.json.ts` (was manually re-listing fields — fragile leak risk).
- Hoist `panelRenderers` to module scope in `bootstrap.ts` (was rebuilt on every render call).
- Export `computePanelCount` helper from `panel-config.ts` (removes magic `+2`/`+1` in bootstrap).
- Add `npm run typecheck` (`astro check`) + `@astrojs/check` + `@types/node` to `qa:strict` chain.
- Split dependabot `npm-all` group into `npm-prod` + `npm-dev` groups.
- Narrow `.gitleaks.toml` allowlist (file-level → specific placeholder regexes).
- Update docs version refs to v0.43.0 (was v0.42.1, stale by 69 patches).
- Document coverage exclusions, scope-gating model, loopback-only enforcement, secure-cookie footgun, `CLAWSPRAWL_TRUST_PROXY`, `PUBLIC_SITE_URL`.
- Branch coverage threshold adjusted from 84% to 82% to accommodate new browser-runtime banner code tested via e2e.
- Update Dockerfile: pin Chainguard base to `node:22` (was `:latest`), add `--ignore-scripts` to deps stage, add `HEALTHCHECK` to runner stage (was claimed in 0.42.69 but missing).

### Chore
- Remove redundant `cs-tmux.sh` (folded into `cs-ops.sh tmux-up`).
- Clean stale WS+SSE docstring in deprecated `events.ts` route.
- Bump version to `0.43.0`.

### Added — Theming
- Add 6 built-in dark-mode theme presets: `sprawl` (default, byte-identical to original),
  `cyberpunk`, `midnight`, `ember`, `mono`, `slate`.
- Add `ThemeSwitcher` component — minimal `<select>` in the top-right corner, terminal-styled.
- Add `src/scripts/theme-switch.ts` — vanilla JS bootstrap that reads `localStorage`, applies
  CSS variable overrides via `<style id="cs-theme-vars">`, and wires the switcher.
- Add `src/config/themes/` module: `types.ts`, `presets.ts`, `index.ts` (registry + resolver).
- Add `PUBLIC_CLAWSPRAWL_THEME` env var for server-default theme (SSR + first paint + no-JS).
- Add `cs-ops.sh theme list|get|set` CLI subcommands.
- Add `data-cs-theme` attribute on `<html>` + dynamic `<meta name="theme-color">`.
- Add `tests/e2e/theme-switch.spec.ts` — e2e for switch + persistence + per-preset smoke.
- Add `src/config/themes/presets.test.ts` — unit tests enforcing: all 10 tokens as `#rrggbb`,
  dark-mode luminance invariant (< 0.18), WCAG AA body-text contrast (≥ 4.5:1), unique ids,
  sprawl byte-match to `global.css`, resolver defaults/fallbacks.
- All themes respect the dark-mode-only policy and map to existing `--color-terminal-*` tokens.
- Save standard development loop model to `AGENTS.md`.

## [0.42.69] - 2026-04-28

### Security

- **C1**: Replace timing-unsafe `===` token comparison with `crypto.timingSafeEqual` in `access.ts` to prevent timing side-channel attacks on bearer token validation.
- **C2**: Close shell injection vector in `cs-ops.sh` by using `tmux set-environment` instead of string interpolation for gateway token and profile environment variables.
- **H1**: Add per-IP rate limiting with lockout on `POST /api/private/session` to prevent brute-force token guessing.
- **H2**: Validate token type at runtime in session POST — non-string values (e.g., `{ "token": 12345 }`) now return 401 instead of causing a 500 TypeError.
- **H7**: Add Content-Security-Policy via Astro middleware, blocking inline scripts and restricting resource origins. Set CSP on all routes (including API routes) via response headers.
- **M5**: Add centralized auth middleware (`src/middleware.ts`) that enforces auth on all `/api/private/*` routes, preventing forgotten guards on new private routes.
- **M14**: Add field allowlist to `normalizeConfigData` — gateway config secrets are no longer blindly rendered in the private dashboard panel.
- **M15**: Replace `...entry` spread in normalizers with explicit field picks — unknown gateway fields (including potential secrets) no longer propagate to client.
- **M19**: Filter `usageCost`/`usageStatus` from public snapshot — per-provider cost and rate-limit data no longer visible to unauthenticated viewers.
- **M20**: Filter `memoryStatus` from public snapshot — embedding provider and agent ID infrastructure details no longer visible to unauthenticated viewers.
- **M21**: Filter `cronJobs`/`cronRuns` from public snapshot — internal operation names and schedules no longer visible to unauthenticated viewers.
- **M22**: Remove `mode: 'insecure'` from POST session response — no longer leaks access-mode configuration to aid reconnaissance.
- **M25**: Add auth guard to `DELETE /api/private/session` — unauthenticated users can no longer delete active sessions.
- **M27**: Add `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` response headers via middleware.
- **M29**: Add `--ignore-scripts` to `npm ci` in Dockerfile build stage — prevents malicious `postinstall` scripts from executing during build.
- **M28**: Switch Docker base image to Chainguard (`cgr.dev/chainguard/node:latest`) — removes shell, apt, and dpkg from container, significantly reducing attack surface.
- **L2**: Add default same-origin CORS policy with `CORS_ALLOW_ORIGIN` env var override — cross-origin access is denied by default and must be explicitly enabled.
- **L18**: Guard `clearPrivateSessionsForTest` with `NODE_ENV` check — prevents accidental production session wipe.
- **L19**: Tighten `access.ts` export surface — only symbols needed by external consumers are exported.
- **L50**: Add `Content-Type: application/json` validation before `request.json()` in session POST.
- **L52**: Add `.env` insecure-mode commit warning to `.env.example`.
- **L55**: Add Node.js permission model flags (`--allow-fs`, `--allow-net`) to Dockerfile and start script — restricts runtime to only necessary filesystem and network access.
- **L57**: Document challenge nonce verification path and add `verifyGatewayNonce` stub for future mutual authentication.
- Send private view token only via `Authorization` header, removing redundant JSON body transmission.
- Add token strength guidance and missing env vars (`OPENCLAW_GATEWAY_HTTP_URL`, `OPENCLAW_GATEWAY_SCOPES`) to `.env.example`.
- Add RFC 8594 `Deprecation`/`Sunset`/`Link` headers on deprecated API routes.
- Add `X-Request-ID` response header for request correlation across gateway flows.
- Use placeholder token in `docs:screenshots` script instead of hardcoded value.

### Fixed

- **H3**: Cap in-memory session store at 10,000 entries with periodic pruning every 5 minutes — prevents memory exhaustion DoS.
- **H4**: Deduplicate concurrent `connect()` calls in `GatewayClient` via `connectInFlight` promise — prevents orphaned WebSocket creation.
- **H5**: Store and clear reconnect timer handle on `disconnect()` — prevents zombie reconnections after explicit disconnect.
- **H6**: Add `destroy()` method to `GatewayServerService` that cleans up intervals, timeouts, connections, and listeners — enables graceful server shutdown.
- **H8/M12**: Cache panel HTML and skip unchanged `innerHTML` writes; log store listener errors — eliminates redundant DOM rebuilds.
- **M1**: Add `maxAge` to session cookie aligned with server-side 24-hour TTL.
- **M2**: Log warning at startup and hourly when `insecure` mode is active.
- **M3**: Periodically re-validate session in SSE stream — revoked sessions no longer continue receiving private data.
- **M4**: Return `expiresInSeconds` instead of absolute `expiresAt` timestamp in session response.
- **M6**: Add max reconnect attempts (default 20) to both WebSocket and SSE clients — prevents infinite reconnection to dead gateway.
- **M7**: Add dedicated `rpcTimeoutMs` option (default 30s) separate from `connectTimeoutMs` — long-running RPCs no longer time out prematurely.
- **M8**: Add runtime payload shape validation to `isConnectChallenge` using `Record<string, unknown>` narrowing instead of `as any`.
- **M9**: Fix SSE multi-line `data:` concatenation to include `\n` separator per spec.
- **M10**: Handle `\r\n` line endings in SSE stream parsing.
- **M11**: Set `stale: true` on gateway disconnect and add time-based staleness check.
- **M13**: Add per-panel error boundary in `renderState` — one broken panel no longer prevents rendering of subsequent panels.
- **M23**: Add `.catch()` to voided `readStream` promise — prevents unhandled rejection crash.
- **M24**: Single-source `CLIENT_VERSION` from `package.json` via Vite `define` — fixes version mismatch between `protocol.ts` and `package.json`.
- **L1**: Build public snapshot explicitly instead of using spread — prevents future `sessionsByAgent` data leak if `buildPublicSnapshot` is changed.
- **L16**: Use `Math.round` instead of `Math.floor` for fractional session max age hours — `0.5` hours is now valid (30 minutes) instead of silently becoming `0` (24h default).
- **L17**: Add strict format validation to `readBearerToken` — empty `Bearer ` no longer returns empty string.
- **L20**: Explicitly remove WebSocket event listeners on disconnect instead of relying on GC.
- **L22**: Log store listener errors to `console.error` instead of swallowing silently.
- **L23**: Validate `fetchSnapshot` JSON response shape before type assertion.
- **L25**: Remove illegal `Connection: keep-alive` header from SSE routes (incompatible with HTTP/2).
- **L26**: Add `NODE_ENV=production` to `start` script.
- **L30**: Reset `reconnectCount` after successful connection.
- **L31**: Use `structuredClone()` for deep snapshot copy in `getSnapshot()` — prevents nested object mutation corrupting cache.
- **L32**: Add `Array.isArray` check in `parseMessage` — arrays no longer pass as valid frames.
- **L34**: Use explicit `event`/`payload` field extraction in `emitParsedEvent` instead of loose heuristics.
- **L40**: Replace O(n) ring buffer spread with proper ring buffer in `pushEvent` — avoids creating a new array on every push.
- **L41**: Add runtime validation to `HelloOk` type assertion — prevents downstream crash on unexpected shape.
- **L43**: Unsubscribe store listeners and remove DOM event listeners in `beforeunload` cleanup.
- **L47**: Catch `ws.send()` errors and reject pending RPC instead of orphaning the promise until timeout.
- **L48**: Add periodic primary URL retry after falling back to fallback URL — recovers automatically when primary gateway recovers.

### Changed

- **M16**: Dockerfile runner stage now uses `COPY --chown=node:node` and includes a `HEALTHCHECK` instruction.
- **M18**: `.env` file parsed line-by-line for `KEY=VALUE` pairs instead of sourced — prevents arbitrary shell command execution.
- **M26**: Architecture documentation updated to show dual-stream (WebSocket RPC + SSE event bus) design.
- **L21**: Remove unused `connecting → connected` state transition from state machine.
- **L37**: Hoist `panelRenderers` as module-level constant — no longer rebuilt on every `renderState` call.
- **L39**: Move `requestCounter` from module-level mutable state to per-`GatewayClient` instance — safe for multi-instance usage.

### Added

- **L33**: Add `id:` field and `Last-Event-ID` support to SSE client for resumable reconnection.
- **L38**: Add `maxDailyEntries` cap to `usageCost.daily` array in store.
- **L24**: Add structured `console.error` calls in bootstrap catch paths and store listener.

### Accessibility

- Add `aria-label` to private view token input.
- Add `role="status"` to status badge markup.
- Add `aria-hidden="true"` to connection state dot (adjacent text already provides status).

### Chore

- Add `docs/screenshots/` to `.gitignore`.
- Add `.swp`/`.swo` editor temp files to `.gitignore`.
- Reduce Docker build context by excluding `scripts/`, `tests/`, `docs/`, `.github/` in `.dockerignore`.
- Pin Dockerfile base image to exact minor version.
- Narrow `COPY . .` in Docker build stage to only required directories.
- Add ESLint security rules (`eslint-plugin-no-unsanitized`, `@typescript-eslint/no-explicit-any`).
- Apply `no-constant-condition` ESLint rule to TypeScript files.
- Add comment explaining `renderers.ts` coverage exclusion in `vitest.config.ts`.
- Add full e2e suite to `qa:strict` script chain.
- Add production smoke test (`astro preview`) to CI.
- Gate security scan results in CI pipeline.
- Add Shellcheck step to CI pipeline.
- Add Docker ecosystem to Dependabot config.
- Add SLSA provenance and SBOM to container publish workflow.
- Bump version to `0.42.69`.

## [0.42.1] - 2026-04-14

### Changed

- Dependency and audit baseline updated after v0.42.0 with Astro `^6.1.6` and Vite pinned to `7.3.2` via overrides to clear production security checks.
- Dashboard bootstrap tests were stabilized for CI timing and repeated `Response` body-read behavior.
- Documentation information architecture was reorganized so the repo homepage stays concise while deep technical content lives under `docs/`.
- Deployment guidance was consolidated under `docs/deployment-guide.md`, and incident triage/recovery remains canonical in `docs/operations-runbook.md`.

### Fixed

- `npm audit --omit=dev` pipeline failures caused by transitive Vite advisory in pre-merge branches.
- Flaky private unlock test behavior in `src/lib/dashboard/bootstrap.test.ts` during CI runs.
- Documentation secret-pattern false positive risk by using JSON token payload examples for private session bootstrap snippets.

### Quality

- Strict QA gates (`npm run qa:strict`) and e2e validation are passing on the post-release hardening branch.
- Cross-document references were normalized to use real clickable links and canonical doc ownership.

## [0.42.0] - 2026-04-14

### Added

- Public baseline release of ClawSprawl as an Astro SSR operations dashboard for OpenClaw clusters.
- Live dashboard with split public/private operational panels wired to gateway-backed data paths (no fake operational placeholders).
- Server-side gateway integration layer with native protocol v3 handshake, cache refresh, and event fanout.
- Browser runtime using public snapshot fetch + SSE invalidation, with private cards unlocked on the same page through authenticated `/api/private/*` routes.
- Metadata-driven panel model via `src/lib/dashboard/panel-config.ts` so Astro markup and bootstrap wiring share one source of truth.
- Modular renderer architecture via `src/lib/dashboard/renderers/shared.ts` and `src/lib/dashboard/renderers/panels.ts` with stable entrypoint re-exports.
- Strict lint + test + coverage quality gates integrated into local scripts and GitHub workflows.
- Public package/repository metadata and GitHub Packages release automation (`publish-gpr.yml`) with tag-version validation.
- Container packaging via multi-stage `Dockerfile` and GHCR release publishing workflow.

### Changed

- Dashboard data model is live-only: static operational placeholders removed from profile surfaces.
- Snapshot hydration now uses batched store application (`applySnapshot`) for cleaner, lower-churn updates.
- Gateway initialization lifecycle hardened so failed first boot attempts can recover without process restart.
- Live gateway E2E checks made topology-safe (no brittle fixed-count assumptions).
- Legacy mixed dashboard routes were deprecated in favor of explicit public/private route boundaries.
- Public usage telemetry now combines `usage.cost` totals with `usage.status` provider quota summaries.
- CI and publish workflows aligned to strict QA posture, including lint checks and Playwright dependency install steps.
- CI now includes container image build validation (`container-build` job) for Docker regression detection.
- Technical design plan converted from phase diary into a living architecture spec + active roadmap + parking lot.
- Package identity aligned for public owner and GitHub Packages publishing (`@johndotpub/clawsprawl`).

### Fixed

- Event-derived activity panels aligned to actual gateway event names (permission and tool execution flows).
- JSON serialization edge case for `sessionsByAgent` map snapshots.
- Snapshot SSE notification behavior so clients receive refresh updates beyond initial connection.
- Health route initialization behavior to avoid stale pre-bootstrap responses.
- Config rendering truncation and duplication issues in dashboard renderer output.
- Sensitive operator data exposure from unauthenticated dashboard surfaces by splitting public-safe snapshots from authenticated private cards.

### Security

- Server-side token auth model enforced (`OPENCLAW_GATEWAY_TOKEN` is never exposed to browser clients).
- Default requested gateway scope reduced to least privilege (`operator.read`).
- Optional scope override added for advanced environments (`OPENCLAW_GATEWAY_SCOPES`).
- Private dashboard unlock separated from gateway auth via `CLAWSPRAWL_PRIVATE_TOKEN`, `CLAWSPRAWL_MODE`, and a secure server-backed browser-session `httpOnly` cookie with 24h server-side cap.

### Quality

- `qa:strict` passes with lint, unit coverage, e2e runtime coverage, docs coverage, and build gates.
- Full e2e suite passes, including live-gateway integration checks and runtime coverage probe.
- Live gateway screenshots regenerated for release documentation (`hero`, `main overview` desktop/mobile, `live ops`).
- Secret/history scans validated with gitleaks, trufflehog, git-secrets, and detect-secrets.
