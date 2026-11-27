import { createHmac, randomUUID } from 'node:crypto'
import type { Prisma } from '@/generated/prisma/client'

type Transaction = Prisma.TransactionClient
type EmailAbuseScope = 'login' | 'password-reset'
type CounterKind =
  | 'GUEST_CREATE'
  | 'PASSWORD_ATTEMPT'
  | 'LOGIN_ATTEMPT'
  | 'EMAIL_TOKEN_REQUEST'
  | 'ABUSE_REPORT'

export function digestEmailAbuseBucket(scope: EmailAbuseScope, email: string) {
  const secret = process.env.SESSION_SECRET
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes')
  }
  return createHmac('sha256', secret)
    .update(`onetimeview:email-abuse:${scope}:${email}`)
    .digest('hex')
}

export async function claimAbuseSlot(
  transaction: Transaction,
  bucketDigest: string,
  kind: CounterKind,
  periodStart: Date,
  limit: number
) {
  const rows = await transaction.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "AbuseCounter" ("id", "bucketDigest", "kind", "periodStart", "count", "updatedAt")
    VALUES (${randomUUID()}, ${bucketDigest}, ${kind}::"AbuseCounterKind", ${periodStart}, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("bucketDigest", "kind", "periodStart")
    DO UPDATE SET "count" = "AbuseCounter"."count" + 1, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "AbuseCounter"."count" < ${limit}
    RETURNING "count"
  `
  return rows.length === 1
}
