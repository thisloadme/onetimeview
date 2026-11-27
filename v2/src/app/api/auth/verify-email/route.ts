import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { claimAbuseSlot } from '@/lib/abuse-counter'
import { sendAccountEmail } from '@/lib/email'
import { createEmailToken, digestEmailToken } from '@/lib/email-token'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const tokenSchema = z.object({ token: z.string().min(40).max(64) })

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return NextResponse.json(
      { code: 'INVALID_ORIGIN', message: 'Request could not be verified.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 1_024)
    return NextResponse.json(
      {
        code: 'INVALID_INPUT',
        message: 'This verification link is no longer available.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  const parsed = tokenSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success)
    return NextResponse.json(
      {
        code: 'INVALID_INPUT',
        message: 'This verification link is no longer available.'
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )

  const tokenDigest = digestEmailToken(parsed.data.token)
  const result = await prisma.$transaction(async (transaction) => {
    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const now = databaseClock.now
    const token = await transaction.emailToken.findUnique({
      where: { digest: tokenDigest }
    })
    if (
      !token ||
      token.kind !== 'VERIFY_EMAIL' ||
      token.usedAt ||
      token.expiresAt <= now
    )
      return false
    const redeemed = await transaction.emailToken.updateMany({
      where: { id: token.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now }
    })
    if (redeemed.count !== 1) return false
    await transaction.user.update({
      where: { id: token.userId },
      data: { emailVerifiedAt: now }
    })
    return true
  })
  return result
    ? NextResponse.json(
        { verified: true },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    : NextResponse.json(
        {
          code: 'INVALID_TOKEN',
          message: 'This verification link is no longer available.'
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
}

export async function PUT(request: NextRequest) {
  if (!hasSameOrigin(request))
    return NextResponse.json(
      { code: 'INVALID_ORIGIN', message: 'Request could not be verified.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  const user = await getCurrentUser(request)
  if (!user)
    return NextResponse.json(
      {
        code: 'UNAUTHENTICATED',
        message: 'Sign in to request a verification email.'
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  if (user.emailVerifiedAt)
    return NextResponse.json(
      { sent: true },
      { headers: { 'Cache-Control': 'no-store' } }
    )

  const allowed = await prisma.$transaction(async (transaction) => {
    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const periodStart = new Date(
      Math.floor(databaseClock.now.getTime() / 600_000) * 600_000
    )
    return claimAbuseSlot(
      transaction,
      `verify:${user.id}`,
      'EMAIL_TOKEN_REQUEST',
      periodStart,
      3
    )
  })
  if (!allowed)
    return NextResponse.json(
      {
        code: 'RATE_LIMITED',
        message: 'Try again later.',
        requestId: randomUUID()
      },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    )

  const { token, digest } = createEmailToken()
  await prisma.$transaction(async (transaction) => {
    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const now = databaseClock.now
    await transaction.emailToken.updateMany({
      where: { userId: user.id, kind: 'VERIFY_EMAIL', usedAt: null },
      data: { usedAt: now }
    })
    await transaction.emailToken.create({
      data: {
        userId: user.id,
        digest,
        kind: 'VERIFY_EMAIL',
        expiresAt: new Date(now.getTime() + 60 * 60 * 1_000)
      }
    })
  })

  try {
    const origin = process.env.APP_ORIGIN
    if (!origin) throw new Error('APP_ORIGIN is not configured')
    const link = new URL('/verify-email', origin)
    link.hash = new URLSearchParams({ token }).toString()
    await sendAccountEmail(
      user.email,
      'Verify your OneTimeView email',
      `Verify your email address using this link. It expires in one hour.\n\n${link.toString()}\n\nIf you did not create this account, ignore this email.`
    )
    return NextResponse.json(
      { sent: true },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    console.error(
      JSON.stringify({
        event: 'account_email_delivery_failed',
        requestId: randomUUID()
      })
    )
    return NextResponse.json(
      {
        code: 'DELIVERY_UNAVAILABLE',
        message: 'Unable to send the email right now.',
        requestId: randomUUID()
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
