import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, getCurrentUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser(request)
  if (!user) return errorResponse('Sign in to export your account data.', 401)

  const data = await prisma.$transaction(
    async (transaction) => {
      const account = await transaction.user.findUnique({
        where: { id: user.id },
        select: {
          name: true,
          email: true,
          emailVerifiedAt: true,
          createdAt: true,
          memberships: {
            select: { workspaceId: true, role: true, createdAt: true }
          }
        }
      })
      if (!account) return null

      const workspaceIds = account.memberships.map(
        (membership) => membership.workspaceId
      )
      const [workspaces, contents, usage] = await Promise.all([
        transaction.workspace.findMany({
          where: { id: { in: workspaceIds } },
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, createdAt: true }
        }),
        transaction.content.findMany({
          where: { workspaceId: { in: workspaceIds } },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            workspaceId: true,
            kind: true,
            createdAt: true,
            updatedAt: true,
            deletedAt: true,
            purgedAt: true,
            versions: {
              orderBy: { createdAt: 'asc' },
              select: { title: true, body: true, createdAt: true }
            },
            secret: {
              select: { nonce: true, ciphertext: true, createdAt: true }
            },
            shares: {
              orderBy: { createdAt: 'asc' },
              select: {
                state: true,
                viewsUsed: true,
                revokedAt: true,
                createdAt: true,
                policy: {
                  select: {
                    maxViews: true,
                    expiresAt: true,
                    sessionTtlSec: true,
                    passwordHash: true,
                    createdAt: true
                  }
                },
                events: {
                  orderBy: { createdAt: 'asc' },
                  select: { type: true, createdAt: true }
                },
                abuseReports: {
                  orderBy: { createdAt: 'asc' },
                  select: {
                    category: true,
                    createdAt: true,
                    review: { select: { action: true, createdAt: true } }
                  }
                }
              }
            }
          }
        }),
        transaction.usageCounter.findMany({
          where: { workspaceId: { in: workspaceIds } },
          orderBy: { periodStart: 'asc' },
          select: { workspaceId: true, periodStart: true, shareCount: true }
        })
      ])

      const workspaceMemberships = new Map(
        account.memberships.map((membership) => [
          membership.workspaceId,
          { role: membership.role, joinedAt: membership.createdAt }
        ])
      )
      const exportedAt = new Date()
      return {
        format: 'onetimeview-account-export',
        formatVersion: 1,
        exportedAt: exportedAt.toISOString(),
        account: {
          name: account.name,
          email: account.email,
          emailVerifiedAt: account.emailVerifiedAt,
          createdAt: account.createdAt
        },
        workspaces: workspaces.map((workspace) => ({
          id: workspace.id,
          name: workspace.name,
          membership: workspaceMemberships.get(workspace.id) ?? null,
          createdAt: workspace.createdAt
        })),
        contents: contents.map((content) => ({
          id: content.id,
          workspaceId: content.workspaceId,
          kind: content.kind,
          createdAt: content.createdAt,
          updatedAt: content.updatedAt,
          deletedAt: content.deletedAt,
          purgedAt: content.purgedAt,
          versions: content.versions,
          secretPayload: content.secret,
          shares: content.shares.map((share) => ({
            state: share.state,
            viewsUsed: share.viewsUsed,
            revokedAt: share.revokedAt,
            createdAt: share.createdAt,
            policy: {
              maxViews: share.policy.maxViews,
              expiresAt: share.policy.expiresAt,
              sessionTtlSec: share.policy.sessionTtlSec,
              passwordProtected: Boolean(share.policy.passwordHash),
              createdAt: share.policy.createdAt
            },
            events: share.events,
            abuseReports: share.abuseReports
          }))
        })),
        usage
      }
    },
    { isolationLevel: 'RepeatableRead' }
  )
  if (!data) return errorResponse('Sign in to export your account data.', 401)
  const exportedAt = new Date(data.exportedAt)
  const filenameDate = exportedAt.toISOString().slice(0, 10)

  return new NextResponse(JSON.stringify(data), {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="onetimeview-account-${filenameDate}.json"`,
      'Content-Type': 'application/json; charset=utf-8',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    }
  })
}
