import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { authCookieName, digestSession, hasSameOrigin } from '@/lib/auth'
import { digestEmailToken } from '@/lib/email-token'
import { hashPassword } from '@/lib/password'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const schema = z.object({
  token: z.string().min(40).max(64),
  password: z.string().min(12).max(128)
})

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return NextResponse.json(
      { code: 'INVALID_ORIGIN', message: 'Request could not be verified.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 2_048)
    return NextResponse.json(
      {
        code: 'INVALID_INPUT',
        message: 'The reset link is invalid or expired.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  const parsed = schema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success)
    return NextResponse.json(
      {
        code: 'INVALID_INPUT',
        message:
          'Use a password of at least 12 characters and check the reset link.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )

  const tokenDigest = digestEmailToken(parsed.data.token)
  const candidate = await prisma.emailToken.findUnique({
    where: { digest: tokenDigest },
    select: { id: true, kind: true, expiresAt: true, usedAt: true }
  })
  const [databaseClock] = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  if (
    !candidate ||
    candidate.kind !== 'RESET_PASSWORD' ||
    candidate.usedAt ||
    candidate.expiresAt <= databaseClock.now
  ) {
    return NextResponse.json(
      {
        code: 'INVALID_TOKEN',
        message: 'The reset link is invalid or expired.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const passwordHash = await hashPassword(parsed.data.password)
  const redeemed = await prisma.$transaction(async (transaction) => {
    const [transactionClock] = await transaction.$queryRaw<
      Array<{ now: Date }>
    >`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const now = transactionClock.now
    const claimed = await transaction.emailToken.updateMany({
      where: {
        id: candidate.id,
        kind: 'RESET_PASSWORD',
        usedAt: null,
        expiresAt: { gt: now }
      },
      data: { usedAt: now }
    })
    if (claimed.count !== 1) return false
    const token = await transaction.emailToken.findUnique({
      where: { id: candidate.id }
    })
    if (!token) return false
    await transaction.user.update({
      where: { id: token.userId },
      data: { passwordHash }
    })
    await transaction.authSession.deleteMany({
      where: { userId: token.userId }
    })
    return true
  })

  if (!redeemed)
    return NextResponse.json(
      {
        code: 'INVALID_TOKEN',
        message: 'The reset link is invalid or expired.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  const response = NextResponse.json(
    { reset: true },
    { headers: { 'Cache-Control': 'no-store' } }
  )
  const sessionToken = request.cookies.get(authCookieName)?.value
  if (sessionToken)
    await prisma.authSession.deleteMany({
      where: { tokenHash: digestSession(sessionToken) }
    })
  response.cookies.set(authCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0
  })
  return response
}
