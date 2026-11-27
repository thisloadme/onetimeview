import { NextRequest, NextResponse } from 'next/server'
import {
  authCookieName,
  digestSession,
  errorResponse,
  hasSameOrigin
} from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse('Request could not be verified.', 403)
  const token = request.cookies.get(authCookieName)?.value
  if (token)
    await prisma.authSession.deleteMany({
      where: { tokenHash: digestSession(token) }
    })

  const response = NextResponse.json(
    { signedOut: true },
    { headers: { 'Cache-Control': 'no-store' } }
  )
  response.cookies.set(authCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0
  })
  return response
}
