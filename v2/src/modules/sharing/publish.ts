import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as scryptCallback
} from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { claimAbuseSlot } from '@/lib/abuse-counter'
import {
  claimMonthlyShareSlot,
  FREE_MONTHLY_SHARE_LIMIT
} from '@/lib/usage-counter'
import { markdownError } from '@/lib/markdown'
import { parseDestination } from '@/lib/destination'

const scrypt = promisify(scryptCallback)
const accessSettings = {
  maxViews: z.coerce.number().int().min(1).max(10).default(3),
  expiresInHours: z.coerce.number().int().min(1).max(168).default(24),
  password: z.string().max(128).optional().default('')
}

const noteInputSchema = z
  .object({
    kind: z.literal('NOTE').default('NOTE'),
    title: z.string().trim().max(200).default(''),
    content: z
      .string()
      .min(1)
      .refine((value) => value.trim().length > 0, 'Content cannot be empty')
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 65_536,
        'Content must be 64 KiB or less'
      )
      .superRefine((value, context) => {
        const error = markdownError(value)
        if (error) context.addIssue({ code: 'custom', message: error })
      }),
    ...accessSettings
  })
  .strict()

const linkInputSchema = z.strictObject({
  kind: z.literal('LINK'),
  title: z.string().trim().max(200).default(''),
  content: z.string().transform((value, context) => {
    const url = parseDestination(value)
    if (!url) {
      context.addIssue({
        code: 'custom',
        message: 'Enter an HTTP or HTTPS URL'
      })
      return z.NEVER
    }
    return url.href
  }),
  ...accessSettings
})

const secretInputSchema = z
  .object({
    kind: z.literal('SECRET'),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
    ciphertext: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .min(22)
      .max(87_403),
    maxViews: z.literal(1),
    expiresInHours: z.literal(1)
  })
  .strict()

const inputSchema = z.discriminatedUnion('kind', [
  noteInputSchema,
  secretInputSchema,
  linkInputSchema
])

type PublishResult =
  | {
      ok: true
      expiresAt: Date
      token: string
      managementToken: string
      maxViews: number
      passwordProtected: boolean
      kind: 'NOTE' | 'SECRET' | 'LINK'
    }
  | { ok: false; reason: 'invalid-input' }
  | { ok: false; reason: 'policy-limit' }
  | { ok: false; reason: 'invalid-password' }
  | { ok: false; reason: 'idempotency-key-reused' }
  | { ok: false; reason: 'idempotency-result-gone' }
  | {
      ok: false
      reason: 'quota'
      quota: 'daily' | 'monthly'
      retryAt: Date
    }

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  )
}

function decodeIdempotencyKey(value: string | null) {
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null
  const key = Buffer.from(value, 'base64url')
  if (key.length !== 32 || key.toString('base64url') !== value) return null
  return key
}

async function hashPassword(password: string) {
  if (!password) return null
  if (password.length < 8) return undefined

  const salt = randomBytes(16)
  const key = (await scrypt(password, salt, 64)) as Buffer
  return `scrypt$16384$8$1$${salt.toString('hex')}$${key.toString('hex')}`
}

function createCapability() {
  return randomBytes(32).toString('base64url')
}

export async function publishShare({
  input,
  identity,
  suppliedIdempotencyKey
}: {
  input: unknown
  identity:
    | { workspaceId: string; guestCapability: null }
    | { workspaceId: null; guestCapability: string }
  suppliedIdempotencyKey: string | null
}): Promise<PublishResult | { ok: false; reason: 'invalid-idempotency-key' }> {
  const { workspaceId, guestCapability } = identity
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid-input' }
  if (
    parsed.data.kind === 'LINK' &&
    process.env.OTV_ENABLE_LINK_SHARING !== 'true'
  )
    return { ok: false, reason: 'invalid-input' }
  const idempotencyKey = suppliedIdempotencyKey
    ? decodeIdempotencyKey(suppliedIdempotencyKey)
    : null
  if (suppliedIdempotencyKey && !idempotencyKey)
    return { ok: false, reason: 'invalid-idempotency-key' }

  const isSecret = parsed.data.kind === 'SECRET'
  const plainInput = parsed.data.kind !== 'SECRET' ? parsed.data : null
  const secretInput = parsed.data.kind === 'SECRET' ? parsed.data : null
  if (
    plainInput &&
    (plainInput.maxViews > (workspaceId ? 10 : 5) ||
      plainInput.expiresInHours > (workspaceId ? 168 : 24))
  )
    return { ok: false, reason: 'policy-limit' }

  const passwordHash = plainInput
    ? await hashPassword(plainInput.password)
    : null
  if (passwordHash === undefined)
    return { ok: false, reason: 'invalid-password' }

  const scopeIdentity = workspaceId
    ? `workspace:${workspaceId}`
    : `guest:${digest(guestCapability!)}`
  const idempotency = idempotencyKey
    ? {
        keyDigest: createHash('sha256').update(idempotencyKey).digest('hex'),
        scopeDigest: createHmac('sha256', idempotencyKey)
          .update(`publish-scope:v1:${scopeIdentity}`)
          .digest('hex'),
        requestDigest: createHmac('sha256', idempotencyKey)
          .update(`publish-request:v1:${JSON.stringify(parsed.data)}`)
          .digest('hex')
      }
    : null
  const token = idempotency
    ? createHmac('sha256', idempotencyKey!)
        .update(`share-token:v1:${idempotency.scopeDigest}`)
        .digest('base64url')
    : createCapability()
  const managementToken = idempotency
    ? createHmac('sha256', idempotencyKey!)
        .update(`management-token:v1:${idempotency.scopeDigest}`)
        .digest('base64url')
    : createCapability()

  let result: PublishResult
  try {
    const published = await prisma.$transaction(async (transaction) => {
      const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
        SELECT CURRENT_TIMESTAMP AS now
      `
      const now = databaseClock.now
      const findPreviousAttempt = async () => {
        if (!idempotency) return null
        const previous = await transaction.publishAttempt.findUnique({
          where: {
            scopeDigest_keyDigest: {
              scopeDigest: idempotency.scopeDigest,
              keyDigest: idempotency.keyDigest
            }
          },
          include: { share: { include: { policy: true } } }
        })
        if (!previous) return null
        if (previous.requestDigest !== idempotency.requestDigest)
          return {
            ok: false as const,
            reason: 'idempotency-key-reused' as const
          }
        if (!previous.share)
          return {
            ok: false as const,
            reason: 'idempotency-result-gone' as const
          }
        return {
          ok: true as const,
          expiresAt: previous.share.policy.expiresAt,
          maxViews: previous.share.policy.maxViews
        }
      }
      if (idempotency) {
        const previous = await findPreviousAttempt()
        if (previous) return previous
      }

      const expiresAt = new Date(
        now.getTime() + parsed.data.expiresInHours * 60 * 60 * 1_000
      )
      if (!workspaceId) {
        const periodStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
        )
        const hasQuota = await claimAbuseSlot(
          transaction,
          digest(guestCapability!),
          'GUEST_CREATE',
          periodStart,
          5
        )
        if (!hasQuota) {
          const previous = await findPreviousAttempt()
          if (previous) return previous
          return {
            ok: false as const,
            reason: 'quota' as const,
            quota: 'daily' as const,
            retryAt: new Date(
              Date.UTC(
                now.getUTCFullYear(),
                now.getUTCMonth(),
                now.getUTCDate() + 1
              )
            )
          }
        }
      } else {
        const periodStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
        )
        const hasQuota = await claimMonthlyShareSlot(
          transaction,
          workspaceId,
          periodStart,
          FREE_MONTHLY_SHARE_LIMIT
        )
        if (!hasQuota) {
          const previous = await findPreviousAttempt()
          if (previous) return previous
          return {
            ok: false as const,
            reason: 'quota' as const,
            quota: 'monthly' as const,
            retryAt: new Date(
              Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
            )
          }
        }
      }

      const ownerWorkspaceId =
        workspaceId ??
        (await transaction.workspace.create({ data: { name: 'Guest share' } }))
          .id
      const content = await transaction.content.create({
        data: {
          workspaceId: ownerWorkspaceId,
          kind: parsed.data.kind
        }
      })
      const version = await transaction.contentVersion.create({
        data: {
          contentId: content.id,
          title: plainInput?.title ?? 'Secret',
          body: plainInput?.content ?? ''
        }
      })
      if (isSecret) {
        await transaction.secretPayload.create({
          data: {
            contentId: content.id,
            nonce: secretInput!.nonce,
            ciphertext: secretInput!.ciphertext
          }
        })
      }
      const maxViews = parsed.data.maxViews
      const policy = await transaction.accessPolicy.create({
        data: {
          maxViews,
          expiresAt,
          passwordHash,
          sessionTtlSec: isSecret ? 300 : 600
        }
      })
      const share = await transaction.shareLink.create({
        data: {
          workspaceId: ownerWorkspaceId,
          contentId: content.id,
          contentVersionId: version.id,
          policyId: policy.id,
          secretContentId: isSecret ? content.id : null,
          tokenDigest: digest(token),
          managementDigest: digest(managementToken)
        }
      })
      if (idempotency)
        await transaction.publishAttempt.create({
          data: { ...idempotency, shareId: share.id }
        })
      return { ok: true as const, expiresAt, maxViews }
    })
    if (!published.ok) {
      result = published
    } else {
      result = {
        ok: true,
        expiresAt: published.expiresAt,
        token,
        managementToken,
        maxViews: published.maxViews,
        passwordProtected: Boolean(passwordHash),
        kind: parsed.data.kind
      }
    }
  } catch (error) {
    if (!idempotency || !isUniqueConstraintError(error)) throw error
    const previous = await prisma.publishAttempt.findUnique({
      where: {
        scopeDigest_keyDigest: {
          scopeDigest: idempotency.scopeDigest,
          keyDigest: idempotency.keyDigest
        }
      },
      include: { share: { include: { policy: true } } }
    })
    if (!previous) throw error
    if (previous.requestDigest !== idempotency.requestDigest)
      result = { ok: false, reason: 'idempotency-key-reused' }
    else if (!previous.share)
      result = { ok: false, reason: 'idempotency-result-gone' }
    else
      result = {
        ok: true,
        expiresAt: previous.share.policy.expiresAt,
        token,
        managementToken,
        maxViews: parsed.data.maxViews,
        passwordProtected: Boolean(passwordHash),
        kind: parsed.data.kind
      }
  }

  if (!result.ok) return result
  return result
}
