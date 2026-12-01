import { createHash, randomUUID } from 'node:crypto'
import {
  expect,
  test,
  type APIRequestContext,
  type Page
} from '@playwright/test'
import { Pool } from 'pg'

const databaseUrl = process.env.OTV_TEST_DATABASE_URL
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error('Set OTV_TEST_DATABASE_URL to an isolated *_test database.')
}

const mailpitOrigin =
  process.env.OTV_TEST_MAILPIT_URL || 'http://127.0.0.1:8026'
const pool = new Pool({ connectionString: databaseUrl })
const createdEmails: string[] = []

test.use({ trace: 'off' })

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

async function readEmail(recipient: string, expectedText: string) {
  let message = ''
  await expect
    .poll(
      async () => {
        const url = new URL('/view/latest.txt', mailpitOrigin)
        url.searchParams.set('query', `to:${recipient}`)
        const response = await fetch(url)
        message = response.ok ? await response.text() : ''
        return message.includes(expectedText)
      },
      { timeout: 15_000, intervals: [250, 500, 1_000] }
    )
    .toBe(true)
  return message
}

function extractLink(message: string, pathname: string) {
  const candidate = message
    .match(/https?:\/\/[^\s<>]+/g)
    ?.map((value) => value.replace(/[),.]$/, ''))
    .find((value) => new URL(value).pathname === pathname)
  if (!candidate) throw new Error(`Expected an email link for ${pathname}.`)
  return new URL(candidate)
}

async function openEmailLink(page: Page, link: URL) {
  await page.goto(link.toString())
  await expect
    .poll(() => {
      const current = new URL(page.url())
      return current.pathname === link.pathname && current.hash === ''
    })
    .toBe(true)
}

async function postToken(
  request: APIRequestContext,
  origin: string,
  path: string,
  token: string,
  password?: string
) {
  return request.post(new URL(path, origin).toString(), {
    headers: { origin },
    data: password ? { token, password } : { token }
  })
}

test.afterAll(async () => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const accounts = await client.query<{ id: string; email: string }>(
      'SELECT "id", "email" FROM "User" WHERE "email" = ANY($1::text[])',
      [createdEmails]
    )
    const workspaces = await client.query<{ id: string }>(
      `SELECT membership."workspaceId" AS id
       FROM "Membership" membership
       JOIN "User" account ON account."id" = membership."userId"
       WHERE account."email" = ANY($1::text[])`,
      [createdEmails]
    )
    await client.query('DELETE FROM "User" WHERE "email" = ANY($1::text[])', [
      createdEmails
    ])
    await client.query('DELETE FROM "Workspace" WHERE "id" = ANY($1::text[])', [
      workspaces.rows.map((workspace) => workspace.id)
    ])
    const rateLimitBuckets = accounts.rows.flatMap((account) => [
      `verify:${account.id}`,
      digest(`reset:${account.email}`)
    ])
    await client.query(
      `DELETE FROM "AbuseCounter"
       WHERE "kind" = 'EMAIL_TOKEN_REQUEST'::"AbuseCounterKind"
         AND "bucketDigest" = ANY($1::text[])`,
      [rateLimitBuckets]
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
    await pool.end()
  }

  for (const email of createdEmails) {
    const url = new URL('/api/v1/search', mailpitOrigin)
    url.searchParams.set('query', `to:${email}`)
    const response = await fetch(url, { method: 'DELETE' })
    if (!response.ok) throw new Error('Could not remove synthetic test email.')
  }
})

test('verification and password recovery consume tokens and revoke old sessions', async ({
  browser,
  baseURL,
  request
}) => {
  test.setTimeout(120_000)
  const email = `otv-recovery-${randomUUID()}@example.test`
  const initialPassword = `Initial-${randomUUID()}-Pass!`
  const replacementPassword = `Updated-${randomUUID()}-Pass!`
  createdEmails.push(email)

  const accountContext = await browser.newContext()
  const accountPage = await accountContext.newPage()
  await accountPage.goto('/register')
  await accountPage.getByLabel('Name').fill('Synthetic Recovery Account')
  await accountPage.getByLabel('Email').fill(email)
  await accountPage.getByLabel('Password').fill(initialPassword)
  await accountPage.getByRole('button', { name: 'Create account' }).click()
  await expect(accountPage).toHaveURL(/\/dashboard$/)

  await accountPage
    .getByRole('button', { name: 'Send verification email' })
    .click()
  await expect(accountPage.getByRole('status')).toHaveText(
    'Check your inbox for a verification link.'
  )
  const verifyEmail = await readEmail(
    email,
    'Verify your email address using this link.'
  )
  const verifyLink = extractLink(verifyEmail, '/verify-email')
  const verifyToken = new URLSearchParams(verifyLink.hash.slice(1)).get('token')
  expect(verifyToken !== null && /^[A-Za-z0-9_-]{43}$/.test(verifyToken)).toBe(
    true
  )
  expect(verifyLink.search).toBe('')

  await openEmailLink(accountPage, verifyLink)
  await accountPage.getByRole('button', { name: 'Verify email' }).click()
  await expect(accountPage.getByRole('status')).toHaveText(
    'Email verified. Thank you.'
  )

  const verificationState = await pool.query<{
    emailVerifiedAt: Date | null
    usedAt: Date | null
  }>(
    `SELECT account."emailVerifiedAt", token."usedAt"
     FROM "User" account
     JOIN "EmailToken" token ON token."userId" = account."id"
     WHERE account."email" = $1
       AND token."digest" = $2
       AND token."kind" = 'VERIFY_EMAIL'::"EmailTokenKind"`,
    [email, digest(verifyToken!)]
  )
  expect(verificationState.rows).toHaveLength(1)
  expect(verificationState.rows[0].emailVerifiedAt).toBeInstanceOf(Date)
  expect(verificationState.rows[0].usedAt).toBeInstanceOf(Date)
  const repeatedVerification = await postToken(
    request,
    baseURL!,
    '/api/auth/verify-email',
    verifyToken!
  )
  expect(repeatedVerification.status()).toBe(400)

  const recoveryContext = await browser.newContext()
  const recoveryPage = await recoveryContext.newPage()
  await recoveryPage.goto('/forgot-password')
  await recoveryPage.getByLabel('Email').fill(email)
  await recoveryPage.getByRole('button', { name: 'Send reset link' }).click()
  await expect(recoveryPage.getByRole('status')).toHaveText(
    'If an account matches this email, a reset link will be sent.'
  )
  const resetEmail = await readEmail(
    email,
    'Use this link to choose a new password.'
  )
  const resetLink = extractLink(resetEmail, '/reset-password')
  const resetToken = new URLSearchParams(resetLink.hash.slice(1)).get('token')
  expect(resetToken !== null && /^[A-Za-z0-9_-]{43}$/.test(resetToken)).toBe(
    true
  )
  expect(resetLink.search).toBe('')

  await openEmailLink(recoveryPage, resetLink)
  await recoveryPage.getByLabel('New password').fill(replacementPassword)
  await recoveryPage.getByRole('button', { name: 'Update password' }).click()
  await expect(recoveryPage.getByRole('status')).toHaveText(
    'Password changed. Sign in with your new password.'
  )

  const resetState = await pool.query<{
    passwordHash: string
    sessions: number
    usedAt: Date | null
  }>(
    `SELECT account."passwordHash",
            (SELECT COUNT(*)::int FROM "AuthSession" session
             WHERE session."userId" = account."id") AS sessions,
            token."usedAt"
     FROM "User" account
     JOIN "EmailToken" token ON token."userId" = account."id"
     WHERE account."email" = $1
       AND token."digest" = $2
       AND token."kind" = 'RESET_PASSWORD'::"EmailTokenKind"`,
    [email, digest(resetToken!)]
  )
  expect(resetState.rows).toHaveLength(1)
  expect(resetState.rows[0].passwordHash).not.toBe(initialPassword)
  expect(resetState.rows[0].passwordHash).not.toBe(replacementPassword)
  expect(resetState.rows[0].sessions).toBe(0)
  expect(resetState.rows[0].usedAt).toBeInstanceOf(Date)

  const repeatedReset = await postToken(
    request,
    baseURL!,
    '/api/auth/reset-password',
    resetToken!,
    replacementPassword
  )
  expect(repeatedReset.status()).toBe(400)

  await accountPage.goto('/dashboard')
  await expect(accountPage).toHaveURL(/\/login$/)
  await accountPage.goto('/')
  await expect(accountPage.getByRole('link', { name: 'Sign in' })).toBeVisible()

  await recoveryPage.goto('/')
  const navigation = recoveryPage.getByRole('navigation', {
    name: 'Main navigation'
  })
  await navigation.getByRole('link', { name: 'Sign in' }).click()
  await recoveryPage.getByLabel('Email').fill(email)
  await recoveryPage.getByLabel('Password').fill(replacementPassword)
  await recoveryPage.getByRole('button', { name: 'Sign in' }).click()
  await expect(recoveryPage).toHaveURL(/\/dashboard$/)

  await recoveryPage.getByRole('link', { name: 'OneTimeView' }).click()
  await expect(recoveryPage).toHaveURL(/\/$/)
  const dashboardLink = navigation.getByRole('link', { name: 'Dashboard' })
  await expect(dashboardLink).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
  await recoveryPage.reload()
  await expect(dashboardLink).toBeVisible()
  await recoveryPage.setViewportSize({ width: 320, height: 800 })
  await expect(dashboardLink).toBeHidden()
  const mobileMenu = recoveryPage.getByText('Menu', { exact: true })
  await mobileMenu.focus()
  await recoveryPage.keyboard.press('Enter')
  await expect(dashboardLink).toBeInViewport({ ratio: 1 })
  await expect(navigation.getByRole('link', { name: 'Pricing' })).toHaveCount(0)
  await recoveryPage.keyboard.press('Enter')
  await expect(dashboardLink).toBeHidden()
  await recoveryPage.setViewportSize({ width: 1280, height: 800 })
  await expect(navigation.getByRole('link', { name: 'Pricing' })).toHaveCount(0)
  await dashboardLink.click()
  await expect(recoveryPage).toHaveURL(/\/dashboard$/)
  await expect(
    recoveryPage.getByRole('heading', { name: 'My shares' })
  ).toBeVisible()

  await recoveryPage.goto('/login')
  await expect(recoveryPage).toHaveURL(/\/dashboard$/)
  await recoveryPage.getByRole('button', { name: 'Sign out' }).click()
  await expect(recoveryPage).toHaveURL(/\/$/)
  await expect(navigation.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect(dashboardLink).toHaveCount(0)
  await recoveryPage.goto('/dashboard')
  await expect(recoveryPage).toHaveURL(/\/login$/)

  await accountContext.close()
  await recoveryContext.close()
})
