# OpenClaw releases after 2026.9.4: wire-surface delta for ClawSprawl

**Prepared:** 2026-11-29 · **Baseline:** OpenClaw v2026.9.4 (what ClawSprawl 0.67.0 targets) · **Window:** v2026.9.5 to v2026.11.12

## How this was sourced (read first)

- **`docs.openclaw.ai` was unreachable from this session.** DNS failed because the host is outside the session's network allowlist. The GitHub API (`gh api`) was also blocked for this repository. To fetch the live docs site, `docs.openclaw.ai` has to be allowed in the session's network settings.
- **What I used instead:** an anonymous shallow clone of `https://github.com/openclaw/openclaw`, which the session's git proxy serves. The docs site is generated from that repo's `docs/` tree: each `CHANGELOG/<ver>.md` carries an `openclaw-docs-mirror-v1` header pointing at `docs/releases/<ver>.md`. I read docs and code at **release tags**, so I could diff the whole contract between `v2026.9.4` and `v2026.11.12`.
- **Citation tags:**
  - `[CONFIRMED-DOC]` means the claim is read from the docs source at a tag. I give the public URL the file renders to (for example `docs/gateway/protocol/handshake.md` renders to https://docs.openclaw.ai/gateway/protocol/handshake), but I did not load the live page.
  - `[CONFIRMED-SRC]` means the claim is read from gateway source at a tag, giving file@tag.
  - `[UNVERIFIED]` means it is inferred and not checked.
- **"First seen" versions** come from bisecting each release tag (`git show <tag>:<file>`). They mark the first tag whose file contains the item, not a changelog line. The user-facing changelogs rarely name wire details.
- **Extracted lists (rebuild with `git show <tag>:<path>`):**
  - The canonical core method table: `src/gateway/methods/core-descriptors.ts`. Each row holds name, scope, "since" minor, and an advertise flag.
  - Advertised events: `GATEWAY_EVENTS`, in `src/gateway/server-methods-list.ts` at 9.4 and in `src/gateway/events.ts` at 11.x.
  - Event scope guards: `src/gateway/server-broadcast-scopes.ts`.
  - Client caps: `GATEWAY_CLIENT_CAPS`, in `packages/gateway-protocol/src/client-info.ts`.
  - Server caps: `GATEWAY_SERVER_CAPS`, in `packages/gateway-protocol/src/server-capabilities.ts`.
  - Hello schema: `packages/gateway-protocol/src/schema/frames.ts` and `snapshot.ts`.
  - Protocol constants: `packages/gateway-protocol/src/version.ts`.

---

## 1. Versions table

Dates are tag commit dates. Every tag below exists on the remote (`git ls-remote --tags`).

| Version | Tag date | Docs page | Headline (from `docs/releases/<v>.md` summary) | Wire-relevant for ClawSprawl? |
|---|---|---|---|---|
| 2026.9.5 | 2026-09-18 | /releases/2026.9.5 | Atomic updates, plugin hot reload, conversation sharing | Adds `recipientProfileId` on event frames (additive); adds the `models.snapshot`, `plugins.changed` and `talk.voice.change` events; adds the `model-catalog-snapshot` and `model-selection-policy` client caps; adds `computer.status`. Keyed `sessions.changed` now carries a nested `session` row (docs). |
| 2026.9.6 | 2026-09-22 | /releases/2026.9.6 | Managed updates, restart recovery, 30-day usage | **New scope `operator.sessions.read`** (implied by `operator.read`). Adds `webSearch.status` and the `plugins.install.progress` event. |
| **2026.9.7** | 2026-09-29 | /releases/2026.9.7 | Snappier under load, OpenAI Agents API | **BREAKING for ClawSprawl: Tasks and TaskFlow removed.** The `tasks.*` RPCs and the `task` event are gone. Adds `cron.history`, `presence.query` and `presence.activity`, the `session.narration` event, and the `chat-only-assistant-text` cap. Presence rows gain `connectionId` and `clientId`. Docs add `OPERATOR_ACCESS_DENIED`. |
| 2026.9.8 | 2026-10-02 | /releases/2026.9.8 | Update recovery, Windows fixes | none found |
| 2026.9.9 | 2026-10-07 | /releases/2026.9.9 | GPT-6.1 Sol, Haiku 5.5, fixes | none found |
| 2026.10.1 | 2026-10-10 | /releases/2026.10.1 | Skill discovery, MCP Apps, full backups | Adds `backup.status`, `memory.status`, `storage.locations.list` and `session.reactions.list`, the `session.reaction` event, and the `ultrafast` cap. Plugin-SDK deprecations only (not wire). |
| 2026.10.2 | 2026-10-11 | /releases/2026.10.2 | Upgrade and repair fixes | none found |
| 2026.10.3 | 2026-10-13 | /releases/2026.10.3 | Update and Doctor repairs | none found |
| 2026.10.4 | 2026-10-15 | /releases/2026.10.4 | Update and recovery fixes | none found |
| 2026.10.5 | 2026-10-18 | /releases/2026.10.5 | Sidebar, Skill Workshop 2.0, public links | Adds `sessions.processes.list`. Docs add retryable `UNAVAILABLE` with `details.reason: "request-start-timeout"`. |
| 2026.10.6 | 2026-10-22 | /releases/2026.10.6 | Windows, Discord, iPhone Talk | none found |
| 2026.10.7 | 2026-10-23 | /releases/2026.10.7 | (no summary) | none found |
| 2026.10.8 | 2026-10-26 | /releases/2026.10.8 | (no summary) | none found |
| 2026.10.9 | 2026-10-29 | /releases/2026.10.9 | Security remediations | none found |
| 2026.10.10 | 2026-11-02 | /releases/2026.10.10 | Chat Details, Advisor | **Default connect/preauth deadline 15 s raised to 30 s.** Adds the `agent.identity.changed` event. |
| 2026.11.1 to 11.4 | 11-04 to 11-15 | /releases/2026.11.1 to 11.4 | Patch fixes | none found |
| **2026.11.5** | 2026-11-17 | /releases/2026.11.5 | Large feature release | Many **additive, opt-in** wire contracts: the `presence-deltas`, `session-row-deltas`, `session-event-field-refs`, `roster-message-bodies-optional`, `hello-health-on-demand`, `health-summary`, `hello-presence-self`, `chat-queue-status`, `model-wait-status` and `no-question-input` caps. Adds the `cron.inventory.changed`, `sessions.processes.changed`, `socket.drain` and `mentions.failed` events, plus `diagnostics.capabilities`. Health gains `coreReady`. **`system-presence` becomes one row per connection.** The **`cron` event payload is slimmed**. The connect frame queue is documented. Keyed `sessions.changed` can collapse into `phase:"message"`. |
| 2026.11.6 to 11.9 | 11-19 to 11-24 | /releases/2026.11.6 to 11.9 | Fixes | none found |
| **2026.11.10** | 2026-11-24 | /releases/2026.11.10 | Deep Research, Knowledge memory | **New scope `operator.cron`.** `system-presence` now requires `operator.sessions.read` (`operator.read` still satisfies it). Hello gains `server.commit` and `server.builtAt`; the snapshot gains `bindHost` and `tailscaleMode` (admin only). Adds `openclawId.*`, `toolUsage.*` (admin) and `projects.checkoutOptions`, and the `worktrees.branches.changed`, `projects.checkoutOptions.changed`, `openclawId.people.changed` and `node.worker.localMcpPolicy` events. |
| 2026.11.11 | 2026-11-27 | /releases/2026.11.11 | Fixes | none found |
| 2026.11.12 | 2026-11-28 | **not on the docs index yet** (`CHANGELOG/2026.11.12.md` exists only at the tag) | Live-chat ordering, GPT-6.1 Terra | none found [CONFIRMED-SRC CHANGELOG/2026.11.12.md@v2026.11.12] |

**Other tags.** There are also **extended-stable backport tags**: `v2026.9.33` to `v2026.9.37` (2026-10-14 to 2026-11-10) and `v2026.10.33` and `v2026.10.34` (2026-11-17 and 2026-11-25). `extended-stable` is a package-only update channel [CONFIRMED-DOC https://docs.openclaw.ai/gateway/config-runtime]. `v2026.9.33` already lacks `tasks.list` [CONFIRMED-SRC core-descriptors.ts@v2026.9.33], so the Tasks removal applies to that line too. `update.available.channel` may now read `"extended-stable"`; ClawSprawl stores it as a free string, which is fine. Beta tags (`-beta.N`) are omitted.

**Protocol version: unchanged.**
- `PROTOCOL_VERSION = 4`, `MIN_CLIENT_PROTOCOL_VERSION = 4`, `MIN_NODE_PROTOCOL_VERSION = 3`, `MIN_PROBE_PROTOCOL_VERSION = 3`. These are identical at v2026.9.4 and v2026.11.12 [CONFIRMED-SRC packages/gateway-protocol/src/version.ts@both].
- There is still **no v5**. The docs say protocol changes "remain additive first, with an explicit version decision required for an incompatible change" [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/handshake].

---

## 2. Per-release wire changes (only what a read-only operator dashboard sees)

### 2026.9.5
- **Event frames** gain optional `recipientProfileId`. **Request frames** gain optional `expectedProfileId`. Both are additive [CONFIRMED-SRC schema/frames.ts@v2026.9.5 (bisected)].
- **New events:** `models.snapshot`, `plugins.changed`, `talk.voice.change` [CONFIRMED-SRC server-methods-list.ts GATEWAY_EVENTS].
- **New client caps:** `model-catalog-snapshot`, `model-selection-policy` [CONFIRMED-SRC client-info.ts].
- **Keyed `sessions.changed`** carries the affected row in a nested `session` object, "presented for that connection". `activeRunIds` follows the `sessions.list` per-row semantics: omission means unchanged, `null` clears to *unavailable*, and an array replaces [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/rpc-bootstrap-and-events].
- **New methods:** `computer.status` (read).

### 2026.9.6
- **New scope `operator.sessions.read`** (plus `operator.sessions.write`) [CONFIRMED-SRC src/gateway/operator-scopes.ts@v2026.9.6].
  - It is implied by `operator.read`, `operator.write`, `operator.admin` and `operator.sessions.write` [CONFIRMED-SRC src/shared/operator-scope-compat.ts@v2026.11.12].
  - The session-class events (`agent`, `chat`, `sessions.changed`, `session.message`, `session.tool`, `session.observer`, `progressCard.changed`, `board.*`) are now guarded by `operator.sessions.read` [CONFIRMED-SRC server-broadcast-scopes.ts@v2026.11.12].
  - **ClawSprawl's `operator.read` still satisfies all of these.**
- **New methods:** `webSearch.status` (read). **New event:** `plugins.install.progress` (admin).

### 2026.9.7 (contains the breaking item)
- **Tasks and TaskFlow removal.** "Tasks and TaskFlow panels, commands, and APIs are removed. Use subagent controls, ACP sessions, background processes, Cron history, or Lobster pipelines…" (#159179) [CONFIRMED-DOC https://docs.openclaw.ai/releases/2026.9.7 §"Tasks and TaskFlow removal"].
  - The methods removed from the core table are `tasks.list`, `tasks.get`, `tasks.cancel`, `tasks.dismiss`, `tasks.history` and `tasks.retry`. They are present at 9.6 and absent at 9.7 [CONFIRMED-SRC core-descriptors.ts@v2026.9.6 vs @v2026.9.7].
  - The `task` event is removed from `GATEWAY_EVENTS` [CONFIRMED-SRC]. `task.suggestion` remains.
  - The "Task ledger RPCs" section is deleted from https://docs.openclaw.ai/gateway/protocol/ledgers, which is now "Audit ledger RPCs" only [CONFIRMED-DOC].
- **New read methods:**
  - `cron.history` (operator.read).
  - `presence.query` (operator.read). Docs: "`presence.query` remains `operator.read` only."
  - `presence.activity` (operator.sessions.read).
- **New event:** `session.narration`. **New client cap:** `chat-only-assistant-text`.
- **Presence entries** gain `connectionId` and `clientId`. `connectionLastActivityAt` was added in the same window [CONFIRMED-SRC schema/snapshot.ts].
- **Auth:** the `OPERATOR_ACCESS_DENIED` connect error means "authenticated, but access policy grants nothing". Clients should "keep reconnecting with backoff… and show administrator guidance" [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/auth].
- **Other removed methods (not used by ClawSprawl):** `claws.monitors`, `sessions.recover`, `sessions.compaction.{list,branch,restore}`, `skills.workshop.read` and `projects.searchRemote` are all absent from the 11.12 table [CONFIRMED-SRC]. I did not bisect each one to its release.

### 2026.10.1
- **New read methods:** `backup.status`, `memory.status` ("reports selected-provider health" [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/rpc-system-and-channels]), `storage.locations.list` and `session.reactions.list`.
- **New event:** `session.reaction`. **New client cap:** `ultrafast`.
- The "Upcoming deprecations" list in the 10.1 notes covers the **plugin SDK only**, with nothing on the gateway wire [CONFIRMED-DOC https://docs.openclaw.ai/releases/2026.10.1].

### 2026.10.5
- **New method:** `sessions.processes.list` (read, observation).
- **Request admission:** starts still waiting after 30 s return a retryable `UNAVAILABLE` with `details.reason: "request-start-timeout"` [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/transport].

### 2026.10.10
- **Connect deadline:** the preauth/connect-challenge timeout default goes from **15 000 to 30 000 ms**. It is "a total deadline, not an idle timeout… configure connecting clients with the same budget" [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/versioning and /gateway/protocol/handshake].
- **New event:** `agent.identity.changed` (read).

### 2026.11.5 (large, all additive or opt-in except two semantic shifts)
- **New opt-in client caps** [CONFIRMED-SRC client-info.ts; CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/handshake]:
  - `presence-deltas`: `presence` becomes `{reset,version,presence,keys}` or `{base,version,upsert,remove,order}`. On a mismatch, recover with `system-presence {snapshot:true}` [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/presence].
  - `session-row-deltas`: rows in `sessions.changed` become `{key,agentId?,base,version,set,remove}` patches.
  - `session-event-field-refs` and `roster-message-bodies-optional`.
  - `hello-health-on-demand`: hello `snapshot.health` becomes `{}`.
  - `health-summary`: health events and cached hello health omit `agents` and `sessions`.
  - `hello-presence-self`, `chat-queue-status`, `model-wait-status` and `no-question-input`.
  - **None of these apply unless the client advertises them.**
- **New events:** `cron.inventory.changed` (payload-free, read), `sessions.processes.changed`, `socket.drain` (session reset or delete notice) and `mentions.failed`.
- **New method:** `diagnostics.capabilities` (read). The health snapshot gains `coreReady` and `childRuntime`.
- **Semantic shift: `system-presence` returns one row per live operator connection** ("Separate tabs keep their own… facts"), no longer one row per device. Node connections keep device-keyed rows [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/presence].
- **Semantic shift: the `cron` event payload is slimmed.** The optional `job` now carries only identity and state ("Job definitions, run summaries, diagnostics, and delivery traces are omitted; use `cron.get`, `cron.list`, or `cron.runs`"). A `finished` event already carries the next-run time, with no duplicate `scheduled` [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/rpc-bootstrap-and-events].
- **`sessions.changed` coalescing:** queued notifications can collapse into one event with `phase: "message"` and no `messageId`. A keyless or rowless notification means "refresh `sessions.list`" [CONFIRMED-DOC same page and https://docs.openclaw.ai/gateway/clients].
- **Connect pipelining:** after `connect`, the gateway queues up to 15 frames of at most 64 KiB each until hello completes. This is optional and the existing protocol; waiting for hello still works [CONFIRMED-DOC /gateway/protocol/handshake].
- **`connect` errors:** `connect` may return retryable `UNAVAILABLE` with `details.reason:"startup-sidecars"` and `retryAfterMs`, meaning "retry within your connection budget instead of treating it as a terminal handshake failure" (this predates 11.5 but was reworded). Handler failures return typed `UNAVAILABLE` and leave the socket open [CONFIRMED-DOC /gateway/protocol/transport].
- **Close codes:**
  - `1007` for invalid JSON.
  - `1011` for a failed hello write.
  - `1012` when a Serve identity route is replaced.
  - `4000` on tick timeout, when silence exceeds `2 × tickIntervalMs` [CONFIRMED-DOC /gateway/protocol/transport, /versioning, /handshake].

### 2026.11.10
- **New scope `operator.cron`.** It is implied by `operator.write` and admin, but **not** by `operator.read` [CONFIRMED-SRC operator-scopes.ts and operator-scope-compat.ts@v2026.11.12].
  - The cron read methods consumed today (`cron.list`, `cron.status`, `cron.runs`) are still `operator.read` [CONFIRMED-SRC core-descriptors.ts@v2026.11.12].
  - `cron.list` and `cron.status` are now share-cached across human connections, with invalidation on `cron` and `sessions.changed` [CONFIRMED-DOC https://docs.openclaw.ai/gateway/protocol/operator-methods].
- **`system-presence` scope** changes from `operator.read` to `operator.sessions.read`. This is non-breaking for an `operator.read` client because of the implication. The `presence` event is also guarded by `operator.sessions.read`. Session-only readers (guests) get a person-only projection [CONFIRMED-SRC/DOC].
- **Hello additions:**
  - `server.commit` and `server.builtAt` (build provenance).
  - `snapshot.bindHost` and `snapshot.tailscaleMode` (`off|serve|funnel`), sent **only to `operator.admin`**: "Older Gateways omit… clients must not infer exposure from their absence."
  - `controlUiClawUrl` and `controlUiBasePath`.
  - `auth.roleAllowsAdmin`, `auth.profileActivityViewerId` and `auth.sessionCap`.
  - ConnectParams gains optional `includeSessionMessageBodies` and `modelCatalog`.
  - Sources: [CONFIRMED-SRC schema/frames.ts and snapshot.ts@v2026.11.12; CONFIRMED-DOC /gateway/protocol/handshake].
- **New read methods:** `openclawId.status` and `openclawId.account`. `toolUsage.status` is admin-only. `projects.checkoutOptions` (read) is from 10.x.
- **New events:** `worktrees.branches.changed`, `projects.checkoutOptions.changed`, `openclawId.people.changed` (admin) and `node.worker.localMcpPolicy`.

### Transport, compression and other window-wide notes
- **`permessage-deflate`** is offered to *remote* clients only. **Direct-local connections skip compression.** Trusted reverse proxies and Tailscale ingress keep it. Frames of 1 KiB or more are compressed [CONFIRMED-DOC /gateway/protocol/transport]. The compression doc text already existed at 9.4; the threshold rationale was added later.
- **Exact-version negotiation:** "General operator and WebChat clients must negotiate the exact current version with `minProtocol: 4` and `maxProtocol: 4`" [CONFIRMED-DOC https://docs.openclaw.ai/gateway/clients]. This line is unchanged since 9.4. The versioning page states the looser rule ("must include the current protocol in that range").
- **`canvasHostUrl` is retired.** Use `pluginSurfaceUrls` instead [CONFIRMED-DOC /gateway/protocol/handshake]. It was already retired at 9.4.
- **`sessions.usage.timeseries` is `UNADVERTISED`** (not listed in `features.methods`), both at **9.4 and at 11.12** [CONFIRMED-SRC core-descriptors.ts@both].
- **`agents.list` `createdVia` enum:** `claw` is replaced by `template` [CONFIRMED-DOC /gateway/protocol/rpc-talk-config-and-agents].
- **`models.list`** rows may carry `family`. A `models.list` call may return retryable `UNAVAILABLE` while the catalog is starting [CONFIRMED-DOC /gateway/protocol/rpc-system-and-channels and /operator-methods].
- **`cron.runs`** accepts `view:"summary"`, which omits diagnostics and delivery.
- **`doctor.memory.status`** reports native-provider health or legacy embedding readiness. The shape varies by provider [CONFIRMED-DOC /gateway/protocol/rpc-system-and-channels].
- **Server capabilities added** (all additive, none removed): `chat-input-custody-v1`, `control-ui-browser-focus`, `model-catalog-snapshot`, `node-permission-errors`, `profile-binding-v1`, `local-state-owner-routing-v1` and the related `*-owner-v1` caps, `exec-approvals-native-commit-v1`, `agent-session-id-create-v1`, `sender-restricted-hidden-helpers-v1`, `talk-session-close-disposition`, and about ten `node-worker-*` caps. `progress-card-agent-scope-v1` is still advertised [CONFIRMED-SRC server-capabilities.ts@both].

---

## 3. Gap analysis against ClawSprawl (main `f402f74`)

How ClawSprawl works today:
- It negotiates `minProtocol 3 / maxProtocol 4` and sends `caps: agent-kind, tool-events, session-scoped-events, usage-refreshing`, role `operator`, scope `operator.read`. Its connect timeout is 10 s.
- It gates every RPC on `features.methods` (`server-service.ts:632 canCall`).
- It consumes 25 methods (`server-service.ts:736+, 913+`).
- It buckets events in `src/lib/dashboard/renderers/shared.ts:128 EVENT_BUCKET_TABLE`.

**Nothing crashes the client.** Wire protocol v4 is unchanged. Every hello change is additive (ClawSprawl reads only fields it knows). Every new event falls into the `other` bucket. The `callIfAvailable` gating turns removed methods into absent data. The items below are **functional** breaks or drift.

### BREAKING (functional; fix first)

| # | Since | Item | ClawSprawl today | Change needed |
|---|---|---|---|---|
| B1 | **2026.9.7** | `tasks.*` RPCs and the `task` event removed (Tasks/TaskFlow retirement) | `server-service.ts:913` calls `tasks.list` through `callIfAvailable`, so against 9.7+ the call returns `null` forever. The **Task Ledger panel is permanently empty**, but its chrome still renders. Files involved: `types.ts:692 TaskLedgerEntry`, the `adapters.ts` normalizer, `panel-config.ts:234 "📋 Task Ledger"`, `renderers/panels.ts`, `store.ts`, `bootstrap.ts`, `public-private.ts`, tests, and docs (`technical-design-plan.md`, `openclaw-migration-plan.md`, `heredoc-api-sourcecode.md`, `research/clawsprawl-project-analysis.md`). | **Retire the Task Ledger panel.** Either remove it, or hide it when `!hasMethod('tasks.list')`, as a stopgap for pre-9.7 gateways. The upstream replacement for "background work" is a set of separate surfaces: `cron.history` (read, 9.7), `sessions.processes.list` with the `sessions.processes.changed` event (read, 10.5/11.5), and subagent run state on session rows (`subagentRunState`). If a replacement panel is wanted, build it on `sessions.processes.list` and `cron.history`, not a renamed `tasks.list`. Update CHANGELOG and docs. |

### SHOULD-ADOPT (correctness and drift; low risk)

| # | Since | Item | ClawSprawl today | Change needed |
|---|---|---|---|---|
| S1 | 9.4 and earlier (pre-existing) | `sessions.usage.timeseries` is **UNADVERTISED** | `server-service.ts:914` gates it with `callIfAvailable`, which requires the method in `features.methods`. The method is never advertised, so the call is **never made**. The **Usage Timeseries panel is always empty**, against 9.4 too [CONFIRMED-SRC]. | Call it through a "known-unadvertised" allowlist path (plain `client.call` with the existing FORBIDDEN/UNKNOWN_METHOD handling). Alternatively, drop the panel. Add a unit test that the method is called when it is absent from `availableMethods`. |
| S2 | 10.10 | The gateway connect deadline is 30 s, and docs ask clients to use the same budget | `client.ts:183 connectTimeoutMs: 10_000` | Raise the default to `30_000`. Consider honoring `OPENCLAW_HANDSHAKE_TIMEOUT_MS` in `server-service.ts`. On busy hosts, a 10 s client deadline aborts handshakes the gateway would accept. |
| S3 | 9.4 docs | "Operator clients must negotiate the exact current version, `minProtocol: 4`" | `protocol.ts` `MIN_PROTOCOL_VERSION = 3` | Set `MIN_PROTOCOL_VERSION = 4`. The gateway rejects anything below 4 for operator clients anyway (`MIN_CLIENT_PROTOCOL_VERSION=4`). Keep the `OPENCLAW_GATEWAY_MAX_PROTOCOL` escape hatch. Update `protocol.test.ts` and the doc comment, which still says "remaining tolerant of a v3-era server". |
| S4 | 11.5 | `system-presence` is one row per live **connection** (tabs and reconnects are separate rows; offline rows are deduped with a 5-minute TTL) | The presence panel and the adapters list rows as-is, so the dashboard can show duplicate rows and inflated client counts for one device. | In the `adapters.ts` presence normalizer, group by `deviceId`, then `instanceId`, then `connectionId` for display and counts. Surface the new `connectionId`, `clientId` and `connectionLastActivityAt` fields on `PresenceEntry` (`types.ts:150`). |
| S5 | 9.5 and 11.5 | **`sessions.changed` semantics.** Keyed events carry a nested `session` row. `activeRunIds` is the **per-session set of run IDs**, where `null` means *unavailable*, not idle. Events can collapse into `phase:"message"` or keyless invalidations. | `server-service.ts:535 applyActiveRunIdsDelta` reads a **top-level** `payload.activeRunIds`, documented as an "array (of session keys)", and maps `null` to `[]` (idle). Per the 11.12 docs this is a mismatch: the field lives on the row, holds run IDs, and `null` is a tombstone to "unavailable". [Partly UNVERIFIED: I did not find the TypeBox field in `packages/gateway-protocol`; confirm against a live 11.x frame.] | Read `payload.session.activeRunIds` (and `hasActiveRun`) keyed by `agentId`+`sessionKey`+`sessionId`. Keep per-session state. Treat `null` as unknown. Treat keyless or rowless events as "schedule `sessions.list` refresh". Add tests with captured 11.x payloads. This also affects the progress-card "running" indicator (`bootstrap.ts:150`). |
| S6 | 9.7 | `OPERATOR_ACCESS_DENIED` connect error | Handled like any auth failure. The design doc says to stop reconnecting after an auth mismatch. | Classify `OPERATOR_ACCESS_DENIED` as **retryable with backoff**, unlike `AUTH_TOKEN_MISMATCH`, in the `client.ts` connect reject path. Show a "no operator access, ask an admin to grant a role" hint. |
| S7 | 10.5 and 11.5 | Retryable `UNAVAILABLE` with reasons `startup-sidecars` (connect), `request-start-timeout` (any RPC) and `gateway-suspending`, plus `retryAfterMs` | `client.ts:627` preserves `retryable` and `retryAfterMs` on RPC errors, but `callIfAvailable` swallows them to `null`. A connect `UNAVAILABLE` rejects the handshake. | Have the connect path retry on `UNAVAILABLE` and `retryable` within budget, honoring `retryAfterMs`, instead of entering the error state. Optionally, retry once on per-RPC `retryable` before nulling. Low effort. |
| S8 | 11.5 | `cron` event payload slimmed | ClawSprawl only buckets `cron` events and refetches `cron.*`; it never reads job bodies from the event, so this is believed OK [UNVERIFIED for the activity-feed summary renderer]. | Verify that the activity-feed row for `cron` doesn't display `job.payload` or run fields. Add `cron.inventory.changed` as an invalidation trigger for the cron panel. |
| S9 | 9.5 to 11.10 | New events fall into `other` | `EVENT_BUCKET_TABLE` has no entries for `cron.inventory.changed`, `session.narration`, `session.reaction`, `sessions.processes.changed`, `socket.drain`, `models.snapshot`, `plugins.changed`, `agent.identity.changed`, `gateway.suspension`, `progressCard.changed`, `board.*`, `mentions.*`, `portal.changed`, `chat.metadata.changed`, `ui.command` or `question.*`. Note that `session.*` events already match via the prefix fallback. | Add explicit buckets: `cron.inventory.changed` to cron; `models.snapshot`, `plugins.changed` and `agent.identity.changed` to config; `gateway.suspension` to shutdown or health; `socket.drain` and `sessions.processes.changed` to session; `progressCard.changed` and `board.*` to session. Remove dead patterns if any match only `task`. Pure renderer change plus unit tests. |
| S10 | 9.7 | `canvasHostUrl` retired | `types.ts:210 HelloOk.canvasHostUrl?` (type only) | Replace with `pluginSurfaceUrls?: Record<string,string>`. Add the new optional hello fields: `server.commit`, `server.builtAt`, `server.buildId`, `server.bootId`, `controlUiUrl`, `controlUiBasePath`, `snapshot.appliedConfigHash`, `snapshot.bindHost`, `snapshot.tailscaleMode`, `snapshot.updateSchedule`, `policy.attachments`, `auth.method` and `auth.sessionCap`. Types only. |

### OPTIONAL (new read surfaces worth considering for a fleet dashboard)

| # | Since | Item | Suggested use |
|---|---|---|---|
| O1 | 11.10 | `hello-ok.server.commit` and `builtAt` | Show the gateway build in the header or About next to `server.version`. Cheap. |
| O2 | 11.5 | `health.coreReady`, `childRuntime.available`, `diagnostics.capabilities` (read) | Use `coreReady` for a ready/not-ready health chip. `diagnostics.capabilities` could feed a "Gateway capabilities" debug panel; its shape is not documented in the protocol pages I read [UNVERIFIED]. |
| O3 | 9.7 | `cron.history` (read) | Replacement data for the retired Task Ledger and a richer Cron panel. |
| O4 | 10.5 | `sessions.processes.list` with the `sessions.processes.changed` event | "Background processes" panel, the closest successor to Tasks. |
| O5 | 10.1 | `backup.status`, `memory.status`, `storage.locations.list` (read) | Ops panels: last backup, memory-provider health, which pairs naturally with `doctor.memory.status`, and storage locations. |
| O6 | 9.7 | `presence.query` (operator.read) | Richer presence data if S4 isn't enough. |
| O7 | 11.5 | `presence-deltas` and `session-row-deltas` client caps | Bandwidth win only. Adopting them **requires** implementing base/version patch reconciliation and snapshot recovery. Not worth it for a loopback dashboard. Do not advertise them without that work. |
| O8 | 11.5 | `health-summary` and `hello-health-on-demand` caps | **Do not advertise** them: ClawSprawl renders `health.agents` and `health.sessions`, which `health-summary` strips. |
| O9 | 11.10 | `operator.cron` scope | Not needed. All cron reads remain `operator.read`. Only document it in the scope table of the deployment and runbook docs. |
| O10 | n/a | `cron.runs {view:"summary"}`, `sessions.list {rowMode:"compact"|"dashboard"}` | Smaller payloads per refresh. `rowMode:"dashboard"` is explicitly named in the docs' row-mode list. |

### Explicitly no action needed
- **Protocol v5:** not released, and `version.ts` is unchanged.
- **Hello-ok shape:** additive only.
- **Server-caps registry:** nothing removed, and `progress-card-agent-scope-v1` is still advertised.
- **The four advertised client caps** (`agent-kind`, `tool-events`, `session-scoped-events`, `usage-refreshing`) are all still in the registry.
- **The other 24 consumed RPCs still exist** with unchanged names and `operator.read` scope. `system-presence` moved to `operator.sessions.read`, which `operator.read` implies.
- **The v3 device signature with the challenge `ts`** is unchanged.
- **`permessage-deflate`** is skipped on direct-local connections. ClawSprawl is loopback-only, so its non-string-frame counter should stay at 0. Whether Node's undici `WebSocket` would inflate frames transparently on a remote link is [UNVERIFIED].

---

## 4. Suggested execution order
1. **B1:** retire or gate the Task Ledger panel, plus docs and CHANGELOG.
2. **S1:** call the unadvertised `sessions.usage.timeseries`, or drop that panel.
3. **S2 and S3:** 30 s connect timeout and `minProtocol 4`.
4. **S5:** `sessions.changed` and `activeRunIds` per-row semantics. Capture a live 11.x frame first.
5. **S4, S6, S7, S9, S10:** presence grouping, error classification, event buckets, types.
6. Optional panels (O3 to O5) as a separate feature PR.
