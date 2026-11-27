import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { hasSameOrigin } from '@/lib/auth'
import {
  createBrowserSessionToken,
  browserSessionTtlSeconds,
  getShareViewerState,
  revealShare
} from '@/modules/sharing/reveal'

export const runtime = 'nodejs'

const browserCookie = 'otv-browser'
const revealSchema = z.object({
  idempotencyKey: z.string().uuid(),
  password: z.string().max(128).default('')
})

function unavailable() {
  return NextResponse.json(
    {
      code: 'UNAVAILABLE',
      message: 'This link is no longer available.',
      requestId: randomUUID()
    },
    {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
    }
  )
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params
  const browserToken = request.cookies.get(browserCookie)?.value
  const state = await getShareViewerState({
    token,
    browserToken: browserToken ?? null,
    idempotencyKey: request.headers.get('x-reveal-key')
  })
  if (!state) return unavailable()

  const response = NextResponse.json(state, {
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  })
  if (!browserToken) {
    response.cookies.set(browserCookie, createBrowserSessionToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: browserSessionTtlSeconds
    })
  }
  return response
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  if (!hasSameOrigin(request)) return unavailable()
  const browserToken = request.cookies.get(browserCookie)?.value
  if (!browserToken) return unavailable()

  const requestText = await request.text()
  if (Buffer.byteLength(requestText, 'utf8') > 1_024) return unavailable()
  const parsed = revealSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(requestText))
      .catch(() => null)
  )
  if (!parsed.success) return unavailable()

  const { token } = await context.params
  const outcome = await revealShare({
    token,
    browserToken,
    idempotencyKey: parsed.data.idempotencyKey,
    password: parsed.data.password
  })
  if (!outcome.ok) {
    if (outcome.reason === 'rate-limited')
      return NextResponse.json(
        {
          code: 'RATE_LIMITED',
          message: 'Too many password attempts. Try again in a few minutes.',
          requestId: randomUUID()
        },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer'
          }
        }
      )
    if (outcome.reason === 'invalid-credential')
      return NextResponse.json(
        {
          code: 'INVALID_CREDENTIAL',
          message: 'The password is incorrect.',
          requestId: randomUUID()
        },
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer'
          }
        }
      )
    return unavailable()
  }
  return NextResponse.json(outcome.content, {
    headers: {
      'Cache-Control': 'no-store, private',
      'Referrer-Policy': 'no-referrer'
    }
  })
}
