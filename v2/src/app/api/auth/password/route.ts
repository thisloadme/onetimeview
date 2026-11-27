import { createHash, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createSession,
  errorResponse,
  getCurrentUser,
  hasSameOrigin,
  sessionResponse
} from '@/lib/auth'
import { hashPassword, verifyPassword } from '@/lib/password'
import { claimAbuseSlot } from '@/lib/abuse-counter'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const schema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128)
})

export async function PUT(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse('Request could not be verified.', 403)

  const user = await getCurrentUser(request)
  if (!user) return errorResponse('Sign in to change your password.', 401)

  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 2_048)
    return errorResponse('Check the password fields and try again.', 400)

  const parsed = schema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success)
    return errorResponse(
      'Use your current password and a new password of at least 12 characters.',
      400
    )

  const allowed = await prisma.$transaction(async (transaction) => {
    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const windowStart = new Date(
      Math.floor(databaseClock.now.getTime() / 300_000) * 300_000
    )
    return claimAbuseSlot(
      transaction,
      createHash('sha256').update(`account-password:${user.id}`).digest('hex'),
      'PASSWORD_ATTEMPT',
      windowStart,
      5
    )
  })
  if (!allowed)
    return NextResponse.json(
      {
        code: 'RATE_LIMITED',
        message: 'Too many attempts. Try again in a few minutes.',
        requestId: randomUUID()
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': '300'
        }
      }
    )

  if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash)))
    return errorResponse('The current password is incorrect.', 401)

  const passwordHash = await hashPassword(parsed.data.newPassword)
  const result = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash }
    })
    if (updated.count !== 1) return null

    await transaction.authSession.deleteMany({ where: { userId: user.id } })
    return createSession(transaction, user.id)
  })

  if (!result)
    return errorResponse('Sign in again before changing your password.', 409)

  return sessionResponse(
    {
      passwordChanged: true,
      user: { id: user.id, name: user.name, email: user.email }
    },
    result.token
  )
}
