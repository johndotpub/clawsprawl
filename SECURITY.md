# Security policy 🔐

## Reporting a vulnerability

Please do not open a public issue. Use [GitHub Security Advisories](https://github.com/johndotpub/clawsprawl/security/advisories/new) with steps to reproduce, the impact, and whether a secret may have been exposed. We aim to reply within 72 hours.

Fixes land on `main` and in the latest release. Older versions are not patched.

## How ClawSprawl protects your gateway

- **The gateway token and device key never leave the server.** The server only dials loopback addresses.
- **Least privilege.** It asks for `operator.read` and calls no method that changes anything.
- **The public page is an allowlist.** See [public data](docs/architecture.md#public-data).
- **Operator sessions** are random, `httpOnly`, `SameSite=Lax`, `Secure` in production, checked on the server, and end within 24 hours. Failed logins are rate-limited.
- **Gateway text is untrusted.** All HTML goes through one auto-escaping template, and the page's CSP allows only our own scripts.
- **Production runs under Node's permission model:** no child processes, and no writes outside `/tmp`.

`CLAWSPRAWL_MODE=insecure` turns operator login off. Use it only on a network where you trust everyone.
