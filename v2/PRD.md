# OneTimeView — Product Requirements Document

Version 1.0 | Status: proposed | Market: global | Default locale: en

## 1. Vision

Share anything. Control who sees it, how often, and for how long. OneTimeView is a self-service controlled content sharing platform. It controls future access through its own service, not copies already obtained by recipients. Markdown is a format, not the product category.

## 2. Problem and audience

Developers exchange credentials through persistent chat; freelancers share proposals without access visibility; agencies need temporary client handoffs. Primary initial audience: developers, freelancers, small IT/digital agencies. Secondary: consultants, sales, creators and HR. Validate willingness to pay before expanding. Competitor categories: ephemeral notes, secret sharing and document analytics; positioning and pricing remain hypotheses, not verified market research.

## 3. Goals and non-goals

Initial goal: 10 paying customers and evidence of repeat sharing. Track activation (first successful reveal within 7 days), repeat creators within 30 days, free-to-paid conversion, MRR, churn, cost per active creator, reveal success and abuse rate. Proposed validation gates: 20 interviews or observed trials, 10 paying customers, 30% repeat creators in a cohort of at least 30; revise based on evidence. No enterprise compliance promises, DRM, guaranteed screenshot prevention, full CMS, permanent cloud drive or collaboration editor in MVP.

## 4. Personas and roles

Guest creates a temporary share without account; receives link and separate management capability (lost capability cannot be recovered). Registered creator manages own content, links, usage and subscription. Recipient needs no account unless future policy requires verified identity. Operator handles abuse and service health without default plaintext access. Later: workspace owner, admin, member, viewer/auditor; explicit permissions and tenant isolation.

## 5. Product modules and roadmap

| Module             | Value                                           | Phase |
| ------------------ | ----------------------------------------------- | ----- |
| Note               | Markdown/rich text sharing                      | 1     |
| Secret             | Client-side encrypted sensitive text            | 1     |
| File               | Temporary file viewer/download                  | 2     |
| Page               | Branded proposal/portfolio with CTA             | 2     |
| Link               | Controlled redirects; destination may be copied | 2     |
| Developer platform | API, CLI, SDK, webhook, MCP                     | 3     |
| Request            | Secure inbound submissions                      | 4     |
| Business           | Teams, branding, custom domains, audit          | 4     |

Phase 1 estimate: 3–5 weeks depending on existing code and security testing; phase 2 month 2+, phase 3 month 3+, phase 4 after paid demand. Estimates are not commitments. Each phase requires explicit approval and exit criteria.

## 6. MVP functional requirements

| ID    | Requirement   | Acceptance criteria                                                                                                                                          |
| ----- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-01 | Guest create  | No signup; valid note/secret yields share URL and separate management URL; no sensitive values in logs                                                       |
| FR-02 | Account       | Register/login/logout/reset; verified email before paid billing; account data isolated                                                                       |
| FR-03 | Note editor   | Markdown source and preview; rich text editing for supported subset; no unsafe HTML; warn before lossy conversion                                            |
| FR-04 | Secret editor | Plain text encrypted locally; server receives ciphertext only; lost key unrecoverable                                                                        |
| FR-05 | Policy        | Creator sets max views, expiry, optional password; server rejects invalid limits                                                                             |
| FR-06 | Publish       | Immutable content version, random link token, copy confirmation; link preview generic                                                                        |
| FR-07 | Reveal        | Explicit button; GET never consumes; password checked before atomic quota claim                                                                              |
| FR-08 | Session       | Refresh does not consume; session TTL enforced; no new session after quota exhaustion                                                                        |
| FR-09 | Revoke        | Owner can revoke immediately; all sessions invalidated on next server request                                                                                |
| FR-10 | Dashboard     | List own shares, filter by state, show counts and expiry, copy normal link only if available locally or securely retained; otherwise create replacement link |
| FR-11 | Analytics     | Count successful reveals and timestamps; no claim of unique people; no recipient fingerprinting                                                              |
| FR-12 | Delete        | Owner can delete; immediate access denial, scheduled purge and documented backup retention                                                                   |
| FR-13 | Billing       | Checkout, portal, signed webhook, usage limits, downgrade handling; test in sandbox                                                                          |
| FR-14 | Abuse         | Report link, rate limits, operator disable; no content disclosed to reporters                                                                                |
| FR-15 | Marketing     | Home, pricing, FAQ, privacy, terms, use-case pages; truthful security copy                                                                                   |
| FR-16 | Notification  | Optional first-open and expiry email for registered creators; no content or raw link in email                                                                |

### Default limits (proposed)

Guest: 5 creations/day per abuse-control bucket, 24h expiry, 5 views max. Free registered: 30/month, 7 days, 10 views. Default note: 3 views, 24h; default secret: 1 view, 1h. Session TTL 10 minutes; secret 5 minutes. Note/secret payload max 64 KiB UTF-8 initially. All limits validated server-side; monthly counters use UTC calendar month. Guest limits are abuse controls, not reliable identity. Guest management token is independent from share token and scoped to revoke/status/delete.

## 7. Access policy specification

All configured conditions must pass (AND). MVP: max successful new reveal sessions, expiry, password, manual revoke. Future: scheduled access, verified email allowlist/domain, verified unique recipients, configurable session duration, approval, geographic approximation, download UI, dynamic watermark. Never equate IP or cookie with a unique person. A view is a successful new server-authorized reveal session, not GET, failed password, preview or refresh. Server clock is authoritative; expiry is exclusive (now >= expiry denies). Password failure never consumes quota. Existing sessions survive exhaustion only until TTL/expiry; revocation/deletion deny subsequent requests. Already rendered content cannot be reliably recalled.

State model: Draft → Active → Exhausted or Expired; Active → Revoked; terminal access states → Destroyed after retention. Future Scheduled, Paused and Locked are additional policy states. Effective denial precedence: destroyed/deleted, revoked, expired, paused/scheduled, authentication/approval, quota. Recoverable notes can be republished via a new link, not by silently resetting an old link. Secret mode always destructive after expiry/exhaustion and active session grace; no recovery. Proposed normal note retention: 30 days after expiry for registered owners, 24h for guests; secret purge within 1h after last valid session/expiry. Backup retention target 30 days, subject to provider verification; disclose actual policy before launch.

### Key scenarios

- Sender shares 1-view link in chat: preview fetches GET; quota remains 1. Recipient clicks reveal; quota becomes 0. Refresh in same session works. Another browser is denied.
- Two recipients race for final slot: exactly one receives a session; other receives unavailable.
- Sender revokes while recipient reads: future server access denied; downloaded/copied content remains outside control.
- Secret key fragment missing: client shows incomplete link before reveal; no quota consumed. Incorrect key may fail decryption after authorization; explain that quota may have been consumed.

## 8. Future feature requirements

File: private object storage, short-lived authorized streaming, size/type validation, malware scanning for normal files, quotas, viewer and optional download button; no DRM claims. Page: template, cover, brand, text, attachments, CTA and consent-aware analytics. Link: validate http/https destination, show destination host and abuse warning; limits apply only to redirects. Request: authenticated owner creates submission schema, expiry, max submissions, encrypted intake design and explicit retention. API: scoped keys, idempotency, rate limits, versioned endpoints; webhook signed with replay protection and retries; CLI/SDK/MCP never log secrets. Business: workspace roles, custom domain DNS ownership verification, TLS, domain takeover prevention, audit export, billing and policy defaults. Each needs dedicated threat model and acceptance tests before implementation.

## 9. Monetization hypotheses

| Entitlement          |               Free |        Pro $5/mo | Business $19/mo (future) |
| -------------------- | -----------------: | ---------------: | -----------------------: |
| New links/month      |                 30 |              500 |                     5000 |
| Views/link           |                 10 |             1000 |                    10000 |
| Expiry max           |                 7d |              90d |                     365d |
| Core security        |                yes |              yes |                      yes |
| Basic analytics      |                yes |              yes |                      yes |
| Advanced analytics   |                 no |          phase 2 |                  phase 2 |
| File storage         |     future limited |           future |                   future |
| API/webhook          | future limited API |          phase 3 |                  phase 3 |
| Branding/domain/team |                 no | branding phase 4 |         phase 4, 5 seats |

Only advertise shipped capabilities. Phase 1 Pro sells higher limits and history/notifications; test whether value is sufficient before charging. Business not purchasable until delivered. Add-ons later: storage from $2, seats $3, API quota from $5, domain $5, self-hosted license from $199/year; all unvalidated. Avoid lifetime deal until unit economics proven. Example MRR: 100 Pro + 20 Business = $880 gross; not forecast. Model storage, egress, email, payment fees, support, refunds and taxes. Select payment provider after verifying Indonesian merchant eligibility, currencies, recurring billing and tax handling.

## 10. Growth and launch

SEO pages for one-time note, Markdown sharing, password sharing, expiring links; publish only pages with real functionality. Subtle free viewer attribution and create-your-own CTA after reveal/expiry, never obstruct content. Developer documentation and examples after API release. Launch experiment: interview target users, recruit trial cohort, measure repeated usage, test pricing page and collect feedback. Avoid collecting content in analytics. Events: share_created, reveal_success, share_expired, upgrade_started, subscription_active; identifiers pseudonymous and retention limited.

## 11. Nonfunctional requirements

Security: see AGENTS.md; independent review before marketing high-sensitivity use. Availability target 99.9% monthly, p95 reveal API <500ms under tested workload; establish baseline before SLA. Accessibility WCAG 2.2 AA target, responsive 320px+. Privacy: data minimization, clear deletion/export process, no ad trackers in viewer, transparent retention. Operational: backup restore test, incident runbook, abuse handling, billing reconciliation. Localization-ready strings, UTC storage and local display. No regulatory compliance certification claimed.

## 12. Release gates and open decisions

MVP gate: all P0 FR-01–12,14–15 pass; concurrency/security tests, mobile/accessibility review, restore drill, privacy/terms and abuse process. Paid gate: FR-13/16, verified provider, sandbox and production webhook tests, support/refund policy, actual cost model. Phase 2 gate: repeat use and paid demand. Open decisions: existing repository migration, domain availability, payment provider, hosting jurisdiction, legal entity, retention verification, rich text library, exact quotas, analytics consent, guest-to-account migration, recovery UX. Proposed defaults require owner approval; do not treat them as existing implementation.
