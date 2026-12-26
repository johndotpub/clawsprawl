# ClawSprawl 🕶️🤖

![Version](https://img.shields.io/badge/version-0.70.0-00d4ff)
![OpenClaw](https://img.shields.io/badge/openclaw-2026.12.21-00ff41)
![Node](https://img.shields.io/badge/node-26.15.1%2B-339933?logo=node.js&logoColor=white)
![License: Unlicense](https://img.shields.io/badge/license-Unlicense-ffb000)

A read-only dashboard for [OpenClaw](https://github.com/openclaw/openclaw) agent fleets. See what your agents are doing, what is broken, and what it costs, without handing anyone your gateway token.

![Operator view](docs/screenshots/operator-desktop.png)

## What you get

- 🚨 **Needs attention:** every known problem in one ranked list, each linked to its panel. Failing jobs, dead channels, expiring sign-ins, quotas, plugins, disk space.
- 🔔 **Alerts:** the same problems, posted to Discord, n8n or any webhook.
- 🤖 **Agents and sessions:** who is busy, waiting or failed and why, on which model, and how full each context window is.
- ⏰ **Scheduled jobs:** last result, error, recent runs and next run. Failures first.
- 💸 **Usage:** 30 days of tokens and cost, by model, agent, tool and most expensive session, plus provider quotas.
- 🖥️ **Infrastructure:** host vitals with six-hour trends, nodes, backups, clients and work queues.
- 📺 **Wall view:** open `/?wall` on a TV.
- 📡 **Live activity** and the gateway's audit trail.
- 🌍 **A public status page** that shows only what is safe to share. [See it](docs/screenshots/public-desktop.png).

It never changes anything on the gateway: it asks for `operator.read` and nothing more.

## Try it

No gateway needed, only Node.js 26.15.1 or later. This runs the operator view on sample data:

```sh
git clone https://github.com/johndotpub/clawsprawl.git && cd clawsprawl
npm install
npm run demo
```

## Connect your gateway

ClawSprawl runs next to the gateway and connects over loopback as a paired device.

```sh
cp .env.example .env
npm run setup:device          # prints the CLAWSPRAWL_DEVICE_* lines for .env
```

In `.env`, add `OPENCLAW_GATEWAY_TOKEN` and the printed device lines, and set `CLAWSPRAWL_MODE=token` with a `CLAWSPRAWL_PRIVATE_TOKEN` to see the operator view. Then run `npm run dev` and open http://localhost:4321.

The first connect asks the gateway for approval, which you grant once on the gateway host:

```sh
openclaw devices list
openclaw devices approve <requestId>
```

The dashboard comes up by itself a few seconds later. For production, containers and every setting, see the [deployment guide](docs/deployment-guide.md).

## Who sees what

| `CLAWSPRAWL_MODE` | Visitors see | Operator view |
|---|---|---|
| `public` (default) | status page | off |
| `token` | status page | after entering `CLAWSPRAWL_PRIVATE_TOKEN` |
| `insecure` | everything | no login. Private networks only |

## Docs

- [Deployment guide](docs/deployment-guide.md): settings, containers, remote gateways, releases
- [Operations runbook](docs/operations-runbook.md): what to do when something is wrong
- [Architecture](docs/architecture.md): how it works, data sources, adding a panel
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Support](SUPPORT.md) · [Changelog](CHANGELOG.md) · [Versioning](VERSIONING.md)
