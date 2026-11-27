import { createHash, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createSession,
  errorResponse,
  hasSameOrigin,
  sessionResponse
} from '@/lib/auth'
import { claimAbuseSlot, digestEmailAbuseBucket } from '@/lib/abuse-counter'
import { hashPassword, verifyPassword } from '@/lib/password'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128)
})
const dummyPasswordHash = hashPassword(
  'dummy-account-password-that-is-not-valid'
)

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse('Request could not be verified.', 403)
  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 4_096)
    return errorResponse('Check the submitted fields.', 400)
  const parsed = loginSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success)
    return errorResponse('Enter a valid email and password.', 400)

  const allowed = await prisma.$transaction(async (transaction) => {
    const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
      SELECT CURRENT_TIMESTAMP AS now
    `
    const windowStart = new Date(
      Math.floor(databaseClock.now.getTime() / 300_000) * 300_000
    )
    return claimAbuseSlot(
      transaction,
      digestEmailAbuseBucket('login', parsed.data.email),
      'LOGIN_ATTEMPT',
      windowStart,
      10
    )
  })
  if (!allowed) {
    return NextResponse.json(
      {
        code: 'RATE_LIMITED',
        message: 'Too many sign-in attempts. Try again in a few minutes.',
        requestId: randomUUID()
      },
      {
        status: 429,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' }
      }
    )
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email }
  })
  const passwordHash = user?.passwordHash ?? (await dummyPasswordHash)
  const matches = await verifyPassword(parsed.data.password, passwordHash)
  const valid = user && matches
  if (!user || !valid)
    return errorResponse('Email or password is incorrect.', 401)

  const existingToken = request.cookies.get('otv-session')?.value
  const session = await prisma.$transaction(async (transaction) => {
    if (existingToken) {
      await transaction.authSession.deleteMany({
        where: {
          tokenHash: createHash('sha256').update(existingToken).digest('hex')
        }
      })
    }
    return createSession(transaction, user.id)
  })
  return sessionResponse(
    { user: { id: user.id, name: user.name, email: user.email } },
    session.token
  )
}
