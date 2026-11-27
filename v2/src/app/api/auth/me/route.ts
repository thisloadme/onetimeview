import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
  FREE_MONTHLY_SHARE_LIMIT,
  getMonthlyShareUsage
} from '@/lib/usage-counter'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request)
  if (!user)
    return NextResponse.json(
      { user: null },
      { headers: { 'Cache-Control': 'no-store' } }
    )

  const workspaceId = user.memberships[0]?.workspaceId ?? null
  const usage = workspaceId
    ? await getMonthlyShareUsage(prisma, workspaceId)
    : null

  return NextResponse.json(
    {
      user: { id: user.id, name: user.name, email: user.email },
      workspaceId,
      limits: {
        monthlySharesLimit: FREE_MONTHLY_SHARE_LIMIT,
        monthlySharesUsed: usage?.shareCount ?? 0,
        noteMaxViews: 10,
        noteMaxExpiryHours: 168
      }
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
