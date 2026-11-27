# OneTimeView — Agent Engineering Instructions

Version: 1.0 | Status: proposed baseline | Product language: English

## 1. Mission and authority

Build a controlled content sharing SaaS, not a generic CMS. Read PRD.md and DESIGN.md before changing code. AGENTS.md governs engineering; PRD governs behavior; DESIGN governs presentation. Security invariants override convenience. If documents conflict, report the conflict and request a decision before implementing the affected behavior. Never silently expand scope.

## 2. Agent workflow

1. Inspect repository, existing architecture, migrations, package scripts and tests. Do not assume the old application matches this specification.
2. Identify requirement IDs, dependencies, risks and acceptance tests. Propose a small implementation plan.
3. Implement only the approved phase; use vertical slices and reversible changes.
4. Run formatting, lint, type checking, unit, integration and relevant browser tests using repository scripts. Report actual results, not assumed success.
5. Review diff for security, tenant boundaries, migrations, accessibility and regressions. Update docs and environment examples.
6. Summarize changes, tests, limitations and deployment steps. Do not deploy production, rotate credentials, run destructive migrations or purchase services without explicit authorization.

## 3. Proposed stack and architecture

Next.js App Router, TypeScript strict, React, PostgreSQL, Prisma, Tailwind CSS, accessible headless primitives. Modular monolith with route handlers and application services. Redis/BullMQ and S3-compatible object storage introduced only when required. Docker deployment; provider-neutral billing and email adapters. Use existing compatible stack if repository inspection supports it; document deviations in ADRs. Pin supported versions and commit lockfile.

Suggested layout (adapt to existing repo):

```text
src/app/(marketing)/
src/app/(auth)/
src/app/(dashboard)/
src/app/v/[token]/
src/app/api/
src/modules/{identity,content,sharing,policy,session,analytics,billing,abuse}/
src/lib/{db,crypto,validation,observability}/
src/components/{ui,editor,viewer}/
prisma/
tests/{unit,integration,e2e}/
docs/adr/
```

Domain modules own business rules; route handlers validate and delegate. No direct database writes from UI. Keep server-only modules out of client bundles. Avoid microservices until measured need. Use Zod or equivalent runtime validation, typed DTOs, consistent error envelopes, UTC timestamps and explicit transaction boundaries.

## 4. Data and access invariants

Entities: User, Workspace, Membership, Content, ContentVersion, ShareLink, AccessPolicy, AccessSession, AccessEvent, Entitlement, Subscription, UsageCounter, AbuseReport. Phase 1 may use personal workspaces only. Every owned record is scoped to workspace; authorization must be checked server-side for every operation. Content and link are separate; links pin an immutable content version. Secret mode uses a dedicated encrypted payload and single link in MVP. Store token digests, never raw bearer tokens. Generate at least 128 bits of cryptographic randomness. Passwords use Argon2id or equivalent reviewed KDF; never plaintext.

### Reveal transaction

GET/HEAD and link previews never reveal content or consume views. POST reveal validates policy, entitlement-independent existing access, credentials, rate limits and idempotency. Lock link row or use conditional atomic update in PostgreSQL; check server time, state, quota and increment once, create session and minimal event in the same transaction. Roll back all changes on failure. Return content only after commit. Retries with same idempotency key and bound browser session reuse the result without charging again. Concurrent last-slot requests must yield exactly one new session. Refresh uses existing session; new browser session counts again. Session expiry is min(configured TTL, link expiry); manual revocation invalidates all sessions. Exhaustion blocks new sessions but permits the last authorized session until expiry. No CDN caching of private responses.

### Security baseline

- Secret mode: browser-generated AES-256-GCM key and unique nonce; key in URL fragment, never sent to server. Encrypt locally before upload; decrypt locally after reveal. Use vetted Web Crypto primitives, not custom crypto. Document threat model: compromised browser, malicious frontend or recipient can expose plaintext. No recovery of lost key. Do not claim independently audited E2EE.
- Normal notes: TLS and managed encryption at rest; not end-to-end encrypted. Never imply otherwise. No third-party scripts on secret viewer/editor; strict CSP, no-referrer, no-store, noindex, no remote embeds by default. Sanitize Markdown with allowlist; reject raw HTML and unsafe schemes. Avoid exposing content via OG metadata, logs or error trackers.
- Secure cookies, CSRF/origin checks, session rotation, auth rate limiting, generic public failure responses, authorization and IDOR tests. No fingerprinting for identity. Do not log raw tokens, fragments, passwords, content, credentials or OTPs. Redact URLs in telemetry.
- Expiration enforced synchronously; cleanup jobs are not authorization. Deletion removes active payload and follows documented backup retention; no absolute erasure claims. Secret payload retained only for active authorized session window then purged. Prevent secret reactivation. Review backup restoration against deletion tombstones.
- Abuse: creation/reveal quotas, report mechanism, suspicious traffic throttling, administrative link disable, file scanning for non-E2EE files in later phase. Never weaken encryption to enable scanning. No server-side fetch of arbitrary external URLs in MVP (SSRF).

## 5. Billing and API conventions

Entitlements enforced on server; never trust client plan flags. Verify signed webhooks, deduplicate event IDs, handle out-of-order events and reconcile with provider. Downgrade blocks new over-limit creation; existing links honor original policy until expiry unless abuse/security action. No payment card data storage. REST endpoints versioned when public API launches. Error envelope: {code,message,requestId}; no internal details. Public endpoints return generic unavailable response where appropriate.

## 6. Testing and definition of done

Unit: policy precedence, boundaries, state transitions, quotas, crypto round trip, Markdown sanitization. Integration: real PostgreSQL concurrency, rollback, idempotency, cross-tenant access, expiry, revoke, deletion, billing webhook replay. E2E: guest creation, copy link, preview does not consume, reveal, refresh, final slot, wrong password, expired link, mobile keyboard, accessibility. Security tests include XSS, CSRF, token guessing and log redaction. Use synthetic fixtures only. A feature is done when acceptance criteria pass, migrations are reviewed, docs updated, no critical security defects remain and failure states are usable.

## 7. Operations

Separate dev/staging/prod; secrets in environment or secret manager, never git. Provide .env.example without secrets. CI runs lint/typecheck/tests/build and dependency scanning. Production deploy requires reviewed PR, backup, migration plan, health checks and rollback plan. Monitor availability, reveal latency, error rate, quota contention, cleanup lag and webhook failures without sensitive payloads. Restore drills before paid launch. Proposed initial targets: 99.9% monthly availability, p95 reveal API <500 ms excluding network/decryption under agreed load; validate with load testing. No SLA promises before evidence.

## 8. Scope guard

Phase 1 only: notes, secret mode, guest/auth flows, access policies, basic dashboard, basic events, landing pages and billing after validation. No file upload, redirect wrapping, teams, custom domains, public API or MCP until phase approval. Keep extension points without speculative abstractions. Track unresolved decisions in PRD. Never fabricate test results, pricing validation, compliance or audit status.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
