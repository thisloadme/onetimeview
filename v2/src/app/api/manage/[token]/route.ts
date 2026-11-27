import { createHash, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { hasSameOrigin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { revokeShare } from '@/lib/share-lifecycle'

export const runtime = 'nodejs'

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function unavailable() {
  return NextResponse.json(
    {
      code: 'UNAVAILABLE',
      message: 'This management link is no longer available.',
      requestId: randomUUID()
    },
    {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
    }
  )
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params
  const share = await prisma.shareLink.findUnique({
    where: { managementDigest: digest(token) },
    select: {
      id: true,
      state: true,
      viewsUsed: true,
      content: { select: { kind: true, deletedAt: true, purgedAt: true } },
      policy: { select: { maxViews: true, expiresAt: true } }
    }
  })
  if (!share) return unavailable()
  const [databaseClock] = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const now = databaseClock.now

  return NextResponse.json(
    {
      status:
        share.content.deletedAt !== null
          ? share.content.purgedAt === null
            ? 'Deletion pending'
            : 'Unavailable'
          : share.state === 'REVOKED'
            ? 'Revoked'
            : share.state === 'DESTROYED'
              ? 'Unavailable'
              : share.policy.expiresAt <= now
                ? 'Expired'
                : share.viewsUsed >= share.policy.maxViews
                  ? 'Exhausted'
                  : 'Active',
      viewsUsed: share.viewsUsed,
      maxViews: share.policy.maxViews,
      expiresAt: share.policy.expiresAt.toISOString(),
      kind: share.content.kind,
      canDelete:
        share.content.kind === 'NOTE' && share.content.deletedAt === null
    },
    {
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
    }
  )
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  if (!hasSameOrigin(request)) return unavailable()
  const { token } = await context.params
  const tokenDigest = digest(token)
  const changed = await prisma.$transaction(async (transaction) => {
    const share = await transaction.shareLink.findUnique({
      where: { managementDigest: tokenDigest },
      select: { id: true }
    })
    if (!share) return false
    return revokeShare(transaction, share.id)
  })
  if (!changed) return unavailable()
  return new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  })
}
