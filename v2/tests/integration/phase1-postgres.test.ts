import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { isValidElement, type ReactNode } from 'react'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import DashboardPage from '../../src/app/dashboard/page'
import { prisma } from '../../src/lib/prisma'
import { GET, POST } from '../../src/app/api/view/[token]/route'
import { DELETE as revoke } from '../../src/app/api/manage/[token]/route'
import { DELETE as ownerRevoke } from '../../src/app/api/shares/[id]/route'
import { POST as ownerDelete } from '../../src/app/api/shares/[id]/delete/route'
import { POST as createReplacement } from '../../src/app/api/shares/[id]/replacement/route'
import { POST as submitAbuseReport } from '../../src/app/api/reports/route'
import { digestSession } from '../../src/lib/auth'
import {
  purgeExpiredContentBatch,
  purgeExpiredOperationalRecordsBatch
} from '../../src/lib/retention'

const dashboardAuth = vi.hoisted(() => ({ sessionToken: '' }))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'otv-session' && dashboardAuth.sessionToken
        ? { value: dashboardAuth.sessionToken }
        : undefined
  })
}))

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function collectText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(collectText).join(' ')
  if (isValidElement<{ children?: ReactNode }>(node))
    return collectText(node.props.children)
  return ''
}

async function createDashboardOwner(workspaceId: string) {
  const user = await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.test`,
      passwordHash: 'synthetic-test-password-hash',
      name: `Dashboard owner ${randomUUID().slice(0, 8)}`,
      emailVerifiedAt: new Date(),
      memberships: { create: { workspaceId, role: 'OWNER' } }
    }
  })
  const sessionToken = randomBytes(32).toString('base64url')
  await prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash: digestSession(sessionToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1_000)
    }
  })
  return { userId: user.id, sessionToken }
}

async function deleteShareFixture(
  fixture: Awaited<ReturnType<typeof createShare>>
) {
  await prisma.$transaction(async (transaction) => {
    await transaction.shareLink.deleteMany({ where: { id: fixture.shareId } })
    await transaction.accessPolicy.deleteMany({
      where: { id: fixture.policyId }
    })
    await transaction.contentVersion.deleteMany({
      where: { contentId: fixture.contentId }
    })
    await transaction.content.deleteMany({ where: { id: fixture.contentId } })
    await transaction.workspace.deleteMany({
      where: { id: fixture.workspaceId }
    })
  })
}

async function createShare(maxViews: number) {
  const workspace = await prisma.workspace.create({
    data: { name: `Reveal integration ${randomUUID()}` }
  })
  const content = await prisma.content.create({
    data: { workspaceId: workspace.id, kind: 'NOTE' }
  })
  const version = await prisma.contentVersion.create({
    data: {
      contentId: content.id,
      title: 'Synthetic concurrency fixture',
      body: 'Synthetic test content.'
    }
  })
  const policy = await prisma.accessPolicy.create({
    data: {
      maxViews,
      expiresAt: new Date(Date.now() + 60 * 60 * 1_000),
      sessionTtlSec: 600
    }
  })
  const token = randomBytes(32).toString('base64url')
  const managementToken = randomBytes(32).toString('base64url')
  const share = await prisma.shareLink.create({
    data: {
      workspaceId: workspace.id,
      contentId: content.id,
      contentVersionId: version.id,
      policyId: policy.id,
      tokenDigest: digest(token),
      managementDigest: digest(managementToken)
    }
  })

  return {
    workspaceId: workspace.id,
    contentId: content.id,
    versionId: version.id,
    policyId: policy.id,
    shareId: share.id,
    token,
    managementToken
  }
}

async function createSecretShare() {
  return prisma.$transaction(async (transaction) => {
    const workspace = await transaction.workspace.create({
      data: { name: `Secret retention ${randomUUID()}` }
    })
    const content = await transaction.content.create({
      data: { workspaceId: workspace.id, kind: 'SECRET' }
    })
    const version = await transaction.contentVersion.create({
      data: { contentId: content.id, title: 'Secret', body: '' }
    })
    const policy = await transaction.accessPolicy.create({
      data: {
        maxViews: 1,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        sessionTtlSec: 600
      }
    })
    const payload = await transaction.secretPayload.create({
      data: {
        contentId: content.id,
        nonce: randomBytes(12).toString('base64url'),
        ciphertext: randomBytes(32).toString('base64url')
      }
    })
    const token = randomBytes(32).toString('base64url')
    const managementToken = randomBytes(32).toString('base64url')
    const share = await transaction.shareLink.create({
      data: {
        workspaceId: workspace.id,
        contentId: content.id,
        contentVersionId: version.id,
        policyId: policy.id,
        tokenDigest: digest(token),
        managementDigest: digest(managementToken),
        secretContentId: payload.contentId
      }
    })

    return {
      workspaceId: workspace.id,
      contentId: content.id,
      versionId: version.id,
      policyId: policy.id,
      shareId: share.id,
      token,
      managementToken
    }
  })
}

async function reveal(
  token: string,
  browserToken: string,
  idempotencyKey: string
) {
  const request = new NextRequest(
    `${process.env.APP_ORIGIN}/api/view/${token}`,
    {
      method: 'POST',
      headers: {
        origin: process.env.APP_ORIGIN!,
        cookie: `otv-browser=${browserToken}`,
        'content-type': 'application/json',
        'x-reveal-key': idempotencyKey
      },
      body: JSON.stringify({ idempotencyKey, password: '' })
    }
  )
  return POST(request, { params: Promise.resolve({ token }) })
}

describe('Phase 1 PostgreSQL behavior', () => {
  let fixture: Awaited<ReturnType<typeof createShare>>
  let additionalFixtures: Array<Awaited<ReturnType<typeof createShare>>>
  let additionalUserIds: string[]
  let additionalAbuseCounterDigests: string[]

  beforeEach(async () => {
    fixture = await createShare(1)
    additionalFixtures = []
    additionalUserIds = []
    additionalAbuseCounterDigests = []
  })

  afterEach(async () => {
    for (const shareFixture of [fixture, ...additionalFixtures])
      await deleteShareFixture(shareFixture)
    await prisma.abuseCounter.deleteMany({
      where: { bucketDigest: { in: additionalAbuseCounterDigests } }
    })
    await prisma.user.deleteMany({ where: { id: { in: additionalUserIds } } })
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('reuses one committed session for concurrent matching retries', async () => {
    const browserToken = randomBytes(32).toString('base64url')
    const idempotencyKey = randomUUID()
    const responses = await Promise.all([
      reveal(fixture.token, browserToken, idempotencyKey),
      reveal(fixture.token, browserToken, idempotencyKey)
    ])

    expect(responses.map((response) => response.status)).toEqual([200, 200])
    const bodies = await Promise.all(
      responses.map((response) => response.json())
    )
    expect(bodies[0]).toEqual(bodies[1])
    expect(bodies[0].body).toBe('Synthetic test content.')

    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({
        where: { shareId: fixture.shareId, type: 'REVEAL_SUCCESS' }
      })
    ])
    expect(share.viewsUsed).toBe(1)
    expect(sessionCount).toBe(1)
    expect(eventCount).toBe(1)
  })

  it('allows the authorized session to refresh after the view quota is exhausted', async () => {
    const browserToken = randomBytes(32).toString('base64url')
    const idempotencyKey = randomUUID()
    const first = await reveal(fixture.token, browserToken, idempotencyKey)
    const refresh = await reveal(fixture.token, browserToken, idempotencyKey)
    const newSession = await reveal(fixture.token, browserToken, randomUUID())

    expect(first.status).toBe(200)
    expect(refresh.status).toBe(200)
    expect(await refresh.json()).toEqual(await first.json())
    expect(newSession.status).toBe(404)
    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({
        where: { shareId: fixture.shareId, type: 'REVEAL_SUCCESS' }
      })
    ])
    expect(share.viewsUsed).toBe(1)
    expect(sessionCount).toBe(1)
    expect(eventCount).toBe(1)
  })

  it('does not reuse an idempotency key from a different browser session', async () => {
    const idempotencyKey = randomUUID()
    const first = await reveal(
      fixture.token,
      randomBytes(32).toString('base64url'),
      idempotencyKey
    )
    const otherBrowser = await reveal(
      fixture.token,
      randomBytes(32).toString('base64url'),
      idempotencyKey
    )

    expect(first.status).toBe(200)
    expect(otherBrowser.status).toBe(404)
    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({
        where: { shareId: fixture.shareId, type: 'REVEAL_SUCCESS' }
      })
    ])
    expect(share.viewsUsed).toBe(1)
    expect(sessionCount).toBe(1)
    expect(eventCount).toBe(1)
  })

  it('returns only preview metadata without consuming a view', async () => {
    const response = await GET(
      new NextRequest(`${process.env.APP_ORIGIN}/api/view/${fixture.token}`),
      { params: Promise.resolve({ token: fixture.token }) }
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      kind: 'NOTE',
      requiresPassword: false,
      resumeSession: false
    })
    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({ where: { shareId: fixture.shareId } })
    ])
    expect(share.viewsUsed).toBe(0)
    expect(sessionCount).toBe(0)
    expect(eventCount).toBe(0)
  })

  it('allows only one browser to claim the final view', async () => {
    const responses = await Promise.all([
      reveal(
        fixture.token,
        randomBytes(32).toString('base64url'),
        randomUUID()
      ),
      reveal(fixture.token, randomBytes(32).toString('base64url'), randomUUID())
    ])

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 404
    ])
    const share = await prisma.shareLink.findUniqueOrThrow({
      where: { id: fixture.shareId }
    })
    expect(share.viewsUsed).toBe(1)
  })

  it('rolls back the view claim and session when event persistence fails', async () => {
    await prisma.$executeRaw`
      CREATE FUNCTION "fail_reveal_success_event"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."type" = 'REVEAL_SUCCESS' THEN
          RAISE EXCEPTION 'synthetic reveal event failure';
        END IF;
        RETURN NEW;
      END;
      $$
    `
    await prisma.$executeRaw`
      CREATE TRIGGER "fail_reveal_success_event"
      BEFORE INSERT ON "AccessEvent"
      FOR EACH ROW EXECUTE FUNCTION "fail_reveal_success_event"()
    `

    try {
      await expect(
        reveal(
          fixture.token,
          randomBytes(32).toString('base64url'),
          randomUUID()
        )
      ).rejects.toThrow()
    } finally {
      await prisma.$executeRaw`
        DROP TRIGGER IF EXISTS "fail_reveal_success_event" ON "AccessEvent"
      `
      await prisma.$executeRaw`
        DROP FUNCTION IF EXISTS "fail_reveal_success_event"()
      `
    }

    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({ where: { shareId: fixture.shareId } })
    ])
    expect(share.viewsUsed).toBe(0)
    expect(sessionCount).toBe(0)
    expect(eventCount).toBe(0)
  })

  it('denies a share at the exact PostgreSQL expiry timestamp without consuming a view', async () => {
    const [boundary] = await prisma.$queryRaw<
      Array<{ expiresAt: Date; now: Date; claimAllowed: boolean }>
    >`
      WITH boundary AS (
        SELECT date_trunc('milliseconds', statement_timestamp()) AS instant
      ), updated AS (
        UPDATE "AccessPolicy" AS policy
        SET "expiresAt" = boundary.instant
        FROM boundary
        WHERE policy."id" = ${fixture.policyId}
        RETURNING policy."expiresAt"
      )
      SELECT updated."expiresAt" AS "expiresAt",
             boundary.instant AS "now",
             updated."expiresAt" > boundary.instant AS "claimAllowed"
      FROM updated CROSS JOIN boundary
    `
    expect(boundary.expiresAt).toEqual(boundary.now)
    expect(boundary.claimAllowed).toBe(false)

    const response = await reveal(
      fixture.token,
      randomBytes(32).toString('base64url'),
      randomUUID()
    )

    expect(response.status).toBe(404)
    const [share, sessionCount, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.count({ where: { shareId: fixture.shareId } }),
      prisma.accessEvent.count({ where: { shareId: fixture.shareId } })
    ])
    expect(share.viewsUsed).toBe(0)
    expect(sessionCount).toBe(0)
    expect(eventCount).toBe(0)
  })

  it('limits abuse reports to ten per share per UTC day', async () => {
    additionalAbuseCounterDigests.push(digest(`report:${fixture.shareId}`))
    const responses = []
    for (let index = 0; index < 11; index += 1) {
      responses.push(
        await submitAbuseReport(
          new NextRequest(`${process.env.APP_ORIGIN}/api/reports`, {
            method: 'POST',
            headers: {
              origin: process.env.APP_ORIGIN!,
              'content-type': 'application/json'
            },
            body: JSON.stringify({ token: fixture.token, category: 'SPAM' })
          })
        )
      )
    }

    expect(responses.map((response) => response.status)).toEqual(
      Array(11).fill(200)
    )
    expect(
      await prisma.abuseReport.count({ where: { shareId: fixture.shareId } })
    ).toBe(10)
    expect(
      await prisma.abuseReport.count({
        where: { shareId: fixture.shareId, category: 'SPAM' }
      })
    ).toBe(10)

    const utcToday = new Date()
    const previousUtcDay = new Date(
      Date.UTC(
        utcToday.getUTCFullYear(),
        utcToday.getUTCMonth(),
        utcToday.getUTCDate() - 1
      )
    )
    await prisma.abuseCounter.updateMany({
      where: {
        bucketDigest: digest(`report:${fixture.shareId}`),
        kind: 'ABUSE_REPORT'
      },
      data: { periodStart: previousUtcDay }
    })

    const nextDayResponse = await submitAbuseReport(
      new NextRequest(`${process.env.APP_ORIGIN}/api/reports`, {
        method: 'POST',
        headers: {
          origin: process.env.APP_ORIGIN!,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ token: fixture.token, category: 'SPAM' })
      })
    )
    expect(nextDayResponse.status).toBe(200)
    expect(
      await prisma.abuseReport.count({ where: { shareId: fixture.shareId } })
    ).toBe(11)
  })

  it('starts the guest Note retention clock at manual deletion', async () => {
    await prisma.accessPolicy.update({
      where: { id: fixture.policyId },
      data: { expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000) }
    })
    await prisma.content.update({
      where: { id: fixture.contentId },
      data: { deletedAt: new Date(Date.now() - 23 * 60 * 60 * 1_000) }
    })

    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 0 })

    await prisma.content.update({
      where: { id: fixture.contentId },
      data: { deletedAt: new Date(Date.now() - 25 * 60 * 60 * 1_000) }
    })
    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 1 })
    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 0 })

    const purged = await prisma.content.findUnique({
      where: { id: fixture.contentId },
      include: { versions: true, shares: { include: { events: true } } }
    })
    expect(purged?.purgedAt).toBeInstanceOf(Date)
    expect(purged?.versions[0]).toMatchObject({ title: null, body: null })
    expect(purged?.shares[0].state).toBe('DESTROYED')
    expect(purged?.shares[0].events.map((event) => event.type)).toContain(
      'CONTENT_PURGED'
    )
  })

  it('retains expired guest Notes for 24 hours before scrubbing their payload', async () => {
    await prisma.accessPolicy.update({
      where: { id: fixture.policyId },
      data: { expiresAt: new Date(Date.now() - 23 * 60 * 60 * 1_000) }
    })

    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 0 })

    await prisma.accessPolicy.update({
      where: { id: fixture.policyId },
      data: { expiresAt: new Date(Date.now() - 25 * 60 * 60 * 1_000) }
    })
    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 1 })
    const purged = await prisma.content.findUnique({
      where: { id: fixture.contentId },
      select: {
        purgedAt: true,
        versions: { select: { title: true, body: true } }
      }
    })
    expect(purged?.purgedAt).toBeInstanceOf(Date)
    expect(purged?.versions[0]).toEqual({ title: null, body: null })
  })

  it('retains account Notes for 30 days after deletion before scrubbing', async () => {
    const owner = await createDashboardOwner(fixture.workspaceId)
    additionalUserIds.push(owner.userId)
    await prisma.accessPolicy.update({
      where: { id: fixture.policyId },
      data: { expiresAt: new Date(Date.now() + 40 * 24 * 60 * 60 * 1_000) }
    })
    await prisma.content.update({
      where: { id: fixture.contentId },
      data: { deletedAt: new Date(Date.now() - 29 * 24 * 60 * 60 * 1_000) }
    })

    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 0 })

    await prisma.content.update({
      where: { id: fixture.contentId },
      data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1_000) }
    })
    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 1 })
    const purged = await prisma.content.findUnique({
      where: { id: fixture.contentId },
      select: { purgedAt: true, versions: { select: { body: true } } }
    })
    expect(purged?.purgedAt).toBeInstanceOf(Date)
    expect(purged?.versions[0]?.body).toBeNull()
  })

  it('keeps Secret payload until one hour after its final session expires', async () => {
    const secret = await createSecretShare()
    additionalFixtures.push(secret)
    const session = await prisma.accessSession.create({
      data: {
        shareId: secret.shareId,
        browserDigest: digest(randomBytes(32).toString('base64url')),
        idempotencyKey: randomUUID(),
        expiresAt: new Date(Date.now() - 30 * 60 * 1_000)
      }
    })
    await prisma.shareLink.update({
      where: { id: secret.shareId },
      data: { viewsUsed: 1 }
    })

    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 0 })
    expect(
      await prisma.secretPayload.findUnique({
        where: { contentId: secret.contentId }
      })
    ).not.toBeNull()

    await prisma.accessSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() - 2 * 60 * 60 * 1_000) }
    })
    expect(await purgeExpiredContentBatch()).toMatchObject({ purged: 1 })
    expect(
      await prisma.secretPayload.findUnique({
        where: { contentId: secret.contentId }
      })
    ).toBeNull()

    const purged = await prisma.content.findUnique({
      where: { id: secret.contentId },
      include: { versions: true, shares: true }
    })
    expect(purged?.purgedAt).toBeInstanceOf(Date)
    expect(purged?.versions[0]).toMatchObject({ title: null, body: null })
    expect(purged?.shares[0]).toMatchObject({
      state: 'DESTROYED',
      secretContentId: null
    })
  })

  it('purges expired operational records and keeps unreviewed reports', async () => {
    const owner = await createDashboardOwner(fixture.workspaceId)
    additionalUserIds.push(owner.userId)
    const staleCounterCount = await prisma.abuseCounter.count({
      where: {
        OR: [
          {
            kind: { in: ['GUEST_CREATE', 'ABUSE_REPORT'] },
            periodStart: { lte: new Date(Date.now() - 24 * 60 * 60 * 1_000) }
          },
          {
            kind: { notIn: ['GUEST_CREATE', 'ABUSE_REPORT'] },
            periodStart: { lte: new Date(Date.now() - 10 * 60 * 1_000) }
          }
        ]
      }
    })
    const oldSession = await prisma.authSession.create({
      data: {
        userId: owner.userId,
        tokenHash: digestSession(randomBytes(32).toString('base64url')),
        expiresAt: new Date(Date.now() - 1_000)
      }
    })
    const expiredToken = await prisma.emailToken.create({
      data: {
        userId: owner.userId,
        digest: digest(randomBytes(32).toString('base64url')),
        kind: 'VERIFY_EMAIL',
        expiresAt: new Date(Date.now() - 1_000)
      }
    })
    const currentToken = await prisma.emailToken.create({
      data: {
        userId: owner.userId,
        digest: digest(randomBytes(32).toString('base64url')),
        kind: 'RESET_PASSWORD',
        expiresAt: new Date(Date.now() + 60 * 60 * 1_000)
      }
    })
    const expiredGuestBucket = digest(randomBytes(32).toString('base64url'))
    const expiredPasswordBucket = digest(randomBytes(32).toString('base64url'))
    const currentLoginBucket = digest(randomBytes(32).toString('base64url'))
    additionalAbuseCounterDigests.push(
      expiredGuestBucket,
      expiredPasswordBucket,
      currentLoginBucket
    )
    await prisma.abuseCounter.createMany({
      data: [
        {
          bucketDigest: expiredGuestBucket,
          kind: 'GUEST_CREATE',
          periodStart: new Date(Date.now() - 2 * 24 * 60 * 60 * 1_000)
        },
        {
          bucketDigest: expiredPasswordBucket,
          kind: 'PASSWORD_ATTEMPT',
          periodStart: new Date(Date.now() - 11 * 60 * 1_000)
        },
        {
          bucketDigest: currentLoginBucket,
          kind: 'LOGIN_ATTEMPT',
          periodStart: new Date(Date.now() - 5 * 60 * 1_000)
        }
      ]
    })
    const expiredReport = await prisma.abuseReport.create({
      data: { shareId: fixture.shareId, category: 'SPAM' }
    })
    const currentReport = await prisma.abuseReport.create({
      data: { shareId: fixture.shareId, category: 'PHISHING' }
    })
    const unreviewedReport = await prisma.abuseReport.create({
      data: { shareId: fixture.shareId, category: 'HARASSMENT' }
    })
    await prisma.abuseReportReview.create({
      data: {
        reportId: expiredReport.id,
        actorUserId: owner.userId,
        action: 'DISMISS_REPORT',
        createdAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1_000)
      }
    })
    await prisma.abuseReportReview.create({
      data: {
        reportId: currentReport.id,
        actorUserId: owner.userId,
        action: 'DISMISS_REPORT'
      }
    })

    await expect(purgeExpiredOperationalRecordsBatch()).resolves.toEqual({
      sessions: 1,
      emailTokens: 1,
      abuseCounters: staleCounterCount + 2,
      abuseReports: 1
    })
    expect(
      await prisma.authSession.findUnique({ where: { id: oldSession.id } })
    ).toBeNull()
    expect(
      await prisma.authSession.count({ where: { userId: owner.userId } })
    ).toBe(1)
    expect(
      await prisma.emailToken.findUnique({ where: { id: expiredToken.id } })
    ).toBeNull()
    expect(
      await prisma.emailToken.findUnique({ where: { id: currentToken.id } })
    ).not.toBeNull()
    expect(
      await prisma.abuseCounter.count({
        where: {
          bucketDigest: {
            in: [expiredGuestBucket, expiredPasswordBucket, currentLoginBucket]
          }
        }
      })
    ).toBe(1)
    expect(
      await prisma.abuseReport.findMany({
        where: { shareId: fixture.shareId },
        select: { id: true },
        orderBy: { id: 'asc' }
      })
    ).toEqual(
      [currentReport.id, unreviewedReport.id].sort().map((id) => ({ id }))
    )
  })

  it('rejects a share whose workspace does not own its content', async () => {
    const otherWorkspace = await prisma.workspace.create({
      data: { name: `Wrong workspace ${randomUUID()}` }
    })
    const token = randomBytes(32).toString('base64url')

    await expect(
      prisma.shareLink.create({
        data: {
          workspaceId: otherWorkspace.id,
          contentId: fixture.contentId,
          contentVersionId: fixture.versionId,
          policyId: fixture.policyId,
          tokenDigest: digest(token),
          managementDigest: digest(randomBytes(32).toString('base64url'))
        }
      })
    ).rejects.toThrow()

    expect(
      await prisma.shareLink.findUnique({
        where: { tokenDigest: digest(token) }
      })
    ).toBeNull()
    await prisma.workspace.delete({ where: { id: otherWorkspace.id } })
  })

  it('denies another workspace owner access to share mutations', async () => {
    const otherWorkspace = await prisma.workspace.create({
      data: { name: `Foreign owner workspace ${randomUUID()}` }
    })
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        passwordHash: 'synthetic-test-password-hash',
        name: 'Synthetic owner',
        memberships: {
          create: { workspaceId: otherWorkspace.id, role: 'OWNER' }
        }
      }
    })
    const sessionToken = randomBytes(32).toString('base64url')
    await prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: digestSession(sessionToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1_000)
      }
    })

    try {
      const response = await ownerRevoke(
        new NextRequest(
          `${process.env.APP_ORIGIN}/api/shares/${fixture.shareId}`,
          {
            method: 'DELETE',
            headers: {
              origin: process.env.APP_ORIGIN!,
              cookie: `otv-session=${sessionToken}`
            }
          }
        ),
        { params: Promise.resolve({ id: fixture.shareId }) }
      )

      expect(response.status).toBe(404)
      expect(
        await prisma.shareLink.findUniqueOrThrow({
          where: { id: fixture.shareId }
        })
      ).toMatchObject({ state: 'ACTIVE', viewsUsed: 0 })
      expect(
        await prisma.accessEvent.count({
          where: { shareId: fixture.shareId, type: 'REVOKED' }
        })
      ).toBe(0)

      const ownerHeaders = {
        origin: process.env.APP_ORIGIN!,
        cookie: `otv-session=${sessionToken}`
      }
      const deleteResponse = await ownerDelete(
        new NextRequest(
          `${process.env.APP_ORIGIN}/api/shares/${fixture.shareId}/delete`,
          { method: 'POST', headers: ownerHeaders }
        ),
        { params: Promise.resolve({ id: fixture.shareId }) }
      )
      const replacementResponse = await createReplacement(
        new NextRequest(
          `${process.env.APP_ORIGIN}/api/shares/${fixture.shareId}/replacement`,
          { method: 'POST', headers: ownerHeaders }
        ),
        { params: Promise.resolve({ id: fixture.shareId }) }
      )
      expect(deleteResponse.status).toBe(404)
      expect(replacementResponse.status).toBe(404)
      expect(
        await prisma.content.findUniqueOrThrow({
          where: { id: fixture.contentId }
        })
      ).toMatchObject({ deletedAt: null, purgedAt: null })
      expect(
        await prisma.shareLink.count({
          where: { workspaceId: fixture.workspaceId }
        })
      ).toBe(1)
    } finally {
      await prisma.user.delete({ where: { id: user.id } })
      await prisma.workspace.delete({ where: { id: otherWorkspace.id } })
    }
  })

  it('lists only shares from the authenticated owner workspace', async () => {
    const foreignFixture = await createShare(1)
    const ownerA = await createDashboardOwner(fixture.workspaceId)
    const ownerB = await createDashboardOwner(foreignFixture.workspaceId)
    const titleA = `Owner A private ${randomUUID()}`
    const titleB = `Owner B private ${randomUUID()}`
    await prisma.contentVersion.update({
      where: { id: fixture.versionId },
      data: { title: titleA }
    })
    await prisma.contentVersion.update({
      where: { id: foreignFixture.versionId },
      data: { title: titleB }
    })

    try {
      dashboardAuth.sessionToken = ownerA.sessionToken
      const pageA = await DashboardPage({
        searchParams: Promise.resolve({})
      })
      const textA = collectText(pageA)
      expect(textA).toContain(titleA)
      expect(textA).not.toContain(titleB)
      expect(textA.replace(/\s+/g, ' ')).toContain('1 share')

      dashboardAuth.sessionToken = ownerB.sessionToken
      const pageB = await DashboardPage({
        searchParams: Promise.resolve({})
      })
      const textB = collectText(pageB)
      expect(textB).toContain(titleB)
      expect(textB).not.toContain(titleA)
      expect(textB.replace(/\s+/g, ' ')).toContain('1 share')
    } finally {
      dashboardAuth.sessionToken = ''
      await prisma.user.deleteMany({
        where: { id: { in: [ownerA.userId, ownerB.userId] } }
      })
      await deleteShareFixture(foreignFixture)
    }
  })

  it('rejects an active Secret without its payload and share', async () => {
    await expect(
      prisma.content.create({
        data: { workspaceId: fixture.workspaceId, kind: 'SECRET' }
      })
    ).rejects.toThrow()

    expect(
      await prisma.content.findFirst({
        where: { workspaceId: fixture.workspaceId, kind: 'SECRET' }
      })
    ).toBeNull()
  })

  it('accepts a complete active Secret payload and single-link lifecycle', async () => {
    const secret = await prisma.$transaction(async (transaction) => {
      const content = await transaction.content.create({
        data: { workspaceId: fixture.workspaceId, kind: 'SECRET' }
      })
      const version = await transaction.contentVersion.create({
        data: { contentId: content.id, title: null, body: '' }
      })
      await transaction.secretPayload.create({
        data: {
          contentId: content.id,
          nonce: randomBytes(12).toString('base64url'),
          ciphertext: randomBytes(24).toString('base64url')
        }
      })
      const policy = await transaction.accessPolicy.create({
        data: {
          maxViews: 1,
          expiresAt: new Date(Date.now() + 60 * 60 * 1_000),
          sessionTtlSec: 300
        }
      })
      const token = randomBytes(32).toString('base64url')
      const share = await transaction.shareLink.create({
        data: {
          workspaceId: fixture.workspaceId,
          contentId: content.id,
          contentVersionId: version.id,
          policyId: policy.id,
          tokenDigest: digest(token),
          managementDigest: digest(randomBytes(32).toString('base64url')),
          secretContentId: content.id
        }
      })
      return { contentId: content.id, policyId: policy.id, shareId: share.id }
    })

    try {
      const [shareCount, payload] = await Promise.all([
        prisma.shareLink.count({ where: { contentId: secret.contentId } }),
        prisma.secretPayload.findUnique({
          where: { contentId: secret.contentId }
        })
      ])
      expect(shareCount).toBe(1)
      expect(payload).not.toBeNull()
    } finally {
      await prisma.$transaction(async (transaction) => {
        await transaction.content.delete({ where: { id: secret.contentId } })
        await transaction.accessPolicy.delete({
          where: { id: secret.policyId }
        })
      })
    }
  })

  it('revokes an existing session and denies the next refresh', async () => {
    const browserToken = randomBytes(32).toString('base64url')
    const idempotencyKey = randomUUID()
    const first = await reveal(fixture.token, browserToken, idempotencyKey)
    expect(first.status).toBe(200)

    const revokeResponse = await revoke(
      new NextRequest(
        `${process.env.APP_ORIGIN}/api/manage/${fixture.managementToken}`,
        {
          method: 'DELETE',
          headers: { origin: process.env.APP_ORIGIN! }
        }
      ),
      { params: Promise.resolve({ token: fixture.managementToken }) }
    )
    expect(revokeResponse.status).toBe(204)

    const refresh = await reveal(fixture.token, browserToken, idempotencyKey)
    expect(refresh.status).toBe(404)
    const [share, session, eventCount] = await Promise.all([
      prisma.shareLink.findUniqueOrThrow({ where: { id: fixture.shareId } }),
      prisma.accessSession.findFirstOrThrow({
        where: { shareId: fixture.shareId }
      }),
      prisma.accessEvent.count({
        where: { shareId: fixture.shareId, type: 'REVOKED' }
      })
    ])
    expect(share.state).toBe('REVOKED')
    expect(session.revokedAt).not.toBeNull()
    expect(eventCount).toBe(1)
  })
})
