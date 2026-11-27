import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { hasSameOrigin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requestNoteDeletion } from '@/lib/share-lifecycle'

export const runtime = 'nodejs'

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function unavailable() {
  return NextResponse.json(
    { code: 'UNAVAILABLE', message: 'This management link is unavailable.' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  if (!hasSameOrigin(request)) return unavailable()
  const { token } = await context.params
  const changed = await prisma.$transaction(async (transaction) => {
    const share = await transaction.shareLink.findUnique({
      where: { managementDigest: digest(token) },
      select: { id: true }
    })
    if (!share) return false
    return requestNoteDeletion(transaction, share.id)
  })

  if (!changed) return unavailable()
  return new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  })
}
