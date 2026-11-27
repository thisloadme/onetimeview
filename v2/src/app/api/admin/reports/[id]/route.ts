import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { isAbuseOperator } from '@/lib/abuse-operator'
import { prisma } from '@/lib/prisma'
import { revokeShare } from '@/lib/share-lifecycle'

export const runtime = 'nodejs'

const actionSchema = z
  .object({ action: z.enum(['DISABLE_SHARE', 'DISMISS_REPORT']) })
  .strict()

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!hasSameOrigin(request)) {
    return errorResponse('Request could not be verified.', 403)
  }

  const user = await getCurrentUser(request)
  if (!user || !isAbuseOperator(user)) {
    return errorResponse('Request could not be verified.', 404)
  }

  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 256) {
    return errorResponse('Invalid review action.', 400)
  }
  const parsed = actionSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success) return errorResponse('Invalid review action.', 400)

  const { id } = await context.params
  const outcome = await prisma.$transaction(async (transaction) => {
    const [lockedReport] = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "AbuseReport"
      WHERE "id" = ${id}
      FOR UPDATE
    `
    if (!lockedReport) return 'MISSING' as const

    const report = await transaction.abuseReport.findUnique({
      where: { id },
      select: { id: true, shareId: true, review: { select: { id: true } } }
    })
    if (!report) return 'MISSING' as const
    if (report.review) return 'ALREADY_REVIEWED' as const

    if (parsed.data.action === 'DISABLE_SHARE') {
      const revoked = await revokeShare(transaction, report.shareId)
      if (!revoked) return 'MISSING' as const
    }

    const [clock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    await transaction.abuseReportReview.create({
      data: {
        reportId: report.id,
        actorUserId: user.id,
        action: parsed.data.action,
        createdAt: clock.now
      }
    })
    return 'SAVED' as const
  })

  if (outcome === 'MISSING') {
    return errorResponse('Report not found.', 404)
  }
  if (outcome === 'SAVED') {
    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' }
    })
  }
  return errorResponse('Report was already reviewed.', 409)
}
