# OneTimeView — UI/UX & Design System

Version 1.0 | Status: proposed | Default UI language: English

## 1. Direction

Brand: OneTimeView. Tagline: Share more. Leave less behind. A calm, minimal, professional utility that feels trustworthy rather than like a hacker dashboard. Prioritize the content and access controls. Avoid padlock wallpaper, neon gradients, fake security badges and excessive animation. Use the approved document-and-disappearing-pixels mark from `../assets/images/logo.png`, paired with the OneTimeView wordmark. Use `../assets/images/logo_whitebg.png` only when a white background is required. Keep the mark compact in navigation and visible in the public page footer. Wordmark stays in sentence case.

## 2. Tokens

Use semantic CSS variables; light default, dark follows system with manual override. Verify contrast on actual combinations (WCAG AA 4.5:1 normal text, 3:1 large text/UI boundaries where applicable).

The sun and moon button switches between light and dark in public navigation, the editor, the dashboard and account settings. The app follows the device preference until the user selects a theme. The selected theme applies across the site and is saved in the current browser.

| Token      | Light   | Dark    |
| ---------- | ------- | ------- |
| background | #F7F8FA | #101318 |
| surface    | #FFFFFF | #181D25 |
| text       | #17212F | #F1F5F9 |
| muted      | #526174 | #A7B3C4 |
| border     | #D5DCE5 | #394454 |
| primary    | #2457D6 | #91B0FF |
| on-primary | #FFFFFF | #101318 |
| success    | #176B46 | #72D9A6 |
| warning    | #8A4B08 | #F6C177 |
| danger     | #B42318 | #FF9B95 |
| focus      | #2457D6 | #91B0FF |

Typography uses the system sans stack, with system monospace for code. Body text is 16 px, form labels 14 px and supporting copy 13–14 px. Page headings use weight 600 and the home display uses 500. Align spacing to a 4 px grid. Use 8 px corners for controls and 12 px corners for standard panels. Icon buttons use an 18 px outline and a visible focus ring. Keep status text visible beside semantic color.

The visual direction comes from a private document and its access record. Keep the approved wordmark and blue accent. Use a compact summary with tabular figures where view limits, usage or expiry matter. The homepage shows example policy values in a static preview. The editor gives the access rules their own panel beside the note on desktop and below the editor on smaller screens. The public header uses a disclosure menu at 700 px and below.

## 3. Responsive layout

320–639 mobile: single column, 16px gutters, bottom sticky primary action only when it does not obscure keyboard/content. 640–1023 tablet: 24px gutters, collapsible sidebar. 1024+ desktop: 240px dashboard sidebar, 32px gutters, max content width 1280px. Marketing max 1200px; viewer reading width 720px; editor split pane at >=1024px. Minimum target 44px where practical. Tables become cards or horizontally scroll with accessible labels. No horizontal page overflow at 320px.

## 4. Navigation and routes

Public: /, /faq, /privacy, /terms, /one-time-note, /markdown-sharing, /password-sharing, /expiring-link. The /pricing route remains directly accessible but stays out of navigation and sitemap until surfaced. Auth: /login, /register, /forgot-password. App: /new, /dashboard, /dashboard/shares/[id], /settings/profile, /settings/billing. Viewer: /v/[token] (secret key fragment client-only). Guest management: /manage/[capability] with no-store/no-referrer. Future navigation items hidden until shipped, not disabled upsells everywhere.

## 5. Marketing homepage

Header: wordmark, How it works, FAQ, account link, Create a link. Keep Pricing out of navigation and remove links to `/pricing` until it is ready to surface. The account link is Dashboard when the session is active and Sign in for guests. Use the same header on public information pages. Hero: headline “Share it. Control it.” Supporting text: “Create a private link with a view limit and expiration. No account needed to get started.” Primary CTA Create a private link; secondary How it works. Show interactive-looking but non-sensitive sample card with 3 views and 24h expiration. Then three steps (Create, Set rules, Share), use cases for developers/freelancers/agencies, honest security explanation, pricing preview, FAQ and final CTA. Footer legal/support. No invented customer logos, testimonials, audit badges or claims. Pricing cards show only shipped features, billing cadence and limits clearly.

## 6. Create flow

Desktop layout:

```text
[Wordmark]                              [Sign in]
Create a private link
[Note | Secret]
+--------------------------+----------------------+
| Title (optional, Note)   | Access settings      |
| Editor / Preview         | View limit           |
| Content                  | Expiration           |
|                          | Password (optional)  |
|                          | Policy summary       |
+--------------------------+----------------------+
[Privacy explanation]                [Create link]
```

Mobile: type selector → editor → settings → summary → action. Note supports source/preview and accessible rich text toolbar (bold, italic, heading, list, link, code). No external images in MVP. Secret uses plain textarea, optional show/hide, no autosave or local persistence. Explain client encryption and key loss before publish. Default values from PRD; presets 1/3/5 views and 1h/24h/7d subject to plan. Custom numeric input with inline limits. Password field reveal toggle and clear instructions to send separately. Policy summary uses natural language. Show character/byte limit, validation on blur and submit, preserve unsent input in memory on transient failure. Warn on navigating away from unsaved content. Disable duplicate submission; loading label “Creating link…”.

### Success screen

Headline “Your private link is ready.” Share URL with copy button, expiration and remaining views. Guest management URL in separate warning card: “Keep this management link private. It cannot be recovered.” Secret warning: “The full link contains the decryption key. Anyone with it may attempt access.” No raw URL sent to analytics. Copy success toast and selectable fallback. Actions: create another, dashboard if signed in. Do not automatically open the viewer and consume a view.

## 7. Recipient viewer

Distraction-free layout; generic metadata and no third-party scripts. Before reveal: neutral card “A private item has been shared with you.” Explain that opening uses one view; optional password; CTA “Reveal content”. Never display secret title or preview. Missing key fragment detected before reveal for secret mode. After reveal: content in readable article, session countdown, optional copy for text, clear close action; code blocks horizontally scroll, long URLs wrap. Countdown uses server expiry, not an authorization source. On expiry clear visible content where possible; explain copies cannot be recalled. No false screenshot blocking. Footer attribution only where appropriate; CTA to create own link after content or unavailable screen.

Viewer states: initial, password required, invalid password, revealing, revealed, session expired, unavailable, missing key, decrypt failed, network failure, rate limited. Generic unavailable copy: “This link is no longer available. Ask the sender for a new link.” Do not disclose private state to unauthorized recipients. For ambiguous network failures retry same idempotency key. Screen reader announces errors and reveal result; focus moves to heading on reveal.

## 8. Dashboard

Sidebar: Overview, My shares, Settings, Billing; bottom usage meter. Header primary New share. Overview metrics: active links, successful views, expiring soon, monthly usage; no invented unique viewers. Share list columns: title/type, status, views used/max, expiry, created, actions. Filters type/status/date; search title only for normal notes; pagination server-side. Secret title generic. Detail: policy summary, event timeline, revoke/delete controls, copy link if available, create replacement link if not. No secret plaintext in dashboard. Status badges with text and icon: Active green, Exhausted amber, Expired neutral, Revoked red, Destroyed neutral. Revoke confirmation explains immediate denial of future requests; delete confirmation explains retention and irreversibility. Empty state “No shares yet” with Create link CTA; skeleton, error/retry and no-results states.

Share rows use icon buttons for Replace link, Revoke access and Delete Note. Each button has a screen reader label and a tooltip on hover and keyboard focus. Confirmation panels use visible text to describe the action and its effect.

## 9. Account and billing

Simple auth forms with password manager support, visible labels and inline errors. Settings: profile, timezone, theme, notification preferences, account deletion/export request. Billing: current plan, usage, renewal date, upgrade/downgrade and portal; explain existing links retain policies on downgrade. Checkout hosted by verified provider. States pending, active, past due, canceled; never show payment success until verified. No dark patterns, hidden cancellation or preselected extras.

## 10. Components and behavior

Button primary/secondary/ghost/destructive with hover, focus, disabled, loading. Input, textarea, select, segmented control, checkbox, switch, password field, numeric stepper, date/time picker, badge, card, dialog, drawer, tooltip, toast, skeleton, table, pagination, empty state, error banner, usage meter, policy summary, copy field, countdown, Markdown viewer, event timeline. All have keyboard access, semantic labels, focus-visible outline, and light/dark states. Dialog traps focus and restores it; escape closes noncritical overlays. Toasts use polite live region; persistent errors inline. Never use color alone for status. Avoid tooltips as sole explanation.

## 11. Motion and accessibility

Microinteractions 120–180ms ease-out; dialog 180–240ms opacity/translate <=8px; no layout-shifting animations. Reveal transition 150ms fade, no dramatic destruction animation. Respect prefers-reduced-motion; no autoplay, parallax or flashing. Use semantic landmarks, skip link, logical tab order, heading hierarchy, visible focus, screen-reader labels and accessible editor controls. Do not announce countdown every second; announce meaningful thresholds. Test keyboard-only, screen reader, 200% zoom, 320px viewport and both themes.

## 12. Copy and trust

Tone: short, calm, factual. Use “view” only with explanation that it means an authorized session. Distinguish encrypted secret from ordinary note. Say “Access expires” rather than “Nobody can ever see this again.” Never claim screenshot prevention, anonymous identity, guaranteed deletion from all backups or audited encryption without evidence. Errors provide next action without leaking information. Use localized date/time with timezone tooltip; relative times supplemented by absolute date.

## 13. Future screens

Phase 2: file upload progress, validation, viewer toolbar, watermark, page builder with template preview, redirect warning. Phase 3: developer dashboard, scoped API key creation shown once, webhook logs with redaction, docs/code examples. Phase 4: workspace switcher, members/roles, domain verification, audit timeline, request builder and submission inbox. Each follows same tokens and accessibility; no implementation until approved.

## 14. Design acceptance checklist

Create/reveal/manage journey works at mobile and desktop; all states designed; no secret leakage in preview/telemetry; contrast and keyboard tested; copy and expiry semantics match PRD; reduced motion supported; no unshipped features advertised. Proposed visual direction and tokens require owner approval; no rendered mockups or brand assets included in this document.
