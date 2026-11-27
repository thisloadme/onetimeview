import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { claimAbuseSlot } from '@/lib/abuse-counter'
import { hasSameOrigin } from '@/lib/auth'

export const runtime = 'nodejs'

const reportSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    category: z.enum([
      'SPAM',
      'PHISHING',
      'HARASSMENT',
      'NON_CONSENSUAL',
      'OTHER'
    ])
  })
  .strict()

const genericResponse = () =>
  NextResponse.json(
    {
      message: 'If this link can be reviewed, the report has been received.'
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer'
      }
    }
  )

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json(
      { message: 'Request could not be verified.' },
      {
        status: 403,
        headers: {
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer'
        }
      }
    )
  }

  const requestText = await request.text()
  if (Buffer.byteLength(requestText, 'utf8') > 2_048) return genericResponse()

  const parsed = reportSchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(requestText))
      .catch(() => null)
  )
  if (!parsed.success) return genericResponse()

  const tokenDigest = createHash('sha256')
    .update(parsed.data.token)
    .digest('hex')

  try {
    await prisma.$transaction(async (transaction) => {
      const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
        SELECT CURRENT_TIMESTAMP AS now
      `
      const share = await transaction.shareLink.findUnique({
        where: { tokenDigest },
        select: { id: true }
      })
      if (!share) return

      const periodStart = new Date(
        Date.UTC(
          databaseClock.now.getUTCFullYear(),
          databaseClock.now.getUTCMonth(),
          databaseClock.now.getUTCDate()
        )
      )
      const allowed = await claimAbuseSlot(
        transaction,
        createHash('sha256').update(`report:${share.id}`).digest('hex'),
        'ABUSE_REPORT',
        periodStart,
        10
      )
      if (!allowed) return

      await transaction.abuseReport.create({
        data: { shareId: share.id, category: parsed.data.category }
      })
    })
  } catch {
    return NextResponse.json(
      { message: 'The report could not be submitted. Try again later.' },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer'
        }
      }
    )
  }

  return genericResponse()
}
