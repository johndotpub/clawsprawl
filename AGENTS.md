# Agent conventions 🤖

Read [CONTRIBUTING.md](CONTRIBUTING.md) (rules and commands) and [docs/architecture.md](docs/architecture.md) (code map, adding a panel) first. On top of those:

1. Run `npm run qa:strict` before every commit, and `npm run test:e2e` when anything a browser sees or the server start changes.
2. After pushing, watch the PR's checks. Fix the cause of a failure; never skip or weaken a test to get green.
3. When OpenClaw changes, check every method in `FAST_READS` and `SLOW_READS` against a running gateway of that version, not against its docs.
4. Do not touch system services, or files outside this repository, without explicit permission.
5. Do not publish releases or tags. A maintainer does that.
