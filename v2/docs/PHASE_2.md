# Phase 2 development

On 2026-12-02 the owner approved Phase 2 development before the commercial validation gate. PRD §12 still governs public release.

## Link

Status: implemented and enabled in local development. Chromium verifies the 320 px warning, keyboard confirmation, wrong-password rejection, same-session retry, final-view denial in a new browser, revocation, and no outbound referrer.

Apply the additive `ContentKind.LINK` migration before enabling `OTV_ENABLE_LINK_SHARING=true` in development. The switch controls creation. Previously issued links keep their policy when creation is disabled.

Reuse workspace ownership, immutable versions, share quotas, password policy and the atomic reveal transaction. Store the validated destination in the pinned version. The viewer's metadata response may expose the normalized host and port to a bearer of an active link. The HTML preview stays generic. The recipient confirms the external destination before a same-origin POST. A successful response authorizes one navigation. Refresh and navigation back require another explicit confirmation. A retry with a valid session reuses the same view.

Threats include phishing, misleading host text, unsafe schemes, browser-triggered redirects from previews, token leakage through referrers and server-side requests to attacker-controlled URLs. Show the parsed ASCII host, reject credentials and ambiguous URL syntax, accept only HTTP and HTTPS, send no referrer, and never fetch the destination server-side. Use existing reports and operator disable. An external site can change or redirect after the recipient leaves. A recipient can copy the URL and visit it directly.

Acceptance: unsafe destinations fail before creation consumes quota. GET exposes no path, query or fragment and consumes no views. A wrong password consumes no views. The final view has one winner, while a retry in its authorized browser reuses that view. Revoke and expiry block subsequent authorization. Verify the warning and confirmation by keyboard at mobile width and verify the destination receives no referrer.

## File

Status: the private S3 service and malware scanner run in local development. The storage smoke check wrote, read and deleted a synthetic object with signed requests. An unsigned read was denied. The scanner accepted a benign fixture and detected the standard EICAR test fixture. Upload, application authorization and cleanup are pending.

The owner approved PDF, JPEG and PNG up to 10 MB (10,000,000 bytes). Keep file bytes for 24 hours for guest shares and 30 days for account shares after the share expires or the creator deletes it. Deletion denies new reads immediately.

The development Compose file starts an authenticated SeaweedFS S3 endpoint and ClamAV on loopback. Set `OTV_FILE_S3_ACCESS_KEY` and `OTV_FILE_S3_SECRET_KEY` in the ignored local `.env` before running `docker compose -p otv-files-dev -f docker-compose.files-dev.yml up -d`. The scanner must have a loaded signature database before it can check uploads.

- [SeaweedFS S3 setup](https://github.com/seaweedfs/seaweedfs#quick-start)
- [ClamAV scanner protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)

Keep uploads in private quarantine until size, type and malware checks pass. A workspace owns each file and its immutable object version. Stream only after checking the live share and bound session. Recheck scope on every request, including range and download requests. Quotas apply to stored and in-flight bytes.

Threats include malicious files, MIME confusion, oversize and concurrent uploads, cross-workspace object lookup, replay of direct storage URLs, and orphaned objects. Use generated object keys, deny access during pending or failed scans, and prevent active content from running in the app origin. Track retries and reconcile object deletion with database state.

Acceptance: pending or blocked files never stream. Type/size mismatches and cross-workspace requests fail. Range requests reuse the same session. Revocation denies subsequent reads. Concurrent uploads cannot exceed quota. Retry after partial upload, scan failure and purge without leaving an accessible object.

## Page

Status: design. The attachment path depends on the File authorization and retention workflow.

Use a structured template with brand colors, safe text, cover, attachments and one CTA. Pin the page and attachment versions. Reuse the viewer's session and the File authorization path for attachments. Make the CTA and advanced analytics follow the destination and consent policies.

Threats include script injection, unsafe CTA schemes, remote tracking assets, attachment ID substitution and analytics without consent. Use the safe renderer, server-validated template fields, private assets and workspace-scoped relations. Keep content out of preview metadata and analytics.

Acceptance: preview and reveal render the same pinned version. Embedded scripts and unsafe CTA schemes fail validation. Attachment access is denied before reveal and after revocation. Reject cross-workspace attachment IDs. Check mobile layout, keyboard use and contrast. Optional analytics stay off until valid consent is recorded.
