import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, getCurrentUser } from '@/lib/auth'
import { isAbuseOperator } from '@/lib/abuse-operator'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request)
  if (!user || !isAbuseOperator(user)) {
    return errorResponse('Request could not be verified.', 404)
  }

  const reports = await prisma.abuseReport.findMany({
    where: { review: null },
    orderBy: { createdAt: 'asc' },
    take: 100,
    select: {
      id: true,
      category: true,
      createdAt: true,
      share: {
        select: {
          state: true,
          viewsUsed: true,
          content: { select: { kind: true } },
          policy: { select: { maxViews: true, expiresAt: true } }
        }
      }
    }
  })

  return NextResponse.json(
    {
      reports: reports.map((report) => ({
        id: report.id,
        category: report.category,
        createdAt: report.createdAt.toISOString(),
        share: {
          state: report.share.state,
          kind: report.share.content.kind,
          viewsUsed: report.share.viewsUsed,
          maxViews: report.share.policy.maxViews,
          expiresAt: report.share.policy.expiresAt.toISOString()
        }
      }))
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow'
      }
    }
  )
}
