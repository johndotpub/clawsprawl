# Deployment guide

## Before you start

- Node.js **26.15.1 or later**. Earlier 26.x releases have a critical `JSON.parse` flaw ([CVE-2026-143945](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)).
- OpenClaw on protocol v4 (2026.5.17 or later). Panels are verified against 2026.12.21; older gateways show fewer.
- ClawSprawl must reach the gateway on loopback. See [remote gateways](#remote-gateways).

## Settings

Put these in `.env` (read by `npm run dev` and `npm run start`) or in the environment.

| Variable | Default | Purpose |
|---|---|---|
| `OPENCLAW_GATEWAY_TOKEN` | | Gateway token. Stays on the server |
| `CLAWSPRAWL_DEVICE_ID` | | Paired device id, from `npm run setup:device` |
| `CLAWSPRAWL_DEVICE_PUBLIC_KEY` | | Device public key, PEM on one line |
| `CLAWSPRAWL_DEVICE_PRIVATE_KEY` | | Device private key, PEM on one line. Secret |
| `CLAWSPRAWL_MODE` | `public` | `public`, `token` or `insecure` |
| `CLAWSPRAWL_PRIVATE_TOKEN` | | Operator password for `token` mode. Use `openssl rand -hex 32` |
| `CLAWSPRAWL_SESSION_MAX_AGE_HOURS` | `24` | Operator session length, at most 24 |
| `CLAWSPRAWL_ALERT_WEBHOOK_URL` | | Where to post problems. See [alerts](operations-runbook.md#alerts). Secret |
| `CLAWSPRAWL_ALERT_LEVEL` | `error` | `error`, or `warn` to include warnings |
| `HOST`, `PORT` | `localhost`, `4321` | Listen address |
| `PUBLIC_MAINFRAME_PROFILE` | `sprawl-lab` | Title and description |
| `PUBLIC_CLAWSPRAWL_THEME` | `sprawl` | `sprawl`, `cyberpunk`, `midnight`, `ember`, `mono` or `slate` |

Rarely needed:

| Variable | Default | Purpose |
|---|---|---|
| `OPENCLAW_GATEWAY_WS_URL` | `ws://localhost:18789/ws` | Gateway address. Loopback only |
| `OPENCLAW_GATEWAY_HTTP_URL` | `http://127.0.0.1:18789` | Sent as the WebSocket `Origin`. Nothing is fetched from it |
| `OPENCLAW_GATEWAY_SCOPES` | `operator.read` | Comma-separated scopes |
| `OPENCLAW_GATEWAY_MAX_PROTOCOL` | `4` | Highest protocol version to negotiate |
| `CLAWSPRAWL_DEVICE_TOKEN` | | Device token, if you reuse one |
| `CLAWSPRAWL_CLIENT_ID`, `CLAWSPRAWL_CLIENT_MODE` | `gateway-client`, `backend` | Leave unset. `openclaw-control-ui` is always refused |
| `CLAWSPRAWL_TRUST_PROXY` | `0` | Set to `1` behind a proxy that overwrites `X-Forwarded-For`. Without it, all visitors share one login lockout |
| `PUBLIC_SITE_URL` | `http://localhost:4321` | Canonical URL. Build time |
| `CORS_ALLOW_ORIGIN` | | Allows one other origin to read the API |

## Pair the dashboard

A gateway token alone grants no scopes, so ClawSprawl signs in as its own device.

1. `npm run setup:device`, and copy the printed lines into `.env`.
2. Start ClawSprawl. It asks the gateway for approval.
3. On the gateway host, run `openclaw devices list`, then `openclaw devices approve <requestId>`. Use the **request** id, not the device id.

It retries every few seconds, so no restart is needed after approval.

## Run in production

```sh
npm ci
npm run build
npm run start
```

`start` runs Node with its permission model on: it can read the project and `/tmp`, write `/tmp`, and use the network. It cannot start other processes.

Put a TLS proxy in front for anything beyond your own machine. Operator sessions use `Secure` cookies, so logging in needs HTTPS (or localhost).

## Containers

The gateway must be on loopback, so share the host's network:

```yaml
services:
  clawsprawl:
    image: ghcr.io/johndotpub/clawsprawl:v0.70.0
    network_mode: host
    restart: unless-stopped
    env_file: .env
    environment:
      HOST: 127.0.0.1
    read_only: true
    tmpfs: [/tmp]
```

If the gateway runs in a container too, use `network_mode: "service:<gateway>"` instead, set `HOST: 0.0.0.0`, and publish port 4321 from the gateway's service.

## Remote gateways

ClawSprawl refuses any gateway address that is not loopback, so the token and device signature never cross a network. Bring the gateway to localhost with a tunnel:

```sh
ssh -N -L 18789:127.0.0.1:18789 user@gateway-host
```

## Local helpers

`npm run ops -- help` lists the optional shell helpers: profiles, themes and a tmux dev session.

## Release

1. Set the version in `package.json` and the README badge, and date the `CHANGELOG.md` heading.
2. Run `npm run qa:strict` and `npm run test:e2e`.
3. Merge, then publish a GitHub release tagged `v<version>`. That runs [`publish-gpr.yml`](../.github/workflows/publish-gpr.yml) (npm package) and [`publish-container.yml`](../.github/workflows/publish-container.yml) (GHCR image).
