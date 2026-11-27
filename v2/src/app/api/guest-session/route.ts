import { NextRequest, NextResponse } from 'next/server'
import {
  createGuestCapability,
  guestCookieName,
  verifyGuestCapability
} from '@/lib/guest-capability'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const existing = request.cookies.get(guestCookieName)?.value
  if (verifyGuestCapability(existing)) {
    return NextResponse.json(
      { ready: true },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const response = NextResponse.json(
    { ready: true },
    { headers: { 'Cache-Control': 'no-store' } }
  )
  response.cookies.set(guestCookieName, createGuestCapability(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 24 * 30
  })
  return response
}
