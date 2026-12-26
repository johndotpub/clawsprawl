# Contributing 🤝

```sh
npm install
npm run demo          # operator view on sample data, no gateway needed
npm run qa:strict     # lint, two typechecks, unit tests with coverage gates, build
npm run test:e2e      # production build against a mock gateway, in Chromium
```

`npm run test:e2e` needs `npx playwright install chromium` once, or `CHROME_PATH` pointing at an installed Chrome.

## Ground rules

- **Read-only.** ClawSprawl never changes gateway state.
- **Secrets stay on the server.** Nothing private reaches the public routes; see [public data](docs/architecture.md#public-data).
- **Build against real payloads.** Capture them with `openclaw gateway call <method> --json`, then put the shape, with invented values, in `tests/support/fleet.mjs`. Guessed shapes have shipped permanently empty panels before.
- **One place for each fact.** Problem rules live in `attention.ts`, panels in `panels.ts`, settings in the deployment guide.
- **Dark themes only**, using the `--color-terminal-*` tokens.
- Test what users or operators would notice. Do not assert source text.

How the pieces fit, and how to add a panel: [architecture](docs/architecture.md).

## Pull requests

- Keep each one to a single topic, with tests and docs.
- Prefix commits with `feat:`, `fix:`, `docs:` or `chore:`.
- Add user-visible changes to `CHANGELOG.md`.
- UI change? Run `npm run docs:screenshots` and commit the images.

By opening a pull request you agree to license your work under the project's [Unlicense](LICENSE).
