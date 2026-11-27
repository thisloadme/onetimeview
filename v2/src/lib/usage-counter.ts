import { randomUUID } from 'node:crypto'
import type { Prisma } from '@/generated/prisma/client'

export const FREE_MONTHLY_SHARE_LIMIT = 30

type UsageReader = Pick<Prisma.TransactionClient, '$queryRaw' | 'usageCounter'>

export async function getMonthlyShareUsage(
  database: UsageReader,
  workspaceId: string
) {
  const [databaseClock] = await database.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const periodStart = new Date(
    Date.UTC(
      databaseClock.now.getUTCFullYear(),
      databaseClock.now.getUTCMonth(),
      1
    )
  )
  const usage = await database.usageCounter.findUnique({
    where: { workspaceId_periodStart: { workspaceId, periodStart } },
    select: { shareCount: true }
  })

  return { periodStart, shareCount: usage?.shareCount ?? 0 }
}

export async function claimMonthlyShareSlot(
  transaction: Prisma.TransactionClient,
  workspaceId: string,
  periodStart: Date,
  limit: number
) {
  const rows = await transaction.$queryRaw<Array<{ shareCount: number }>>`
    INSERT INTO "UsageCounter" (
      "id", "workspaceId", "periodStart", "shareCount", "createdAt", "updatedAt"
    )
    VALUES (
      ${randomUUID()}, ${workspaceId}, ${periodStart}, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    )
    ON CONFLICT ("workspaceId", "periodStart")
    DO UPDATE SET
      "shareCount" = "UsageCounter"."shareCount" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
    WHERE "UsageCounter"."shareCount" < ${limit}
    RETURNING "shareCount"
  `
  return rows.length === 1
}
