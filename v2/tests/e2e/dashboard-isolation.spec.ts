import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { Pool } from 'pg'

type OwnerFixture = {
  userId: string
  workspaceId: string
  contentId: string
  versionId: string
  policyId: string
  shareId: string
  sessionToken: string
  title: string
}

const databaseUrl = process.env.OTV_TEST_DATABASE_URL
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('Set OTV_TEST_DATABASE_URL to an isolated *_test database.')
}

const pool = new Pool({ connectionString: databaseUrl })
const fixtures: OwnerFixture[] = []
const createdGuestShares: Array<{
  tokenDigest: string
  guestBucketDigest: string
}> = []

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

async function seedOwner(label: string): Promise<OwnerFixture> {
  const fixture: OwnerFixture = {
    userId: randomUUID(),
    workspaceId: randomUUID(),
    contentId: randomUUID(),
    versionId: randomUUID(),
    policyId: randomUUID(),
    shareId: randomUUID(),
    sessionToken: randomBytes(32).toString('base64url'),
    title: `Browser ${label} ${randomUUID()}`
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO "Workspace" ("id", "name", "createdAt", "updatedAt")
       VALUES ($1, $2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [fixture.workspaceId, `${label} browser workspace`]
    )
    await client.query(
      `INSERT INTO "User" (
         "id", "email", "passwordHash", "name", "emailVerifiedAt", "updatedAt"
       ) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [
        fixture.userId,
        label === 'Alpha'
          ? 'otv-e2e-operator@example.test'
          : `${fixture.userId}@example.test`,
        'synthetic-browser-test-hash',
        `${label} Browser Owner`
      ]
    )
    await client.query(
      `INSERT INTO "Membership" ("userId", "workspaceId", "role")
       VALUES ($1, $2, 'OWNER'::"MembershipRole")`,
      [fixture.userId, fixture.workspaceId]
    )
    await client.query(
      `INSERT INTO "AuthSession" ("id", "tokenHash", "userId", "expiresAt")
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [randomUUID(), digest(fixture.sessionToken), fixture.userId]
    )
    await client.query(
      `INSERT INTO "Content" ("id", "workspaceId", "kind", "updatedAt")
       VALUES ($1, $2, 'NOTE'::"ContentKind", CURRENT_TIMESTAMP)`,
      [fixture.contentId, fixture.workspaceId]
    )
    await client.query(
      `INSERT INTO "ContentVersion" ("id", "contentId", "title", "body")
       VALUES ($1, $2, $3, 'Synthetic browser test content')`,
      [fixture.versionId, fixture.contentId, fixture.title]
    )
    await client.query(
      `INSERT INTO "AccessPolicy" ("id", "maxViews", "expiresAt", "sessionTtlSec")
       VALUES ($1, 3, CURRENT_TIMESTAMP + INTERVAL '1 day', 600)`,
      [fixture.policyId]
    )
    await client.query(
      `INSERT INTO "ShareLink" (
         "id", "workspaceId", "contentId", "contentVersionId", "policyId",
         "tokenDigest", "managementDigest"
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        fixture.shareId,
        fixture.workspaceId,
        fixture.contentId,
        fixture.versionId,
        fixture.policyId,
        digest(randomBytes(32).toString('base64url')),
        digest(randomBytes(32).toString('base64url'))
      ]
    )
    await client.query('COMMIT')
    fixtures.push(fixture)
    return fixture
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

test.beforeAll(async () => {
  await seedOwner('Alpha')
  await seedOwner('Beta')
})

test('controlled Link warns before redirect and reuses its final view', async ({
  browser,
  baseURL
}) => {
  const creator = await browser.newContext()
  const sender = await creator.newPage()
  const destination = 'https://destination.example.test/private?access=fixture'
  const password = 'link-test-password'
  await sender.goto('/new')
  await sender.getByLabel('Content type').selectOption('LINK')
  await sender.getByLabel('Destination URL').fill(destination)
  await sender.getByLabel('Redirect session limit').selectOption('1')
  await sender.getByLabel('Password').fill(password)
  const published = sender.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/shares'
  )
  await sender.getByRole('button', { name: 'Create link' }).click()
  const publication = await published
  expect(publication.ok()).toBeTruthy()
  const { shareUrl } = await publication.json()
  const token = new URL(shareUrl).pathname.split('/').at(-1)!
  const { value } = (await creator.cookies(baseURL)).find(
    (cookie) => cookie.name === 'otv-guest'
  )!
  const tokenDigest = digest(token)
  createdGuestShares.push({ tokenDigest, guestBucketDigest: digest(value) })

  const views = async () =>
    (
      await pool.query<{ viewsUsed: number }>(
        'SELECT "viewsUsed" FROM "ShareLink" WHERE "tokenDigest" = $1',
        [tokenDigest]
      )
    ).rows[0].viewsUsed
  const recipient = await browser.newContext({
    viewport: { width: 320, height: 720 },
    reducedMotion: 'reduce'
  })
  const viewer = await recipient.newPage()
  await viewer.route(destination, async (route) => {
    expect(await route.request().headerValue('referer')).toBeNull()
    await route.fulfill({
      contentType: 'text/plain',
      body: 'Destination fixture'
    })
  })
  const metadata = viewer.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/view/${token}` &&
      response.request().method() === 'GET'
  )
  await viewer.goto(shareUrl)
  const metadataResponse = await metadata
  expect(await metadataResponse.json()).toEqual({
    kind: 'LINK',
    destinationHost: 'destination.example.test',
    requiresPassword: true,
    resumeSession: false
  })
  await expect(
    viewer.getByText('destination.example.test', { exact: true })
  ).toBeVisible()
  expect(await views()).toBe(0)

  await viewer.getByLabel('Password').fill('incorrect')
  await viewer.getByRole('button', { name: 'Continue to site' }).press('Enter')
  await expect(viewer.locator('main').getByRole('alert')).toHaveText(
    'The password is incorrect.'
  )
  expect(await views()).toBe(0)

  await viewer.getByLabel('Password').fill(password)
  await viewer.getByRole('button', { name: 'Continue to site' }).press('Enter')
  await expect(viewer).toHaveURL(destination)
  expect(await views()).toBe(1)

  await viewer.goto(shareUrl)
  await expect(
    viewer.getByRole('heading', { name: 'Continue to an external site?' })
  ).toBeVisible()
  await expect(viewer.getByLabel('Password')).toHaveCount(0)
  await viewer.getByRole('button', { name: 'Continue to site' }).press('Enter')
  await expect(viewer).toHaveURL(destination)
  expect(await views()).toBe(1)

  const outsider = await browser.newContext()
  const denied = await outsider.newPage()
  await denied.goto(shareUrl)
  await expect(
    denied.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()

  const managementUrl = await sender.getByLabel('Management link').inputValue()
  await sender.goto(managementUrl)
  await sender.getByRole('button', { name: 'Revoke access' }).click()
  await expect(sender.getByText('Revoked', { exact: true })).toBeVisible()
  await viewer.goto(shareUrl)
  await expect(
    viewer.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()
  await outsider.close()
  await recipient.close()
  await creator.close()
})

test.afterAll(async () => {
  if (fixtures.length || createdGuestShares.length) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      for (const share of createdGuestShares) {
        const result = await client.query<{
          id: string
          contentId: string
          policyId: string
        }>(
          `SELECT "id", "contentId", "policyId" FROM "ShareLink"
           WHERE "tokenDigest" = $1`,
          [share.tokenDigest]
        )
        const row = result.rows[0]
        if (row) {
          await client.query('DELETE FROM "AbuseReport" WHERE "shareId" = $1', [
            row.id
          ])
          await client.query(
            `DELETE FROM "AbuseCounter"
             WHERE "bucketDigest" = $1
               AND "kind" = 'ABUSE_REPORT'::"AbuseCounterKind"`,
            [digest(`report:${row.id}`)]
          )
          await client.query('DELETE FROM "AccessEvent" WHERE "shareId" = $1', [
            row.id
          ])
          await client.query(
            'DELETE FROM "AccessSession" WHERE "shareId" = $1',
            [row.id]
          )
          await client.query('DELETE FROM "ShareLink" WHERE "id" = $1', [
            row.id
          ])
          await client.query(
            'DELETE FROM "ContentVersion" WHERE "contentId" = $1',
            [row.contentId]
          )
          await client.query(
            'DELETE FROM "SecretPayload" WHERE "contentId" = $1',
            [row.contentId]
          )
          await client.query('DELETE FROM "AccessPolicy" WHERE "id" = $1', [
            row.policyId
          ])
          await client.query('DELETE FROM "Content" WHERE "id" = $1', [
            row.contentId
          ])
        }
        await client.query(
          `DELETE FROM "AbuseCounter"
           WHERE "bucketDigest" = $1 AND "kind" = 'GUEST_CREATE'::"AbuseCounterKind"`,
          [share.guestBucketDigest]
        )
      }
      await client.query(
        'DELETE FROM "ShareLink" WHERE "id" = ANY($1::text[])',
        [fixtures.map((fixture) => fixture.shareId)]
      )
      await client.query(
        'DELETE FROM "AccessPolicy" WHERE "id" = ANY($1::text[])',
        [fixtures.map((fixture) => fixture.policyId)]
      )
      await client.query('DELETE FROM "User" WHERE "id" = ANY($1::text[])', [
        fixtures.map((fixture) => fixture.userId)
      ])
      await client.query(
        'DELETE FROM "Workspace" WHERE "id" = ANY($1::text[])',
        [fixtures.map((fixture) => fixture.workspaceId)]
      )
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
  await pool.end()
})

test('guest Note reveals once, resumes, then deletes through its management link', async ({
  browser,
  baseURL
}) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const title = `Browser Note ${randomUUID()}`
  const body = `Private browser content ${randomUUID()}`

  await creatorPage.goto('/new')
  await creatorPage.getByLabel('Title').fill(title)
  await creatorPage.getByLabel('Note', { exact: true }).fill(body)
  await creatorPage.getByLabel('View limit').selectOption('1')

  const publishResponsePromise = creatorPage.waitForResponse(
    (response) =>
      response.url().includes('/api/shares') &&
      response.request().method() === 'POST'
  )
  await creatorPage.getByRole('button', { name: 'Create link' }).click()
  const publishResponse = await publishResponsePromise
  expect(publishResponse.ok()).toBeTruthy()
  const published = (await publishResponse.json()) as { shareUrl: string }
  const managementUrl = await creatorPage
    .getByLabel('Management link')
    .inputValue()
  const shareUrl = new URL(published.shareUrl)
  const token = shareUrl.pathname.split('/').at(-1)
  expect(token).toBeTruthy()

  const cookies = await creator.cookies(baseURL)
  const guestCapability = cookies.find((cookie) => cookie.name === 'otv-guest')
  expect(guestCapability).toBeTruthy()
  createdGuestShares.push({
    tokenDigest: digest(token!),
    guestBucketDigest: digest(guestCapability!.value)
  })
  await expect(
    creatorPage.getByRole('heading', { name: 'Your private link is ready.' })
  ).toBeVisible()

  const recipient = await browser.newContext()
  const recipientPage = await recipient.newPage()
  await recipientPage.goto(shareUrl.toString())
  await expect(
    recipientPage.getByRole('button', { name: 'Reveal note' })
  ).toBeVisible()
  await expect(recipientPage.getByText(body, { exact: true })).toHaveCount(0)

  const readState = async () => {
    const result = await pool.query<{
      viewsUsed: number
      sessions: number
      events: number
    }>(
      `SELECT link."viewsUsed",
              (SELECT COUNT(*)::int FROM "AccessSession" session
               WHERE session."shareId" = link."id") AS sessions,
              (SELECT COUNT(*)::int FROM "AccessEvent" event
               WHERE event."shareId" = link."id") AS events
       FROM "ShareLink" link WHERE link."tokenDigest" = $1`,
      [digest(token!)]
    )
    return result.rows[0]
  }

  expect(await readState()).toEqual({ viewsUsed: 0, sessions: 0, events: 0 })
  await recipientPage.getByRole('button', { name: 'Reveal note' }).click()
  await expect(
    recipientPage.getByRole('heading', { name: title })
  ).toBeVisible()
  await expect(recipientPage.getByText(body, { exact: true })).toBeVisible()
  expect(await readState()).toEqual({ viewsUsed: 1, sessions: 1, events: 1 })

  await recipientPage.reload()
  await expect(
    recipientPage.getByRole('heading', { name: title })
  ).toBeVisible()
  await expect(recipientPage.getByText(body, { exact: true })).toBeVisible()
  expect(await readState()).toEqual({ viewsUsed: 1, sessions: 1, events: 1 })

  const otherRecipient = await browser.newPage()
  await otherRecipient.goto(shareUrl.toString())
  await expect(
    otherRecipient.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()

  await otherRecipient.getByText('Report this link').click()
  await otherRecipient.getByLabel('Reason').selectOption('PHISHING')
  const reportResponsePromise = otherRecipient.waitForResponse(
    (response) =>
      response.url().includes('/api/reports') &&
      response.request().method() === 'POST'
  )
  await otherRecipient.getByRole('button', { name: 'Send report' }).click()
  const reportResponse = await reportResponsePromise
  expect(reportResponse.ok()).toBeTruthy()
  await expect(otherRecipient.getByRole('status')).toHaveText(
    'If this link can be reviewed, the report has been received.'
  )

  const operator = await browser.newContext()
  await operator.addCookies([
    {
      name: 'otv-session',
      value: fixtures[0].sessionToken,
      url: baseURL
    }
  ])
  const operatorPage = await operator.newPage()
  await operatorPage.goto('/admin/reports')
  await expect(
    operatorPage.getByRole('heading', { name: 'Abuse reports' })
  ).toBeVisible()
  const reportCard = operatorPage.locator('.report-card')
  await expect(reportCard).toContainText('Phishing or fraud')
  await expect(reportCard).not.toContainText(body)
  await reportCard.getByRole('button', { name: 'Disable share' }).click()
  await expect(reportCard).toContainText('This blocks future reveals')
  await reportCard.getByRole('button', { name: 'Confirm disable' }).click()
  await expect(operatorPage.getByRole('status')).toHaveText(
    'Share disabled and report review recorded.'
  )

  const review = await pool.query<{
    state: string
    activeSessions: number
    action: string
    actorUserId: string
  }>(
    `SELECT link."state",
            (SELECT COUNT(*)::int FROM "AccessSession" session
             WHERE session."shareId" = link."id" AND session."revokedAt" IS NULL)
              AS "activeSessions",
            review."action",
            review."actorUserId"
     FROM "ShareLink" link
     JOIN "AbuseReport" report ON report."shareId" = link."id"
     JOIN "AbuseReportReview" review ON review."reportId" = report."id"
     WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(review.rows).toEqual([
    {
      state: 'REVOKED',
      activeSessions: 0,
      action: 'DISABLE_SHARE',
      actorUserId: fixtures[0].userId
    }
  ])

  const managerPage = await browser.newPage()
  await managerPage.goto(managementUrl)
  await expect(
    managerPage.getByRole('heading', { name: 'Manage access' })
  ).toBeVisible()
  await managerPage.getByRole('button', { name: 'Delete Note' }).click()
  const managerDeleteDialog = managerPage.getByRole('alertdialog', {
    name: 'Delete Note?'
  })
  await expect(managerDeleteDialog).toContainText('immediately blocks access')
  await managerDeleteDialog.getByRole('button', { name: 'Delete Note' }).click()
  await expect(
    managerPage.getByText('Deletion pending', { exact: true })
  ).toBeVisible()

  const deletionState = await pool.query<{
    deleted: boolean
    purged: boolean
    revoked: boolean
    activeSessions: number
  }>(
    `SELECT content."deletedAt" IS NOT NULL AS deleted,
            content."purgedAt" IS NOT NULL AS purged,
            link."state" = 'REVOKED'::"ShareState" AS revoked,
            (SELECT COUNT(*)::int FROM "AccessSession" session
             WHERE session."shareId" = link."id" AND session."revokedAt" IS NULL)
              AS "activeSessions"
     FROM "ShareLink" link
     JOIN "Content" content ON content."id" = link."contentId"
     WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(deletionState.rows[0]).toEqual({
    deleted: true,
    purged: false,
    revoked: true,
    activeSessions: 0
  })

  await recipientPage.reload()
  await expect(
    recipientPage.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()
  await expect(recipientPage.getByText(body, { exact: true })).toHaveCount(0)

  await recipient.close()
  await operator.close()
  await managerPage.close()
  await creator.close()
})

test('creates a Note with a keyboard-only flow at mobile width', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 844 },
    colorScheme: 'light'
  })
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException('Clipboard access denied.', 'NotAllowedError')
        }
      }
    })
  })
  const page = await context.newPage()
  const title = `Keyboard Note ${randomUUID()}`
  const body = 'Keyboard formatted content'

  await page.goto('/new')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'OneTimeView' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Home', exact: true })
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Switch to dark theme' })
  ).toBeFocused()
  await page.keyboard.press('Space')
  await expect(
    page.getByRole('button', { name: 'Switch to light theme' })
  ).toBeFocused()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Content type')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Title')).toBeFocused()
  await page.keyboard.type(title)

  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Write' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Preview' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Markdown source' })
  ).toBeFocused()
  await page.keyboard.press('Tab')
  const richTextButton = page.getByRole('button', { name: 'Rich text' })
  await expect(richTextButton).toBeFocused()
  await expect(richTextButton).toBeEnabled()
  await page.keyboard.press('Enter')

  const toolbarFocusOrder = [
    'Bold',
    'Italic',
    'Heading',
    'Bulleted list',
    'Numbered list',
    'Inline code',
    'Link URL',
    'Remove link'
  ]
  for (const name of toolbarFocusOrder) {
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole(name === 'Link URL' ? 'textbox' : 'button', {
        name
      })
    ).toBeFocused()
  }

  const contentEditor = page.getByRole('textbox', { name: 'Note content' })
  await page.keyboard.press('Tab')
  await expect(contentEditor).toBeFocused()
  await page.keyboard.press('Control+b')
  await page.keyboard.type(body)
  await page.keyboard.press('Control+b')

  await page.keyboard.press('Tab')
  const viewLimit = page.getByLabel('View limit')
  await expect(viewLimit).toBeFocused()
  await viewLimit.press('Home')
  await expect(viewLimit).toHaveValue('1')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Expiration')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Password')).toBeFocused()

  const createButton = page.getByRole('button', { name: 'Create link' })
  await expect(createButton).toBeEnabled()
  const targetHeight = await createButton.evaluate(
    (element) => element.getBoundingClientRect().height
  )
  expect(targetHeight).toBeGreaterThanOrEqual(44)
  const viewportFits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth
  )
  expect(viewportFits).toBe(true)

  await page.keyboard.press('Tab')
  await expect(createButton).toBeFocused()
  const publishResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/shares') &&
      response.request().method() === 'POST'
  )
  await page.keyboard.press('Enter')
  const publishResponse = await publishResponsePromise
  expect(publishResponse.ok()).toBeTruthy()
  const published = (await publishResponse.json()) as { shareUrl: string }
  const token = new URL(published.shareUrl).pathname.split('/').at(-1)
  expect(token).toBeTruthy()

  const cookies = await context.cookies(baseURL)
  const guestCapability = cookies.find((cookie) => cookie.name === 'otv-guest')
  expect(guestCapability).toBeTruthy()
  createdGuestShares.push({
    tokenDigest: digest(token!),
    guestBucketDigest: digest(guestCapability!.value)
  })
  const storedBody = await pool.query<{ body: string }>(
    `SELECT version."body"
     FROM "ShareLink" link
     JOIN "ContentVersion" version ON version."id" = link."contentVersionId"
     WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(storedBody.rows[0]?.body).toBe(`**${body}**`)
  await expect(
    page.getByRole('heading', { name: 'Your private link is ready.' })
  ).toBeVisible()
  const shareLink = page.getByLabel('Share link')
  await page.getByRole('button', { name: 'Copy share link' }).click()
  await expect(page.getByRole('status')).toHaveText(
    'Copy is unavailable. The full link is selected; copy it manually.'
  )
  await expect(shareLink).toBeFocused()
  const selection = await shareLink.evaluate((element) => {
    const input = element as HTMLInputElement
    return {
      start: input.selectionStart,
      end: input.selectionEnd,
      length: input.value.length
    }
  })
  expect(selection.start).toBe(0)
  expect(selection.end).toBe(selection.length)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  await context.close()
})

test('guest Secret stays encrypted and management revokes its exhausted session', async ({
  browser,
  baseURL
}) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const plaintext = `Browser-only Secret ${randomUUID()}`

  await creatorPage.goto('/new')
  await creatorPage.getByLabel('Content type').selectOption('SECRET')
  await creatorPage.getByLabel('Secret text').fill(plaintext)

  const publishRequestPromise = creatorPage.waitForRequest(
    (request) =>
      request.url().includes('/api/shares') && request.method() === 'POST'
  )
  const publishResponsePromise = creatorPage.waitForResponse(
    (response) =>
      response.url().includes('/api/shares') &&
      response.request().method() === 'POST'
  )
  await creatorPage.getByRole('button', { name: 'Create link' }).click()
  const publishRequest = await publishRequestPromise
  const publishResponse = await publishResponsePromise
  expect(publishResponse.ok()).toBeTruthy()

  const submitted = JSON.parse(publishRequest.postData() ?? '{}') as Record<
    string,
    unknown
  >
  expect(submitted.kind).toBe('SECRET')
  expect(submitted).not.toHaveProperty('content')
  expect(submitted).not.toHaveProperty('key')
  expect(JSON.stringify(submitted)).not.toContain(plaintext)
  expect(typeof submitted.nonce).toBe('string')
  expect(typeof submitted.ciphertext).toBe('string')

  const published = (await publishResponse.json()) as { shareUrl: string }
  expect(published.shareUrl).not.toContain('#')
  await expect(
    creatorPage.getByRole('heading', { name: 'Your private link is ready.' })
  ).toBeVisible()
  const completeShareUrl = await creatorPage.locator('#share-url').inputValue()
  const managementUrl = await creatorPage
    .getByLabel('Management link')
    .inputValue()
  const shareUrl = new URL(completeShareUrl)
  expect(shareUrl.hash).toMatch(/^#key=[A-Za-z0-9_-]{43}$/)
  const key = shareUrl.hash.slice('#key='.length)
  const token = shareUrl.pathname.split('/').at(-1)
  expect(token).toBeTruthy()

  const cookies = await creator.cookies(baseURL)
  const guestCapability = cookies.find((cookie) => cookie.name === 'otv-guest')
  expect(guestCapability).toBeTruthy()
  createdGuestShares.push({
    tokenDigest: digest(token!),
    guestBucketDigest: digest(guestCapability!.value)
  })

  const readSecretState = async () => {
    const result = await pool.query<{
      kind: string
      versionBody: string
      nonce: string | null
      ciphertext: string | null
      viewsUsed: number
      sessions: number
      activeSessions: number
      events: number
    }>(
      `SELECT content."kind", version."body" AS "versionBody",
              secret."nonce", secret."ciphertext", link."viewsUsed",
              (SELECT COUNT(*)::int FROM "AccessSession" session
               WHERE session."shareId" = link."id") AS sessions,
              (SELECT COUNT(*)::int FROM "AccessSession" session
               WHERE session."shareId" = link."id"
                 AND session."revokedAt" IS NULL) AS "activeSessions",
              (SELECT COUNT(*)::int FROM "AccessEvent" event
               WHERE event."shareId" = link."id") AS events
       FROM "ShareLink" link
       JOIN "Content" content ON content."id" = link."contentId"
       JOIN "ContentVersion" version ON version."id" = link."contentVersionId"
       LEFT JOIN "SecretPayload" secret ON secret."contentId" = content."id"
       WHERE link."tokenDigest" = $1`,
      [digest(token!)]
    )
    return result.rows[0]
  }

  const stored = await readSecretState()
  expect(stored).toMatchObject({
    kind: 'SECRET',
    versionBody: '',
    viewsUsed: 0,
    sessions: 0,
    events: 0
  })
  expect(stored?.nonce).toBe(submitted.nonce)
  expect(stored?.ciphertext).toBe(submitted.ciphertext)
  expect(JSON.stringify(stored)).not.toContain(plaintext)
  expect(JSON.stringify(stored)).not.toContain(key)

  const missingKey = await browser.newPage()
  let missingKeyRevealPost = false
  missingKey.on('request', (request) => {
    if (request.url().includes('/api/view/') && request.method() === 'POST') {
      missingKeyRevealPost = true
    }
  })
  const missingKeyUrl = new URL(shareUrl)
  missingKeyUrl.hash = ''
  await missingKey.goto(missingKeyUrl.toString())
  await expect(
    missingKey.getByRole('heading', { name: 'Secret key missing' })
  ).toBeVisible()
  expect(missingKeyRevealPost).toBe(false)
  expect(await readSecretState()).toMatchObject({
    viewsUsed: 0,
    sessions: 0,
    events: 0
  })

  const recipient = await browser.newContext()
  const recipientPage = await recipient.newPage()
  const wrongKeyUrl = new URL(completeShareUrl)
  wrongKeyUrl.hash = `#key=${Buffer.alloc(32, 7).toString('base64url')}`
  await recipientPage.goto(wrongKeyUrl.toString())
  await expect(
    recipientPage.getByRole('button', { name: 'Reveal secret' })
  ).toBeVisible()
  await expect(recipientPage.getByText(plaintext, { exact: true })).toHaveCount(
    0
  )
  const revealResponsePromise = recipientPage.waitForResponse(
    (response) =>
      response.url().includes('/api/view/') &&
      response.request().method() === 'POST'
  )
  await recipientPage.getByRole('button', { name: 'Reveal secret' }).click()
  const revealResponse = await revealResponsePromise
  expect(revealResponse.ok()).toBeTruthy()
  const revealBody = await revealResponse.text()
  await expect(recipientPage.locator('.error-message')).toHaveText(
    'This secret could not be decrypted. The view may have been used. If you have the original link, open it in this browser to retry the same view.'
  )
  expect(await readSecretState()).toMatchObject({
    viewsUsed: 1,
    sessions: 1,
    activeSessions: 1,
    events: 1
  })

  await recipientPage.route('**/api/view/**', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const result = await response.json()
    await route.fulfill({
      response,
      json: {
        ...result,
        expiresAt: new Date(Date.now() + 2_000).toISOString()
      }
    })
  })
  const resumeResponsePromise = recipientPage.waitForResponse(
    (response) =>
      response.url().includes('/api/view/') &&
      response.request().method() === 'GET'
  )
  await recipientPage.goto(completeShareUrl)
  await recipientPage.reload()
  const resumeResponse = await resumeResponsePromise
  expect(resumeResponse.ok()).toBeTruthy()
  expect(await resumeResponse.json()).toMatchObject({ resumeSession: true })
  await expect(recipientPage.locator('pre.revealed-note')).toHaveText(plaintext)
  await expect(recipientPage.locator('pre.revealed-note')).toHaveCount(0, {
    timeout: 5_000
  })
  await expect(
    recipientPage.getByRole('heading', { name: 'Access ended' })
  ).toBeVisible()

  expect(revealBody).not.toContain(plaintext)
  expect(revealBody).not.toContain(key)
  expect(JSON.parse(revealBody)).toMatchObject({
    kind: 'SECRET',
    body: '',
    nonce: submitted.nonce,
    ciphertext: submitted.ciphertext
  })
  expect(JSON.stringify(await readSecretState())).toContain(
    submitted.ciphertext
  )
  expect(await readSecretState()).toMatchObject({
    viewsUsed: 1,
    sessions: 1,
    activeSessions: 1,
    events: 1
  })

  await recipientPage.reload()
  await expect(recipientPage.locator('pre.revealed-note')).toHaveText(plaintext)
  expect(await readSecretState()).toMatchObject({
    viewsUsed: 1,
    sessions: 1,
    activeSessions: 1,
    events: 1
  })

  const managementPage = await creator.newPage()
  await managementPage.goto(managementUrl)
  await expect(managementPage.locator('.status-list dd').first()).toHaveText(
    'Exhausted'
  )
  await expect(
    managementPage.getByRole('button', { name: 'Delete Note' })
  ).toHaveCount(0)
  await managementPage.getByRole('button', { name: 'Revoke access' }).click()
  await expect(managementPage.locator('.status-list dd').first()).toHaveText(
    'Revoked'
  )
  expect(await readSecretState()).toMatchObject({
    viewsUsed: 1,
    sessions: 1,
    activeSessions: 0,
    events: 2
  })

  await recipientPage.reload()
  await expect(
    recipientPage.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()
  await expect(recipientPage.getByText(plaintext, { exact: true })).toHaveCount(
    0
  )

  await recipient.close()
  await creator.close()
})

test('enforces the Secret plaintext byte limit in the browser and server', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const secretInput = 'é'.repeat(32_768)
  let publishRequestCount = 0
  page.on('request', (request) => {
    if (request.url().includes('/api/shares') && request.method() === 'POST') {
      publishRequestCount += 1
    }
  })

  await page.goto('/new')
  const origin = new URL(page.url()).origin
  await page.getByLabel('Content type').selectOption('SECRET')
  await page.getByLabel('Secret text').fill('é'.repeat(32_769))
  const createButton = page.getByRole('button', { name: 'Create link' })
  await expect(createButton).toBeEnabled()
  await createButton.click()
  await expect(page.locator('.error-message[role="alert"]')).toHaveText(
    'Secret must be 64 KiB or less.'
  )
  expect(publishRequestCount).toBe(0)

  await page.getByLabel('Secret text').fill(secretInput)
  const publishRequestPromise = page.waitForRequest(
    (request) =>
      request.url().includes('/api/shares') && request.method() === 'POST'
  )
  const publishResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/shares') &&
      response.request().method() === 'POST'
  )
  await createButton.click()
  const publishRequest = await publishRequestPromise
  const publishResponse = await publishResponsePromise
  expect(publishResponse.ok()).toBeTruthy()

  const submitted = JSON.parse(publishRequest.postData() ?? '{}') as {
    kind: string
    nonce: string
    ciphertext: string
  }
  expect(submitted.kind).toBe('SECRET')
  expect(submitted.nonce).toMatch(/^[A-Za-z0-9_-]{16}$/)
  expect(submitted.ciphertext).toMatch(/^[A-Za-z0-9_-]{87403}$/)
  expect(JSON.stringify(submitted)).not.toContain(secretInput)

  const published = (await publishResponse.json()) as { shareUrl: string }
  expect(published.shareUrl).not.toContain('#')
  const token = new URL(published.shareUrl).pathname.split('/').at(-1)
  expect(token).toBeTruthy()
  const cookies = await context.cookies(baseURL)
  const guestCapability = cookies.find((cookie) => cookie.name === 'otv-guest')
  expect(guestCapability).toBeTruthy()
  createdGuestShares.push({
    tokenDigest: digest(token!),
    guestBucketDigest: digest(guestCapability!.value)
  })

  const stored = await pool.query<{
    kind: string
    body: string
    nonce: string
    ciphertext: string
  }>(
    `SELECT content."kind", version."body", secret."nonce", secret."ciphertext"
     FROM "ShareLink" link
     JOIN "Content" content ON content."id" = link."contentId"
     JOIN "ContentVersion" version ON version."id" = link."contentVersionId"
     JOIN "SecretPayload" secret ON secret."contentId" = content."id"
     WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(stored.rows[0]).toMatchObject({
    kind: 'SECRET',
    body: '',
    nonce: submitted.nonce,
    ciphertext: submitted.ciphertext
  })
  expect(stored.rows[0]?.ciphertext).toHaveLength(87_403)
  expect(stored.rows[0]?.ciphertext).not.toContain(secretInput)
  const oversizedEnvelope = await context.request.post(
    new URL('/api/shares', origin).toString(),
    {
      headers: { origin },
      data: {
        kind: 'SECRET',
        nonce: 'A'.repeat(16),
        ciphertext: 'A'.repeat(87_404),
        maxViews: 1,
        expiresInHours: 1
      }
    }
  )
  expect(oversizedEnvelope.status()).toBe(400)
  await expect(oversizedEnvelope.json()).resolves.toMatchObject({
    code: 'INVALID_INPUT'
  })
  await expect(
    page.getByRole('heading', { name: 'Your private link is ready.' })
  ).toBeVisible()

  await context.close()
})

test('expired Note is unavailable to recipients and remains revocable', async ({
  browser,
  baseURL
}) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const body = `Expired browser content ${randomUUID()}`

  await creatorPage.goto('/new')
  await creatorPage.getByLabel('Title').fill(`Expired Note ${randomUUID()}`)
  await creatorPage.getByLabel('Note', { exact: true }).fill(body)

  const publishResponsePromise = creatorPage.waitForResponse(
    (response) =>
      response.url().includes('/api/shares') &&
      response.request().method() === 'POST'
  )
  await creatorPage.getByRole('button', { name: 'Create link' }).click()
  const publishResponse = await publishResponsePromise
  expect(publishResponse.ok()).toBeTruthy()

  const published = (await publishResponse.json()) as { shareUrl: string }
  const shareUrl = new URL(published.shareUrl)
  const token = shareUrl.pathname.split('/').at(-1)
  const managementUrl = await creatorPage
    .getByLabel('Management link')
    .inputValue()
  expect(token).toBeTruthy()

  const cookies = await creator.cookies(baseURL)
  const guestCapability = cookies.find((cookie) => cookie.name === 'otv-guest')
  expect(guestCapability).toBeTruthy()
  createdGuestShares.push({
    tokenDigest: digest(token!),
    guestBucketDigest: digest(guestCapability!.value)
  })

  const expired = await pool.query(
    `UPDATE "AccessPolicy" policy
     SET "expiresAt" = CURRENT_TIMESTAMP - INTERVAL '1 second'
     FROM "ShareLink" link
     WHERE link."policyId" = policy."id" AND link."tokenDigest" = $1
     RETURNING policy."expiresAt"`,
    [digest(token!)]
  )
  expect(expired.rowCount).toBe(1)

  const recipient = await browser.newPage()
  await recipient.goto(shareUrl.toString())
  await expect(
    recipient.getByRole('heading', { name: 'Link unavailable' })
  ).toBeVisible()
  await expect(recipient.getByText(body, { exact: true })).toHaveCount(0)

  await recipient.getByText('Report this link').click()
  await recipient.getByLabel('Reason').selectOption('HARASSMENT')
  const reportResponsePromise = recipient.waitForResponse(
    (response) =>
      response.url().includes('/api/reports') &&
      response.request().method() === 'POST'
  )
  await recipient.getByRole('button', { name: 'Send report' }).click()
  const reportResponse = await reportResponsePromise
  expect(reportResponse.ok()).toBeTruthy()
  await expect(recipient.getByRole('status')).toHaveText(
    'If this link can be reviewed, the report has been received.'
  )
  const report = await pool.query<{ category: string; shareId: string }>(
    `SELECT report."category", report."shareId"
     FROM "AbuseReport" report
     JOIN "ShareLink" link ON link."id" = report."shareId"
     WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(report.rows).toEqual([
    { category: 'HARASSMENT', shareId: expect.any(String) }
  ])

  const usage = await pool.query<{ viewsUsed: number; sessions: number }>(
    `SELECT link."viewsUsed",
            (SELECT COUNT(*)::int FROM "AccessSession" session
             WHERE session."shareId" = link."id") AS sessions
     FROM "ShareLink" link WHERE link."tokenDigest" = $1`,
    [digest(token!)]
  )
  expect(usage.rows[0]).toEqual({ viewsUsed: 0, sessions: 0 })

  const manager = await browser.newPage()
  await manager.goto(managementUrl)
  await expect(manager.locator('.status-list dd').first()).toHaveText('Expired')
  await manager.getByRole('button', { name: 'Revoke access' }).click()
  await expect(manager.locator('.status-list dd').first()).toHaveText('Revoked')

  await creator.close()
  await recipient.close()
  await manager.close()
})

test("dashboard login redirects guests and isolates each owner's shares", async ({
  browser,
  baseURL
}) => {
  const [alpha, beta] = fixtures
  const guest = await browser.newPage()
  await guest.goto('/dashboard')
  await expect(guest).toHaveURL(/\/login$/)
  await guest.close()

  for (const [owner, other] of [
    [alpha, beta],
    [beta, alpha]
  ] as const) {
    const context = await browser.newContext({
      viewport:
        owner === beta
          ? { width: 320, height: 800 }
          : { width: 1280, height: 800 }
    })
    await context.addCookies([
      {
        name: 'otv-session',
        value: owner.sessionToken,
        url: baseURL
      }
    ])
    const page = await context.newPage()
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'My shares' })).toBeVisible()
    await expect(page.locator('.share-count')).toHaveText('1 share')
    await expect(page.getByText(owner.title, { exact: true })).toBeVisible()
    await expect(page.getByText(other.title, { exact: true })).toHaveCount(0)
    const search = page.getByRole('searchbox', { name: 'Search Note titles' })
    if (owner === beta) {
      const showFilters = page.getByRole('button', { name: 'Show filters' })
      const hideFilters = page.getByRole('button', { name: 'Hide filters' })
      await expect(search).toBeHidden()
      await showFilters.focus()
      await page.keyboard.press('Enter')
      await expect(hideFilters).toHaveAttribute('aria-expanded', 'true')
      await search.fill(owner.title)
      await hideFilters.click()
      await expect(search).toBeHidden()
      await showFilters.click()
      await expect(search).toHaveValue(owner.title)
      await page.getByRole('button', { name: 'Apply filters' }).click()
      await expect(
        showFilters.getByText('1 active', { exact: true })
      ).toBeVisible()
      await expect(search).toBeHidden()
      await expect(page.locator('.share-count')).toHaveText('1 share')

      await page.goto('/dashboard?from=invalid')
      await expect(hideFilters).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('alert')).toContainText('Enter valid dates')
      await page.goto('/dashboard')
    } else {
      await expect(search).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Show filters' })
      ).toBeHidden()
    }
    const shareRow = page.locator('.share-row')
    const actionLabels = ['Replace link', 'Revoke access', 'Delete Note']
    for (const label of actionLabels) {
      const action = shareRow.getByRole('button', { name: label, exact: true })
      const tooltip = shareRow
        .locator('.share-action-tooltip')
        .filter({ hasText: label })
      await expect(action.locator('svg')).toBeVisible()
      await action.hover()
      await expect(tooltip).toBeVisible()
      await expect(tooltip).toBeInViewport({ ratio: 1 })
    }
    await page.mouse.move(0, 0)
    const replace = shareRow.getByRole('button', { name: 'Replace link' })
    const replaceTooltip = shareRow.getByText('Replace link', { exact: true })
    await expect(replaceTooltip).toBeHidden()
    await shareRow.locator('summary').focus()
    await page.keyboard.press('Tab')
    await expect(replace).toBeFocused()
    await expect(replaceTooltip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(replaceTooltip).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(replace).toHaveAttribute('aria-expanded', 'true')
    await expect(
      shareRow.getByRole('button', { name: 'Confirm replacement' })
    ).toBeVisible()
    await shareRow.getByRole('button', { name: 'Cancel' }).click()
    await expect(replace).toHaveAttribute('aria-expanded', 'false')
    if (owner === beta) {
      const operatorApiStatus = await page.evaluate(async () => {
        const response = await fetch('/api/admin/reports')
        return response.status
      })
      expect(operatorApiStatus).toBe(404)
    }
    if (owner === alpha) {
      const deleteButton = page.getByRole('button', { name: 'Delete Note' })
      const deleteDialog = page.getByRole('alertdialog', {
        name: 'Delete Note?'
      })
      await deleteButton.focus()
      await page.keyboard.press('Enter')
      await expect(
        deleteDialog.getByRole('button', { name: 'Cancel' })
      ).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(deleteDialog).toBeHidden()
      await expect(deleteButton).toBeFocused()
      await page.keyboard.press('Enter')
      await deleteDialog.getByRole('button', { name: 'Delete Note' }).click()
      const deletedShare = page.locator('.share-row').filter({
        hasText: 'Deleted Note'
      })
      await expect(deletedShare).toContainText('Deletion pending')
      await expect(deletedShare).toContainText('0 of 3 views')

      const deletion = await pool.query<{ deleted: boolean; purged: boolean }>(
        `SELECT "deletedAt" IS NOT NULL AS deleted,
                "purgedAt" IS NOT NULL AS purged
         FROM "Content" WHERE "id" = $1`,
        [owner.contentId]
      )
      expect(deletion.rows[0]).toEqual({ deleted: true, purged: false })
    }
    await context.close()
  }
})
