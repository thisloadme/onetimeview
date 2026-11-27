import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, getCurrentUser, hasSameOrigin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const schema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    timezone: z.string().trim().min(1).max(100).nullable().optional()
  })
  .strict()
  .refine((value) => value.name !== undefined || value.timezone !== undefined)

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export async function PUT(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse('Request could not be verified.', 403)

  const user = await getCurrentUser(request)
  if (!user) return errorResponse('Sign in to update your account.', 401)

  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 1_024)
    return errorResponse('Enter a name with up to 100 characters.', 400)

  const parsed = schema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (
    !parsed.success ||
    (parsed.data.timezone !== undefined &&
      parsed.data.timezone !== null &&
      !isTimeZone(parsed.data.timezone))
  )
    return errorResponse('Enter a valid name or IANA timezone.', 400)

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.timezone !== undefined
        ? { timezone: parsed.data.timezone }
        : {})
    },
    select: { id: true, name: true, email: true, timezone: true }
  })
  return NextResponse.json(
    { user: updated },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
