# Operations runbook

Start with **Needs attention** in the operator view. It lists every problem ClawSprawl can detect, errors first, with the gateway's own error text.

```mermaid
flowchart TD
  A[Header status] -->|operational| B[Nothing known to be wrong]
  A -->|degraded| C[Read Needs attention]
  A -->|stale| D[Browser or server lost the data]
  A -->|offline| E[Gateway is refusing or unreachable]
  D --> F[Check /api/private/health.json]
  E --> F
```

## The dashboard cannot connect

The operator view, the server log and `/api/private/health.json` (`connectionError`) all give the same code and next step.

| Code | Meaning | Fix |
|---|---|---|
| `DEVICE_IDENTITY_REQUIRED` | No device keys configured | [Pair the dashboard](deployment-guide.md#pair-the-dashboard) |
| `PAIRING_REQUIRED` | Waiting for approval | `openclaw devices approve <requestId>` |
| `OPERATOR_ACCESS_DENIED` | Paired without an operator role | Grant `operator.read` on the gateway |
| `PROTOCOL_MISMATCH` | Wrong client identity, or an unsupported gateway | Unset `CLAWSPRAWL_CLIENT_ID` and `CLAWSPRAWL_CLIENT_MODE` |
| `GATEWAY_UNAVAILABLE` | Nothing is listening | Check the gateway and `OPENCLAW_GATEWAY_WS_URL` |

It keeps retrying unreachable gateways and pending approvals by itself. After changing a setting, restart it.

## Other symptoms

- **Header says stale.** No good refresh for 150 s, or the browser cannot reach the server. A gateway restart shows its own banner and clears by itself.
- **A panel is missing.** The gateway does not offer the method behind it. Update OpenClaw.
- **"needs operator.…" under Needs attention.** The device lacks that scope. Request it with `OPENCLAW_GATEWAY_SCOPES` and approve the new pairing request.
- **A job "ran but was not delivered".** The job worked, but its channel or target is wrong. Fix the job's delivery settings in OpenClaw.
- **Operator login says "Too many attempts".** Ten failures lock an address out for 15 minutes. Behind a proxy, set `CLAWSPRAWL_TRUST_PROXY=1` so visitors are not counted as one.

## Endpoints

| Route | Access | Returns |
|---|---|---|
| `GET /api/public/dashboard.json` | anyone | Status summary |
| `GET /api/public/events` | anyone | SSE: `snapshot-updated` and `ping` only |
| `POST`, `DELETE /api/private/session` | operator token | Starts or ends an operator session |
| `GET /api/private/dashboard.json` | operator | Full snapshot |
| `GET /api/private/events` | operator | SSE: live gateway events too |
| `GET /api/private/health.json` | operator | Connection health. **503** when disconnected |

## Monitoring

| Route | Use it for |
|---|---|
| `GET /healthz` | Restart checks. **200** while the process runs, whatever the gateway does. The container image uses it |
| `GET /readyz` | Uptime monitors such as Better Stack. **503** when the gateway is unreachable or the data is stale |
| `GET /api/public/dashboard.json` | Finer checks: `summary.status` is `ok`, `degraded` or `down` |

## Alerts

Set `CLAWSPRAWL_ALERT_WEBHOOK_URL` and ClawSprawl posts when something enters or leaves **Needs attention**, after two checks 75 seconds apart agree. So an alert takes one to three minutes, and a blip sends nothing.

- **Discord:** paste a channel webhook URL. The message is ready to read, and gateway text cannot ping anyone.
- **n8n and others:** use `raised` and `resolved`, each a list of `{ tone, area, key, text, detail }`. `key` stays the same for as long as a problem lasts. Long messages end with a count of what was left out; the lists are always complete.

Errors only by default; `CLAWSPRAWL_ALERT_LEVEL=warn` adds warnings. A failed delivery is retried. A restart repeats alerts for problems that are still open. Messages contain the gateway's error text, so send them somewhere private.

## Wall view

Open `/?wall` on a big screen: status, problems, channels and agents in large type, and the screen stays awake. An operator session ends after 24 hours at most, and then the screen falls back to the public view.

## Sign-ins

With an operator session, `/api/private/health.json` gives the connection details:

```sh
curl -s -c jar -X POST -H "Authorization: Bearer $CLAWSPRAWL_PRIVATE_TOKEN" https://dash.example.com/api/private/session
curl -s -b jar https://dash.example.com/api/private/health.json
```

Sessions live in memory: a restart signs operators out.

## Rotate credentials

- **Gateway token:** rotate it in OpenClaw, update `OPENCLAW_GATEWAY_TOKEN`, restart.
- **Device key:** run `npm run setup:device`, replace the three lines, restart, approve the new request, then remove the old device with `openclaw devices`.
- **Operator token:** change `CLAWSPRAWL_PRIVATE_TOKEN` and restart. Every operator is signed out.
