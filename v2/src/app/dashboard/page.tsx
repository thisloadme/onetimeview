import Link from 'next/link'
import { BrandLink } from '@/app/components/BrandLink'
import { redirect } from 'next/navigation'
import { ThemeControl } from '@/app/components/ThemeControl'
import { Prisma } from '@/generated/prisma/client'
import { getSignedInUser } from '@/lib/auth'
import { isAbuseOperator } from '@/lib/abuse-operator'
import { prisma } from '@/lib/prisma'
import {
  FREE_MONTHLY_SHARE_LIMIT,
  getMonthlyShareUsage
} from '@/lib/usage-counter'
import { SignOutButton } from './SignOutButton'
import { ShareActions } from './ShareActions'
import { ShareFilters } from './ShareFilters'
import { VerificationNotice } from './VerificationNotice'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'My shares — OneTimeView',
  robots: { index: false, follow: false }
}

const statuses = [
  'ACTIVE',
  'EXHAUSTED',
  'EXPIRED',
  'REVOKED',
  'DELETION_PENDING',
  'UNAVAILABLE'
] as const
const pageSize = 20

type DashboardStatus = (typeof statuses)[number]

const statusLabels: Record<DashboardStatus, string> = {
  ACTIVE: 'Active',
  EXHAUSTED: 'Exhausted',
  EXPIRED: 'Expired',
  REVOKED: 'Revoked',
  DELETION_PENDING: 'Deletion pending',
  UNAVAILABLE: 'Unavailable'
}

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

function parseUtcDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : value
}

function buildPageHref(
  page: number,
  search: string,
  kind: string,
  status: string,
  createdFrom: string,
  createdThrough: string
) {
  const query = new URLSearchParams()
  if (search) query.set('search', search)
  if (kind) query.set('type', kind)
  if (status) query.set('status', status)
  if (createdFrom) query.set('from', createdFrom)
  if (createdThrough) query.set('to', createdThrough)
  query.set('page', String(page))
  return `/dashboard?${query.toString()}`
}

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const search = readParam(params.search).trim().slice(0, 100)
  const kind = ['NOTE', 'SECRET', 'LINK'].includes(readParam(params.type))
    ? readParam(params.type)
    : ''
  const requestedStatus = readParam(params.status)
  const status = statuses.includes(requestedStatus as DashboardStatus)
    ? (requestedStatus as DashboardStatus)
    : ''
  const requestedCreatedFrom = readParam(params.from)
  const requestedCreatedThrough = readParam(params.to)
  const createdFrom = parseUtcDate(requestedCreatedFrom)
  const createdThrough = parseUtcDate(requestedCreatedThrough)
  const invalidDateFilter =
    (requestedCreatedFrom !== '' && !createdFrom) ||
    (requestedCreatedThrough !== '' && !createdThrough) ||
    Boolean(createdFrom && createdThrough && createdFrom > createdThrough)
  const activeFilterCount = [
    search,
    kind,
    status,
    requestedCreatedFrom,
    requestedCreatedThrough
  ].filter(Boolean).length
  const requestedPage = Number.parseInt(readParam(params.page), 10)
  const requestedPageNumber = Number.isFinite(requestedPage)
    ? Math.max(1, requestedPage)
    : 1

  const user = await getSignedInUser()
  if (!user) redirect('/login')

  const workspaceId = user.memberships[0]?.workspaceId
  const monthlyUsage = workspaceId
    ? await getMonthlyShareUsage(prisma, workspaceId)
    : { shareCount: 0 }
  const sharesRemaining = Math.max(
    0,
    FREE_MONTHLY_SHARE_LIMIT - monthlyUsage.shareCount
  )
  const [databaseClock] = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const dashboardNow = databaseClock.now
  const [activeShares, successfulViews, expiringShares] = workspaceId
    ? await Promise.all([
        prisma.shareLink.count({
          where: {
            workspaceId,
            state: 'ACTIVE',
            content: { deletedAt: null, purgedAt: null },
            policy: { expiresAt: { gt: new Date() } }
          }
        }),
        prisma.accessEvent.count({
          where: {
            share: { workspaceId },
            type: 'REVEAL_SUCCESS'
          }
        }),
        prisma.shareLink.count({
          where: {
            workspaceId,
            state: 'ACTIVE',
            content: { deletedAt: null, purgedAt: null },
            policy: {
              expiresAt: {
                gt: dashboardNow,
                lte: new Date(dashboardNow.getTime() + 86400000)
              }
            }
          }
        })
      ])
    : [0, 0, 0]
  const conditions: Prisma.Sql[] = []
  if (workspaceId) {
    conditions.push(Prisma.sql`sl."workspaceId" = ${workspaceId}`)
  } else {
    conditions.push(Prisma.sql`FALSE`)
  }
  if (kind) conditions.push(Prisma.sql`content."kind" = ${kind}::"ContentKind"`)
  if (search) {
    conditions.push(
      Prisma.sql`content."kind" = 'NOTE'::"ContentKind" AND content."deletedAt" IS NULL AND version."title" ILIKE ${`%${search}%`}`
    )
  }
  if (invalidDateFilter) conditions.push(Prisma.sql`FALSE`)
  if (createdFrom) {
    conditions.push(Prisma.sql`sl."createdAt" >= ${createdFrom}::date`)
  }
  if (createdThrough) {
    conditions.push(
      Prisma.sql`sl."createdAt" < (${createdThrough}::date + 1)::timestamp`
    )
  }

  const statusExpression = Prisma.sql`CASE
    WHEN content."deletedAt" IS NOT NULL AND content."purgedAt" IS NULL THEN 'DELETION_PENDING'
    WHEN content."purgedAt" IS NOT NULL THEN 'UNAVAILABLE'
    WHEN sl."state" = 'REVOKED' THEN 'REVOKED'
    WHEN sl."state" = 'DESTROYED' THEN 'UNAVAILABLE'
    WHEN policy."expiresAt" <= CURRENT_TIMESTAMP THEN 'EXPIRED'
    WHEN sl."viewsUsed" >= policy."maxViews" THEN 'EXHAUSTED'
    ELSE 'ACTIVE'
  END`
  if (status) conditions.push(Prisma.sql`${statusExpression} = ${status}`)
  const where = Prisma.join(conditions, ' AND ')
  const [{ total }] = await prisma.$queryRaw<
    Array<{ total: bigint }>
  >(Prisma.sql`
    SELECT COUNT(*)::bigint AS total
    FROM "ShareLink" AS sl
    JOIN "AccessPolicy" AS policy ON policy."id" = sl."policyId"
    JOIN "Content" AS content ON content."id" = sl."contentId"
    JOIN "ContentVersion" AS version ON version."id" = sl."contentVersionId"
    WHERE ${where}
  `)
  const totalCount = Number(total)
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize))
  const page = Math.min(requestedPageNumber, pageCount)
  const pageRows = await prisma.$queryRaw<
    Array<{ id: string; status: string }>
  >(
    Prisma.sql`
    SELECT sl."id", ${statusExpression} AS status
    FROM "ShareLink" AS sl
    JOIN "AccessPolicy" AS policy ON policy."id" = sl."policyId"
    JOIN "Content" AS content ON content."id" = sl."contentId"
    JOIN "ContentVersion" AS version ON version."id" = sl."contentVersionId"
    WHERE ${where}
    ORDER BY sl."createdAt" DESC, sl."id" DESC
    LIMIT ${pageSize}
    OFFSET ${(page - 1) * pageSize}
  `
  )
  const loadedShares = pageRows.length
    ? await prisma.shareLink.findMany({
        where: { workspaceId, id: { in: pageRows.map((row) => row.id) } },
        select: {
          id: true,
          state: true,
          viewsUsed: true,
          createdAt: true,
          policy: { select: { maxViews: true, expiresAt: true } },
          content: { select: { kind: true, deletedAt: true, purgedAt: true } },
          contentVersion: { select: { title: true } },
          events: {
            where: {
              type: { in: ['REVEAL_SUCCESS', 'REVOKED', 'DELETION_REQUESTED'] }
            },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: { id: true, type: true, createdAt: true }
          }
        }
      })
    : []
  const sharesById = new Map(loadedShares.map((share) => [share.id, share]))
  const shares = pageRows.flatMap((row) => {
    const share = sharesById.get(row.id)
    return share ? [{ ...share, status: row.status as DashboardStatus }] : []
  })

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <BrandLink />
        <div className="dashboard-account">
          <span>{user.name}</span>
          <ThemeControl />
          <Link className="text-link" href="/settings">
            Settings
          </Link>
          <SignOutButton />
        </div>
      </header>
      <section className="dashboard-content">
        {!user.emailVerifiedAt && <VerificationNotice />}
        <div className="dashboard-title">
          <h1>My shares</h1>
          <div className="dashboard-title-actions">
            {isAbuseOperator(user) && (
              <Link className="text-link" href="/admin/reports">
                Review abuse reports
              </Link>
            )}
            <Link className="button" href="/new">
              New share
            </Link>
          </div>
        </div>
        <section
          className="usage-summary access-summary"
          aria-labelledby="usage-title"
        >
          <p id="usage-title">
            <strong>Free plan usage</strong>
            <span>
              {monthlyUsage.shareCount} of {FREE_MONTHLY_SHARE_LIMIT} shares
              used this UTC month · {sharesRemaining} remaining
            </span>
          </p>
          <progress
            max={FREE_MONTHLY_SHARE_LIMIT}
            value={Math.min(monthlyUsage.shareCount, FREE_MONTHLY_SHARE_LIMIT)}
            aria-label={`${monthlyUsage.shareCount} of ${FREE_MONTHLY_SHARE_LIMIT} monthly shares used`}
          />
        </section>
        <section
          className="dashboard-metrics access-summary"
          aria-label="Share overview"
        >
          <article>
            <span>Active links</span>
            <strong>{activeShares}</strong>
          </article>
          <article>
            <span>Successful views</span>
            <strong>{successfulViews}</strong>
          </article>
          <article>
            <span>Expiring in 24 hours</span>
            <strong>{expiringShares}</strong>
          </article>
        </section>
        <ShareFilters
          activeCount={activeFilterCount}
          hasDateError={invalidDateFilter}
        >
          <div>
            <label className="field-label" htmlFor="share-search">
              Search Note titles
            </label>
            <input
              className="text-input"
              id="share-search"
              name="search"
              type="search"
              maxLength={100}
              defaultValue={search}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="share-type">
              Type
            </label>
            <select
              className="text-input"
              id="share-type"
              name="type"
              defaultValue={kind}
            >
              <option value="">All types</option>
              <option value="NOTE">Notes</option>
              <option value="SECRET">Secrets</option>
              {(kind === 'LINK' ||
                process.env.OTV_ENABLE_LINK_SHARING === 'true') && (
                <option value="LINK">Links</option>
              )}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="share-status">
              Status
            </label>
            <select
              className="text-input"
              id="share-status"
              name="status"
              defaultValue={status}
            >
              <option value="">All statuses</option>
              {statuses.map((value) => (
                <option value={value} key={value}>
                  {statusLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="created-from">
              Created from (UTC)
            </label>
            <input
              className="text-input"
              id="created-from"
              name="from"
              type="date"
              defaultValue={createdFrom ? requestedCreatedFrom : ''}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="created-through">
              Created through (UTC)
            </label>
            <input
              className="text-input"
              id="created-through"
              name="to"
              type="date"
              defaultValue={createdThrough ? requestedCreatedThrough : ''}
            />
          </div>
          {invalidDateFilter && (
            <p className="error-message date-filter-error" role="alert">
              Enter valid dates, with the start date on or before the end date.
            </p>
          )}
          <button className="button filter-button" type="submit">
            Apply filters
          </button>
          {activeFilterCount > 0 && (
            <Link className="text-link filter-clear" href="/dashboard">
              Clear filters
            </Link>
          )}
        </ShareFilters>

        {totalCount === 0 ? (
          <div className="empty-state">
            {activeFilterCount > 0 ? (
              <>
                <h2>No matching shares</h2>
                <p>Change the filters or clear them to see all shares.</p>
              </>
            ) : (
              <>
                <h2>No shares yet</h2>
                <p>Create a private link to see it here.</p>
                <Link className="text-link" href="/new">
                  Create your first link
                </Link>
              </>
            )}
          </div>
        ) : (
          <>
            <p className="share-count">
              {totalCount} {totalCount === 1 ? 'share' : 'shares'}
            </p>
            <div className="share-list">
              {shares.map((share) => (
                <article className="share-row" key={share.id}>
                  <div>
                    <strong>
                      <Link
                        href={`/dashboard/shares/${encodeURIComponent(share.id)}`}
                      >
                        {share.content.kind === 'SECRET'
                          ? 'Secret'
                          : share.content.kind === 'LINK'
                            ? share.contentVersion.title || 'Controlled link'
                            : share.content.deletedAt
                              ? 'Deleted Note'
                              : share.contentVersion.title || 'Private note'}
                      </Link>
                    </strong>
                    <p className="access-summary">
                      <span className="share-status" data-status={share.status}>
                        {statusLabels[share.status]}
                      </span>
                      {' · '}
                      {share.viewsUsed} of {share.policy.maxViews} views
                    </p>
                    <details className="share-events">
                      <summary>
                        Activity
                        {share.events.length === 20
                          ? ' (latest 20)'
                          : ` (${share.events.length})`}
                      </summary>
                      {share.events.length ? (
                        <ol>
                          {share.events.map((event) => (
                            <li key={event.id}>
                              <span>{describeEvent(event.type)}</span>
                              <time dateTime={event.createdAt.toISOString()}>
                                {formatDisplayDate(
                                  event.createdAt,
                                  user.timezone
                                )}
                              </time>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p>No activity recorded.</p>
                      )}
                    </details>
                  </div>
                  <time
                    className="access-summary"
                    dateTime={share.policy.expiresAt.toISOString()}
                  >
                    Expires{' '}
                    {formatDisplayDate(share.policy.expiresAt, user.timezone)}
                  </time>
                  <ShareActions
                    id={share.id}
                    status={share.status}
                    isNote={share.content.kind === 'NOTE'}
                  />
                </article>
              ))}
            </div>
            {pageCount > 1 && (
              <nav className="pagination" aria-label="Share pages">
                {page > 1 ? (
                  <Link
                    className="text-link"
                    href={buildPageHref(
                      page - 1,
                      search,
                      kind,
                      status,
                      requestedCreatedFrom,
                      requestedCreatedThrough
                    )}
                  >
                    Previous
                  </Link>
                ) : (
                  <span />
                )}
                <span aria-current="page">
                  Page {page} of {pageCount}
                </span>
                {page < pageCount ? (
                  <Link
                    className="text-link"
                    href={buildPageHref(
                      page + 1,
                      search,
                      kind,
                      status,
                      requestedCreatedFrom,
                      requestedCreatedThrough
                    )}
                  >
                    Next
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  )
}

function describeEvent(type: string) {
  if (type === 'REVEAL_SUCCESS') return 'A reveal session started'
  if (type === 'REVOKED') return 'Access was revoked'
  if (type === 'DELETION_REQUESTED') return 'Note deletion was requested'
  return 'Share activity'
}

function formatDisplayDate(date: Date, timezone: string | null) {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone ?? 'UTC'
  }).format(date)
}
