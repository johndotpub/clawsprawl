# Architecture

ClawSprawl is an Astro server that holds one connection to an OpenClaw gateway and serves two views of it. Browsers never talk to the gateway.

```mermaid
flowchart LR
  B[Browser] -->|fetch + SSE| S[ClawSprawl server]
  S -->|WebSocket, protocol v4| G[OpenClaw gateway]
```

## How data flows

1. The first request makes the server connect: challenge, signed device identity, `hello-ok`.
2. It subscribes to session events, then reads two tiers of methods into one in-memory snapshot.
   - **Fast** reads describe what is happening now. They run every 60 s and within a second of a relevant gateway event.
   - **Slow** reads are inventories, or calls the gateway takes seconds to answer. They run every 60 s and never delay the fast tier.
3. Each result is normalized into typed rows. Only the fields listed in `snapshot.ts` are copied, so tokens, paths and prompts are dropped at the door.
4. Browsers fetch the snapshot, then refetch when the event stream says it changed. A 30 s poll covers a lost stream.

A failed read keeps the last good data. If a whole fast refresh returns nothing, the snapshot is marked stale.

## Code map

| Path | Job |
|---|---|
| `src/lib/gateway/client.ts`, `protocol.ts`, `state-machine.ts` | WebSocket client: handshake, signing, reconnect, RPC |
| `src/lib/gateway/server-service.ts` | The snapshot cache: what is read, when, and event handling |
| `src/lib/dashboard/snapshot.ts` | The snapshot shape, shared by server and browser |
| `src/lib/dashboard/adapters.ts` | Raw gateway payloads to typed rows |
| `src/lib/dashboard/attention.ts` | Every problem rule, in one place |
| `src/lib/dashboard/summary.ts`, `public-private.ts` | What the public may see |
| `src/lib/dashboard/panels.ts`, `renderers.ts`, `html.ts` | Panel registry, panel content, auto-escaping templates |
| `src/lib/dashboard/bootstrap.ts` | Browser runtime |
| `src/lib/server/alerts.ts` | Webhook alerts, from the same rules |
| `server.mjs` | Production entry: signals, and connecting before the first visitor |
| `src/lib/auth/access.ts`, `src/middleware.ts` | Access modes, operator sessions, headers |

## Public data

`/api/public/dashboard.json` is an allowlist: connection metadata plus `FleetSummary`, and nothing else is copied in.

- **Published:** overall status, agent ids and names with session count, last activity and busy or idle, channels up or down, job counts and next run, a week of token totals, tool and skill counts.
- **Never published:** models, versions, hosts, costs, session or job names, account ids, error text, raw events.

A test builds the public payload from the sample fleet and fails if any private value appears in it.

## Gateway methods

All need only `operator.read`, except `system-presence`, which needs `operator.sessions.read` (included in `operator.read` grants).

| Tier | Method | Feeds |
|---|---|---|
| fast | `status`, `health` | Gateway, Channels, Needs attention |
| fast | `channels.status` | Channels |
| fast | `agents.list`, `sessions.list` | Agents, Sessions |
| fast | `cron.list`, `cron.runs`, `cron.status` | Scheduled jobs |
| fast | `system.info` | Gateway |
| fast | `diagnostics.lanes` | Work queues |
| fast | `system-presence` | Clients |
| fast | `node.list` | Nodes |
| fast | `audit.activity.list` | Audit trail |
| slow | `systems.history` | Six-hour trends in Gateway and Nodes |
| slow | `usage.cost`, `sessions.usage` | Token usage, Where tokens go |
| slow | `usage.status`, `models.authStatus`, `mcp.authStatus` | Quotas & sign-ins |
| slow | `models.list`, `tools.catalog`, `skills.status` | Models, Tools, Skills |
| slow | `doctor.memory.status` | Memory |
| slow | `backup.status` | Backups |

Verified against OpenClaw **2026.12.21** on protocol v4. A method the gateway does not offer is skipped, and the panels that depend on it are hidden or say they have no data.

Things worth knowing when OpenClaw changes:

- `client.id` must stay `gateway-client`. As `openclaw-control-ui` the gateway demands a matching UI build and refuses us.
- We advertise `session-scoped-events`, so the gateway sends session events only after `sessions.subscribe`. Dropping it would deliver every agent's raw message stream.
- `sessions.usage` works but is missing from `hello-ok.features.methods`, hence `unlisted` in `server-service.ts`.
- Protocol v5 is not in any stable release. `OPENCLAW_GATEWAY_MAX_PROTOCOL=5` opts in without a code change.

## Add a panel

1. **Data:** add a field to `snapshot.ts`, a normalizer to `adapters.ts`, and a row to `FAST_READS` or `SLOW_READS` in `server-service.ts`.
2. **Panel:** add a renderer to `renderers.ts` and an entry to `PANELS` in `panels.ts`. It is operator-only unless you give it `public`.
3. **Problems:** if it can break, add a rule to `attention.ts`.
4. **Sample:** add a payload to `tests/support/fleet.mjs` in the real wire format. The panel, escaping, leak and e2e tests pick it up.
5. **Docs:** add the method to the table above. A test fails until you do.

Public panels must render from `state.summary` alone. To publish something new, extend `FleetSummary` and the leak test.

## Branding

- **Profiles** set the title and description: `src/config/profiles/`. Private ones go in `*.local.ts` (gitignored); `npm run ops -- init-local-profile` creates one.
- **Themes** are six dark presets in `src/config/themes/presets.ts`. Styles use only the `--color-terminal-*` tokens, so a new preset needs no CSS. `accent` is the theme's own color; `green`, `amber` and `error` always mean ok, warning and error, and a test checks that they are readable and easy to tell apart. `public/theme.js` applies a saved theme before the first paint.
