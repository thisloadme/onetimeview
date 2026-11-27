import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createSession,
  hasSameOrigin,
  sessionResponse,
  errorResponse
} from '@/lib/auth'
import { hashPassword } from '@/lib/password'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128)
})

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request))
    return errorResponse('Request could not be verified.', 403)
  const body = await request.text()
  if (Buffer.byteLength(body, 'utf8') > 4_096)
    return errorResponse('Check the submitted fields.', 400)
  const parsed = registerSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null)
  )
  if (!parsed.success)
    return errorResponse(
      'Enter a name, valid email, and password of at least 12 characters.',
      400
    )

  const passwordHash = await hashPassword(parsed.data.password)
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: { name: parsed.data.name, email: parsed.data.email, passwordHash }
      })
      const workspace = await transaction.workspace.create({
        data: {
          name: `${parsed.data.name}'s workspace`,
          memberships: { create: { userId: user.id, role: 'OWNER' } }
        }
      })
      const session = await createSession(transaction, user.id)
      return { user, workspace, session }
    })

    return sessionResponse(
      {
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email
        },
        workspaceId: result.workspace.id
      },
      result.session.token,
      201
    )
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      return errorResponse('An account with this email already exists.', 409)
    }
    return NextResponse.json(
      {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Unable to create the account right now.',
        requestId: crypto.randomUUID()
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
