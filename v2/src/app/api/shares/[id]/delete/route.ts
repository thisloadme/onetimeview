import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requestNoteDeletion } from '@/lib/share-lifecycle'

export const runtime = 'nodejs'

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
  if (!user) {
    return NextResponse.json(
      { code: 'UNAVAILABLE', message: 'Share not found.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const { id } = await context.params
  const workspaceIds = user.memberships.map(
    (membership) => membership.workspaceId
  )
  const changed = await prisma.$transaction(async (transaction) => {
    const share = await transaction.shareLink.findFirst({
      where: { id, workspaceId: { in: workspaceIds } },
      select: { id: true }
    })
    if (!share) return false
    return requestNoteDeletion(transaction, share.id)
  })

  return changed
    ? new NextResponse(null, {
        status: 204,
        headers: { 'Cache-Control': 'no-store' }
      })
    : NextResponse.json(
        { code: 'UNAVAILABLE', message: 'Note not found.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      )
}
