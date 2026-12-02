import { prisma } from '@/lib/prisma'

const hourMs = 60 * 60 * 1_000
const dayMs = 24 * hourMs

export async function purgeExpiredContentBatch() {
  const candidates = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT content."id"
    FROM "Content" AS content
    WHERE content."purgedAt" IS NULL
      AND EXISTS (
        SELECT 1 FROM "ShareLink" AS share
        WHERE share."contentId" = content."id"
      )
      AND NOT EXISTS (
        SELECT 1
        FROM "ShareLink" AS share
        JOIN "AccessPolicy" AS policy ON policy."id" = share."policyId"
        WHERE share."contentId" = content."id"
          AND CASE
            WHEN content."kind" <> 'SECRET'::"ContentKind" THEN
              COALESCE(content."deletedAt", policy."expiresAt") > CURRENT_TIMESTAMP - CASE
                WHEN EXISTS (
                  SELECT 1 FROM "Membership" AS membership
                  WHERE membership."workspaceId" = content."workspaceId"
                ) THEN INTERVAL '30 days'
                ELSE INTERVAL '24 hours'
              END
            ELSE NOT (
              (
                share."state" = 'REVOKED'::"ShareState"
                AND share."revokedAt" <= CURRENT_TIMESTAMP - INTERVAL '1 hour'
              )
              OR (
                share."state" <> 'REVOKED'::"ShareState"
                AND policy."expiresAt" <= CURRENT_TIMESTAMP - INTERVAL '1 hour'
              )
              OR (
                share."state" <> 'REVOKED'::"ShareState"
                AND share."viewsUsed" >= policy."maxViews"
                AND EXISTS (
                  SELECT 1 FROM "AccessSession" AS session
                  WHERE session."shareId" = share."id"
                    AND session."revokedAt" IS NULL
                )
                AND NOT EXISTS (
                  SELECT 1 FROM "AccessSession" AS session
                  WHERE session."shareId" = share."id"
                    AND session."revokedAt" IS NULL
                    AND session."expiresAt" > CURRENT_TIMESTAMP - INTERVAL '1 hour'
                )
              )
            )
          END
      )
    ORDER BY content."createdAt" ASC, content."id" ASC
    LIMIT 200
  `

  let purged = 0
  for (const candidate of candidates) {
    const didPurge = await prisma.$transaction(async (transaction) => {
      const [databaseClock] = await transaction.$queryRaw<Array<{ now: Date }>>`
        SELECT CURRENT_TIMESTAMP AS now
      `
      const transactionNow = databaseClock.now
      const [lockedContent] = await transaction.$queryRaw<
        Array<{ id: string; purgedAt: Date | null }>
      >`
        SELECT "id", "purgedAt"
        FROM "Content"
        WHERE "id" = ${candidate.id}
        FOR UPDATE
      `
      if (!lockedContent || lockedContent.purgedAt) return false

      const content = await transaction.content.findUnique({
        where: { id: candidate.id },
        include: {
          workspace: {
            select: { memberships: { select: { userId: true }, take: 1 } }
          },
          shares: {
            include: {
              policy: { select: { maxViews: true, expiresAt: true } },
              sessions: { select: { expiresAt: true, revokedAt: true } }
            }
          }
        }
      })
      if (!content || content.shares.length === 0) return false

      const isSecret = content.kind === 'SECRET'
      const noteRetentionMs =
        content.workspace.memberships.length > 0 ? 30 * dayMs : dayMs
      const allLinksEligible = content.shares.every((share) => {
        if (isSecret) {
          let terminalAt: Date | null = null
          if (share.state === 'REVOKED') {
            terminalAt = share.revokedAt
          } else if (share.policy.expiresAt <= transactionNow) {
            terminalAt = share.policy.expiresAt
          } else if (share.viewsUsed >= share.policy.maxViews) {
            const validSessionExpiries = share.sessions
              .filter((session) => session.revokedAt === null)
              .map((session) => session.expiresAt.getTime())
            if (validSessionExpiries.length > 0) {
              terminalAt = new Date(Math.max(...validSessionExpiries))
            }
          }
          return (
            terminalAt !== null &&
            transactionNow.getTime() >= terminalAt.getTime() + hourMs
          )
        }

        const retentionStart = content.deletedAt ?? share.policy.expiresAt
        return (
          transactionNow.getTime() >= retentionStart.getTime() + noteRetentionMs
        )
      })
      if (!allLinksEligible) return false

      const shareIds = content.shares.map((share) => share.id)
      await transaction.accessSession.updateMany({
        where: { shareId: { in: shareIds }, revokedAt: null },
        data: { revokedAt: transactionNow }
      })
      await transaction.shareLink.updateMany({
        where: { id: { in: shareIds } },
        data: {
          state: 'DESTROYED',
          secretContentId: null
        }
      })
      await transaction.secretPayload.deleteMany({
        where: { contentId: content.id }
      })
      await transaction.contentVersion.updateMany({
        where: { contentId: content.id },
        data: { title: null, body: null }
      })
      await transaction.accessPolicy.updateMany({
        where: { share: { contentId: content.id } },
        data: { passwordHash: null }
      })
      await transaction.accessEvent.createMany({
        data: shareIds.map((shareId) => ({
          shareId,
          type: 'CONTENT_PURGED',
          createdAt: transactionNow
        }))
      })
      await transaction.content.update({
        where: { id: content.id },
        data: { purgedAt: transactionNow }
      })
      return true
    })
    if (didPurge) purged += 1
  }

  return { examined: candidates.length, purged }
}

export async function purgeExpiredOperationalRecordsBatch() {
  return prisma.$transaction(async (transaction) => {
    const sessions = await transaction.$executeRaw`
      WITH expired AS (
        SELECT "id"
        FROM "AuthSession"
        WHERE "expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ORDER BY "expiresAt", "id"
        LIMIT 500
      )
      DELETE FROM "AuthSession" AS target
      USING expired
      WHERE target."id" = expired."id"
    `

    const emailTokens = await transaction.$executeRaw`
      WITH expired AS (
        SELECT "id"
        FROM "EmailToken"
        WHERE "expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ORDER BY "expiresAt", "id"
        LIMIT 500
      )
      DELETE FROM "EmailToken" AS target
      USING expired
      WHERE target."id" = expired."id"
    `

    const abuseCounters = await transaction.$executeRaw`
      WITH expired AS (
        SELECT "id"
        FROM "AbuseCounter"
        WHERE "periodStart" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - CASE
          WHEN "kind" IN ('GUEST_CREATE'::"AbuseCounterKind", 'ABUSE_REPORT'::"AbuseCounterKind")
            THEN INTERVAL '1 day'
          ELSE INTERVAL '10 minutes'
        END
        ORDER BY "periodStart", "id"
        LIMIT 500
      )
      DELETE FROM "AbuseCounter" AS target
      USING expired
      WHERE target."id" = expired."id"
    `

    const abuseReports = await transaction.$executeRaw`
      WITH expired AS (
        SELECT report."id"
        FROM "AbuseReport" AS report
        JOIN "AbuseReportReview" AS review ON review."reportId" = report."id"
        WHERE review."createdAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '90 days'
        ORDER BY review."createdAt", report."id"
        LIMIT 500
      )
      DELETE FROM "AbuseReport" AS target
      USING expired
      WHERE target."id" = expired."id"
    `

    return { sessions, emailTokens, abuseCounters, abuseReports }
  })
}
