import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { guestCookieName, verifyGuestCapability } from '@/lib/guest-capability'
import { getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { publishShare } from '@/modules/sharing/publish'

export const runtime = 'nodejs'

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json(
    { code, message, requestId: randomUUID() },
    { status, headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse(
      'INVALID_ORIGIN',
      'Request could not be verified.',
      403
    )

  const user = await getCurrentUser(request)
  const workspaceId = user?.memberships[0]?.workspaceId ?? null
  if (user && !workspaceId)
    return errorResponse(
      'WORKSPACE_UNAVAILABLE',
      'Unable to create a share for this account.',
      409
    )

  const guestCapability = request.cookies.get(guestCookieName)?.value ?? null
  if (!user && (!guestCapability || !verifyGuestCapability(guestCapability)))
    return errorResponse(
      'GUEST_SESSION_REQUIRED',
      'Reload the page and try again.',
      401
    )

  const requestBody = await request.text()
  if (Buffer.byteLength(requestBody, 'utf8') > 90_000)
    return errorResponse(
      'REQUEST_TOO_LARGE',
      'The submitted content exceeds the limit.',
      413
    )
  const input = await Promise.resolve()
    .then(() => JSON.parse(requestBody) as unknown)
    .catch(() => null)
  const outcome = await publishShare({
    input,
    identity: user
      ? { workspaceId: workspaceId!, guestCapability: null }
      : { workspaceId: null, guestCapability: guestCapability! },
    suppliedIdempotencyKey: request.headers.get('idempotency-key')
  })

  if (!outcome.ok) {
    if (outcome.reason === 'invalid-input')
      return errorResponse(
        'INVALID_INPUT',
        'Check the content and access settings.',
        400
      )
    if (outcome.reason === 'invalid-idempotency-key')
      return errorResponse(
        'INVALID_IDEMPOTENCY_KEY',
        'The request could not be verified.',
        400
      )
    if (outcome.reason === 'policy-limit')
      return errorResponse(
        'POLICY_LIMIT_EXCEEDED',
        user
          ? 'This account allows up to 10 views and seven days per Note.'
          : 'Guest Notes allow up to five views and 24 hours.',
        400
      )
    if (outcome.reason === 'invalid-password')
      return errorResponse(
        'INVALID_PASSWORD',
        'Use at least 8 characters for the password.',
        400
      )
    if (outcome.reason === 'idempotency-key-reused')
      return errorResponse(
        'IDEMPOTENCY_KEY_REUSED',
        'Retry the original request or start a new share.',
        409
      )
    if (outcome.reason === 'idempotency-result-gone')
      return errorResponse(
        'IDEMPOTENCY_RESULT_GONE',
        'The original share is no longer available.',
        410
      )

    const retryAfter = Math.max(
      1,
      Math.ceil((outcome.retryAt.getTime() - Date.now()) / 1_000)
    )
    return NextResponse.json(
      {
        code: 'CREATION_LIMIT_REACHED',
        message:
          outcome.quota === 'monthly'
            ? 'The monthly share limit has been reached. Try again next month.'
            : 'The daily link limit has been reached. Try again tomorrow.',
        requestId: randomUUID()
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(retryAfter)
        }
      }
    )
  }

  const origin = process.env.APP_ORIGIN
  if (!origin) throw new Error('APP_ORIGIN must be configured')
  return NextResponse.json(
    {
      shareUrl: new URL(`/v/${outcome.token}`, origin).toString(),
      managementUrl: new URL(
        `/manage/${outcome.managementToken}`,
        origin
      ).toString(),
      expiresAt: outcome.expiresAt.toISOString(),
      maxViews: outcome.maxViews,
      passwordProtected: outcome.passwordProtected,
      kind: outcome.kind
    },
    {
      status: 201,
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
    }
  )
}
