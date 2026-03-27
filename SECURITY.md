# Security Policy

## Supported Versions

Legacy Age is currently in early development (v0.1.x). Only the latest commit on
`main` is actively maintained.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

If you discover a security vulnerability, please report it by opening a
[GitHub Security Advisory](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing/privately-reporting-a-security-vulnerability)
on this repository. This keeps the report private until a fix is released.

Include as much of the following as you can:

- Type of vulnerability (e.g. authentication bypass, SQL injection, privilege escalation)
- Affected endpoint or module
- Steps to reproduce
- Potential impact

You will receive a response acknowledging your report within 72 hours.

## Security Design Notes

The following are known security design decisions, not vulnerabilities:

- **Admin promotion is database-only** — there is no API endpoint to elevate a
  player to admin. Promotion requires direct `psql` access to the host database.
  This is intentional.

- **JWT RS256** — tokens are signed with a 2048-bit RSA private key stored in
  the `.env` file (never committed). Generate your own key pair; never reuse the
  example keys.

- **Rate limiting** — auth endpoints are throttled at 10 req/60 s; mutation
  endpoints at 20 req/60 s. Adjust `THROTTLE_*` settings in `.env` for your
  deployment needs.

- **CORS** — the `CORS_ORIGINS` env variable controls which origins are allowed.
  Set it to the exact origin of your web deployment; avoid wildcards in production.
