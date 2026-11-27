import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'

export const authCookieName = 'otv-session'
const sessionDurationSeconds = 60 * 60 * 24 * 7

export function digestSession(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function hasSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  return Boolean(origin && origin === process.env.APP_ORIGIN)
}

export async function createSession(
  transaction: Prisma.TransactionClient,
  userId: string
) {
  const token = randomBytes(32).toString('base64url')
  const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const expiresAt = new Date(
    databaseClock.now.getTime() + sessionDurationSeconds * 1_000
  )
  await transaction.authSession.create({
    data: { userId, tokenHash: digestSession(token), expiresAt }
  })
  return { token, expiresAt }
}

export function sessionResponse(body: unknown, token: string, status = 200) {
  const response = NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  })
  response.cookies.set(authCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: sessionDurationSeconds
  })
  return response
}

export async function getCurrentUser(request: NextRequest) {
  const token = request.cookies.get(authCookieName)?.value
  if (!token) return null

  return getUserForSession(token)
}

export async function getSignedInUser() {
  const token = (await cookies()).get(authCookieName)?.value
  return token ? getUserForSession(token) : null
}

export async function getUserForSession(token: string) {
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: digestSession(token) },
    include: { user: { include: { memberships: true } } }
  })
  const [databaseClock] = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  if (!session || session.expiresAt <= databaseClock.now) return null
  return session.user
}

export function errorResponse(message: string, status: number) {
  return NextResponse.json(
    {
      code: status === 401 ? 'UNAUTHENTICATED' : 'INVALID_REQUEST',
      message,
      requestId: randomUUID()
    },
    { status, headers: { 'Cache-Control': 'no-store' } }
  )
}
