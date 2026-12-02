# OneTimeView 2.0

Next.js application and PostgreSQL data model for the Phase 1 product. The legacy application remains in the parent directory. The v2 development database listens on `127.0.0.1:5434` and uses a separate Docker volume.

## Local development

Requirements are Node.js 22.12 or newer and Docker Compose.

```sh
cp .env.example .env
```

Replace `SESSION_SECRET` with at least 32 random bytes. Start PostgreSQL and Mailpit, install dependencies, and apply migrations.

```sh
docker compose up -d
npm ci
npm run db:generate
npm run db:deploy
npm run dev
```

The app runs at `http://localhost:3001`. Mailpit captures account email at `http://localhost:8025`. It does not deliver mail outside the development environment.

## Useful commands

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run db:migrate -- --name describe_change
npm run db:deploy
```

For PostgreSQL integration and browser tests, start the isolated test database and Mailpit services. The test runner applies migrations only to the `_test` database. The browser runner sends test email to Mailpit on port 1026 and reads messages through its HTTP API on port 8026.

```sh
docker compose -p onetimeview-v2-test -f docker-compose.test.yml up -d --wait
OTV_TEST_DATABASE_URL='postgresql://onetimeview_test:local-test-only@localhost:5435/onetimeview_v2_test?schema=public' npm run test:integration
OTV_TEST_DATABASE_URL='postgresql://onetimeview_test:local-test-only@localhost:5435/onetimeview_v2_test?schema=public' npm run test:e2e
docker compose -p onetimeview-v2-test -f docker-compose.test.yml down -v
```

The browser tests launch a local Next.js server on a free loopback port. They cover guest Note creation, inert metadata preview, explicit reveal, same-browser retry without a second view, denial after quota exhaustion in a different browser, Secret ciphertext-only requests and storage, fragment-only keys, missing-key denial before reveal, browser decryption and retry, guest dashboard redirect, and two-owner workspace isolation. The account recovery journey verifies the email token, consumes a password reset token once, revokes old sessions, and signs in with the new password using messages captured by the isolated Mailpit service. Tests use synthetic rows in the `_test` database and remove them after the run. CI installs Playwright's Chromium headless shell before running this suite.

The container listens on port 3000. Provide `DATABASE_URL`, `APP_ORIGIN`, `SESSION_SECRET`, and SMTP settings at runtime. Production migrations run as a separate release step. The container does not run migrations at startup.

The application image includes ClamAV and an initial signature database. The standard server command starts ClamAV and FreshClam as the application user. The scanner listens on `/run/clamav/clamd.sock` inside the container. FreshClam updates signatures through `database.clamav.net`. To keep updated signatures across container replacements, mount a named volume at `/var/lib/clamav`. The upload workflow still needs to call the scanner.

## Scheduled purge

The application image includes `scripts/purge.mjs`. Configure the hosting scheduler to run `node scripts/purge.mjs` every 15 minutes. Set `APP_ORIGIN` and `PURGE_JOB_SECRET` from the deployment secret manager. The secret must be separate from other credentials and contain at least 32 random bytes. Set `ABUSE_OPERATOR_EMAILS` to a comma-separated list of verified operator account emails. The runner accepts HTTPS origins; HTTP is allowed only for localhost during development. It refuses redirects and never prints the secret or response body. A successful run prints content, expired-session, expired-token, closed-rate-limit-window, and reviewed-report counts. A batch examines up to 200 content records and 500 records of each operational type, so a full batch is processed again at the next scheduled run. Reviewed reports and their audit record are deleted after 90 days; unreviewed reports remain queued.

The worker enforces Note and Secret retention. Scheduling bounds normal purge lag to the interval, but does not prove purge timing during an outage. Monitor failed runs and purge backlog. Verify actual backup retention with the provider before publishing deletion or erasure claims.

## Current implementation boundary

Guest Note and Secret creation, access rules, recipient reveal, link management, registration, login, email verification, password reset, and a basic owner dashboard are implemented. Secret text is encrypted in the browser with AES-GCM. The server stores the ciphertext and nonce. The key stays in the share URL fragment. This is an initial implementation and still needs security review and broader browser verification.

The Note editor has Markdown source, preview and rich-text modes with a loss guard before rich-text conversion. StarterKit now configures its bundled Link extension once, with the existing safe URL allowlist. The owner dashboard has workspace-scoped type/status/date filters, Note-title search, pagination, monthly Free usage, and a bounded event timeline. Owners can replace an eligible active Note link; replacement keeps expiry, password and remaining views, consumes one monthly share, and revokes the old link and sessions atomically. The generated URL stays visible until the owner copies it or refreshes the dashboard. Account settings support name and password changes; password changes revoke other sessions. A protected purge worker enforces the approved Note and Secret retention clocks; a provider-neutral runner is included for a hosting scheduler, which is not configured yet. Abuse reports have a restricted review queue for verified emails listed in `ABUSE_OPERATOR_EMAILS`; review and disable audit records purge 90 days after review. Deletion tombstones, account deletion/export, timezone/theme preferences, legal pages, billing, and creator notifications are pending. Tombstone retention policy waits until the backup provider's maximum restorable age is verified. Production SMTP, actual backup retention, proxy behavior, and deployment settings are not configured here. Vitest covers Markdown validation/rendering and account password hashing. PostgreSQL tests cover inert metadata preview, expiry denial, concurrent idempotent reveal reuse, same-browser refresh after quota exhaustion, rejection of a different browser, final-view contention, rollback after event persistence failure, management revocation, workspace mismatch rejection, foreign-workspace denial for revoke/delete/replacement, dashboard isolation for two authenticated workspaces, incomplete active Secret rejection, and a valid one-link Secret lifecycle, guest and account Note retention cutoffs, and the one-hour Secret session-grace purge. Chromium browser tests verify guest Note publish, inert preview, reveal, same-browser retry, denial after quota exhaustion in another browser, Secret publish with ciphertext-only requests/storage and fragment-only keys, missing-key denial, recipient-side decryption and same-browser retry, management revocation after exhaustion with session invalidation, guest dashboard redirect, and dashboard isolation for two authenticated owners. Browser coverage verifies Note deletion through both the guest management link and authenticated owner dashboard, plus expired-link denial, zero view consumption, fixed-category report receipt and allowlisted operator review that hides Note content, records the verified operator and revokes access. It checks the pending deletion state, deletion timestamp, revoked link and sessions, and unavailable response after recipient reload. Exact-time boundaries and accessibility remain open.
