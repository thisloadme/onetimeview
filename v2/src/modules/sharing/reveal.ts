import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { claimAbuseSlot } from '@/lib/abuse-counter'
import { parseDestination } from '@/lib/destination'

const browserSessionTtlSeconds = 60 * 60 * 24

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

async function verifyPassword(value: string, stored: string) {
  const [algorithm, n, r, p, saltHex, keyHex, extra] = stored.split('$')
  if (
    algorithm !== 'scrypt' ||
    n !== '16384' ||
    r !== '8' ||
    p !== '1' ||
    extra ||
    !/^[a-f\d]{32}$/i.test(saltHex) ||
    !/^[a-f\d]{128}$/i.test(keyHex)
  )
    return false

  const actual = await new Promise<Buffer>((resolve, reject) => {
    scryptCallback(
      value,
      Buffer.from(saltHex, 'hex'),
      64,
      { N: 1 << 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error)
        else resolve(key)
      }
    )
  })
  return timingSafeEqual(actual, Buffer.from(keyHex, 'hex'))
}

export type RevealResult =
  | {
      ok: true
      content: {
        kind: string
        title: string
        body: string
        nonce: string | null
        ciphertext: string | null
        expiresAt: Date
      }
    }
  | { ok: false; reason: 'unavailable' | 'rate-limited' | 'invalid-credential' }

export async function getShareViewerState({
  token,
  browserToken,
  idempotencyKey
}: {
  token: string
  browserToken: string | null
  idempotencyKey: string | null
}) {
  const share = await prisma.shareLink.findUnique({
    where: { tokenDigest: digest(token) },
    select: {
      id: true,
      state: true,
      viewsUsed: true,
      policy: {
        select: { maxViews: true, expiresAt: true, passwordHash: true }
      },
      content: { select: { kind: true, deletedAt: true, purgedAt: true } },
      contentVersionId: true
    }
  })
  const [databaseClock] = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const now = databaseClock.now
  if (
    !share ||
    share.state !== 'ACTIVE' ||
    share.content.deletedAt !== null ||
    share.content.purgedAt !== null
  )
    return null

  const existingSession =
    browserToken && idempotencyKey
      ? await prisma.accessSession.findFirst({
          where: {
            shareId: share.id,
            browserDigest: digest(browserToken),
            idempotencyKey,
            expiresAt: { gt: now },
            revokedAt: null
          },
          select: { id: true }
        })
      : null
  if (
    !existingSession &&
    (share.policy.expiresAt <= now || share.viewsUsed >= share.policy.maxViews)
  )
    return null
  let destinationHost: string | undefined
  if (share.content.kind === 'LINK') {
    const version = await prisma.contentVersion.findUnique({
      where: { id: share.contentVersionId },
      select: { body: true }
    })
    destinationHost = parseDestination(version?.body ?? '')?.host
    if (!destinationHost) return null
  }
  return {
    kind: share.content.kind,
    requiresPassword: Boolean(share.policy.passwordHash),
    resumeSession: Boolean(existingSession),
    ...(destinationHost && { destinationHost })
  }
}

export async function revealShare({
  token,
  browserToken,
  idempotencyKey,
  password
}: {
  token: string
  browserToken: string
  idempotencyKey: string
  password: string
}): Promise<RevealResult> {
  const tokenDigest = digest(token)
  const browserDigest = digest(browserToken)
  const share = await prisma.shareLink.findUnique({
    where: { tokenDigest },
    include: { policy: true }
  })
  if (!share || share.state !== 'ACTIVE')
    return { ok: false, reason: 'unavailable' }

  let credentialInvalid = false
  let tooManyAttempts = false
  const content = await prisma.$transaction(async (transaction) => {
    const [lockedShare] = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "ShareLink" WHERE "id" = ${share.id} FOR UPDATE
    `
    if (!lockedShare) return null

    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT statement_timestamp() AS now
    `
    const now = databaseClock.now
    const current = await transaction.shareLink.findUnique({
      where: { id: share.id },
      include: {
        policy: true,
        content: { select: { deletedAt: true, purgedAt: true } }
      }
    })
    if (
      !current ||
      current.state !== 'ACTIVE' ||
      current.content.deletedAt !== null ||
      current.content.purgedAt !== null ||
      current.policy.expiresAt <= now
    )
      return null

    const priorSession = await transaction.accessSession.findFirst({
      where: {
        shareId: current.id,
        browserDigest,
        idempotencyKey,
        expiresAt: { gt: now },
        revokedAt: null,
        share: { state: 'ACTIVE' }
      },
      include: {
        share: {
          include: {
            contentVersion: true,
            content: { include: { secret: true } }
          }
        }
      }
    })
    if (priorSession) {
      if (
        priorSession.share.content.purgedAt !== null ||
        priorSession.share.contentVersion.body === null
      )
        return null
      return {
        kind: priorSession.share.content.kind,
        title:
          priorSession.share.content.kind === 'SECRET'
            ? 'Secret'
            : (priorSession.share.contentVersion.title ?? ''),
        body: priorSession.share.contentVersion.body,
        nonce: priorSession.share.content.secret?.nonce ?? null,
        ciphertext: priorSession.share.content.secret?.ciphertext ?? null,
        expiresAt: priorSession.expiresAt
      }
    }

    if (current.policy.passwordHash) {
      const windowStart = new Date(
        Math.floor(now.getTime() / 300_000) * 300_000
      )
      const allowed = await claimAbuseSlot(
        transaction,
        digest(`${current.id}:${browserDigest}`),
        'PASSWORD_ATTEMPT',
        windowStart,
        5
      )
      if (!allowed) {
        tooManyAttempts = true
        return null
      }
      if (!(await verifyPassword(password, current.policy.passwordHash))) {
        credentialInvalid = true
        return null
      }
    }

    const claimed = await transaction.$executeRaw`
      UPDATE "ShareLink" AS link
      SET "viewsUsed" = link."viewsUsed" + 1
      WHERE link."id" = ${current.id}
        AND link."state" = 'ACTIVE'
        AND link."viewsUsed" < ${current.policy.maxViews}
        AND EXISTS (
          SELECT 1 FROM "AccessPolicy" AS policy
          WHERE policy."id" = link."policyId"
            AND policy."expiresAt" > statement_timestamp()
        )
        AND EXISTS (
          SELECT 1 FROM "Content" AS content
          WHERE content."id" = link."contentId"
            AND content."deletedAt" IS NULL
            AND content."purgedAt" IS NULL
        )
    `
    if (claimed !== 1) return null

    const expiresAt = new Date(
      Math.min(
        now.getTime() + current.policy.sessionTtlSec * 1_000,
        current.policy.expiresAt.getTime()
      )
    )
    await transaction.accessSession.create({
      data: {
        shareId: current.id,
        browserDigest,
        idempotencyKey,
        expiresAt
      }
    })
    await transaction.accessEvent.create({
      data: { shareId: current.id, type: 'REVEAL_SUCCESS' }
    })

    const version = await transaction.contentVersion.findUnique({
      where: { id: current.contentVersionId },
      select: { title: true, body: true }
    })
    const payload = await transaction.secretPayload.findUnique({
      where: { contentId: current.contentId },
      select: { nonce: true, ciphertext: true }
    })
    const currentContent = await transaction.content.findUnique({
      where: { id: current.contentId },
      select: { kind: true, deletedAt: true, purgedAt: true }
    })
    if (
      !version ||
      !currentContent ||
      currentContent.deletedAt !== null ||
      currentContent.purgedAt !== null ||
      version.body === null
    )
      throw new Error('Purged content cannot be revealed')
    return {
      kind: currentContent.kind,
      title:
        currentContent.kind === 'SECRET' ? 'Secret' : (version.title ?? ''),
      body: version.body,
      nonce: payload?.nonce ?? null,
      ciphertext: payload?.ciphertext ?? null,
      expiresAt
    }
  })

  if (tooManyAttempts) return { ok: false, reason: 'rate-limited' }
  if (credentialInvalid) return { ok: false, reason: 'invalid-credential' }
  if (!content) return { ok: false, reason: 'unavailable' }
  return { ok: true, content }
}

export function createBrowserSessionToken() {
  return randomBytes(32).toString('base64url')
}

export { browserSessionTtlSeconds }
