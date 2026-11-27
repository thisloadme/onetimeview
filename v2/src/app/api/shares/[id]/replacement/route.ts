import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
  claimMonthlyShareSlot,
  FREE_MONTHLY_SHARE_LIMIT
} from '@/lib/usage-counter'

export const runtime = 'nodejs'

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function createCapability() {
  return randomBytes(32).toString('base64url')
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { code: 'INVALID_ORIGIN', message: 'Request could not be verified.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const user = await getCurrentUser(request)
  if (!user)
    return NextResponse.json(
      { code: 'UNAVAILABLE', message: 'Share not found.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )

  const workspaceIds = user.memberships.map(
    (membership) => membership.workspaceId
  )
  const { id } = await context.params
  const token = createCapability()
  const managementToken = createCapability()
  const origin = process.env.APP_ORIGIN
  if (!origin) throw new Error('APP_ORIGIN must be configured')
  const shareUrl = new URL(`/v/${token}`, origin).toString()

  const result = await prisma.$transaction(async (transaction) => {
    const [clock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const [locked] = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "ShareLink"
      WHERE "id" = ${id}
      FOR UPDATE
    `
    if (!locked) return { ok: false as const, reason: 'unavailable' as const }

    const share = await transaction.shareLink.findFirst({
      where: { id, workspaceId: { in: workspaceIds } },
      include: {
        policy: true,
        content: { select: { kind: true, deletedAt: true, purgedAt: true } }
      }
    })
    if (
      !share ||
      share.state !== 'ACTIVE' ||
      share.content.kind !== 'NOTE' ||
      share.content.deletedAt !== null ||
      share.content.purgedAt !== null ||
      share.policy.expiresAt <= clock.now ||
      share.viewsUsed >= share.policy.maxViews
    )
      return { ok: false as const, reason: 'unavailable' as const }

    const periodStart = new Date(
      Date.UTC(clock.now.getUTCFullYear(), clock.now.getUTCMonth(), 1)
    )
    const hasQuota = await claimMonthlyShareSlot(
      transaction,
      share.workspaceId,
      periodStart,
      FREE_MONTHLY_SHARE_LIMIT
    )
    if (!hasQuota)
      return {
        ok: false as const,
        reason: 'quota' as const,
        retryAt: new Date(
          Date.UTC(clock.now.getUTCFullYear(), clock.now.getUTCMonth() + 1, 1)
        )
      }

    const revoked = await transaction.shareLink.updateMany({
      where: { id: share.id, state: 'ACTIVE' },
      data: { state: 'REVOKED', revokedAt: clock.now }
    })
    if (revoked.count !== 1)
      return { ok: false as const, reason: 'unavailable' as const }

    await transaction.accessSession.updateMany({
      where: { shareId: share.id, revokedAt: null },
      data: { revokedAt: clock.now }
    })
    const policy = await transaction.accessPolicy.create({
      data: {
        maxViews: share.policy.maxViews - share.viewsUsed,
        expiresAt: share.policy.expiresAt,
        passwordHash: share.policy.passwordHash,
        sessionTtlSec: share.policy.sessionTtlSec
      }
    })
    await transaction.accessEvent.create({
      data: { shareId: share.id, type: 'REVOKED', createdAt: clock.now }
    })
    await transaction.shareLink.create({
      data: {
        workspaceId: share.workspaceId,
        contentId: share.contentId,
        contentVersionId: share.contentVersionId,
        policyId: policy.id,
        tokenDigest: digest(token),
        managementDigest: digest(managementToken)
      }
    })

    return { ok: true as const, expiresAt: policy.expiresAt }
  })

  if (!result.ok) {
    if (result.reason === 'quota') {
      const retryAfter = Math.max(
        1,
        Math.ceil((result.retryAt.getTime() - Date.now()) / 1_000)
      )
      return NextResponse.json(
        {
          code: 'CREATION_LIMIT_REACHED',
          message:
            'The monthly share limit has been reached. Try again next month.',
          requestId: randomUUID()
        },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(retryAfter)
          }
        }
      )
    }
    return NextResponse.json(
      { code: 'UNAVAILABLE', message: 'Share not found.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  return NextResponse.json(
    {
      shareUrl,
      expiresAt: result.expiresAt.toISOString()
    },
    {
      status: 201,
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
    }
  )
}
