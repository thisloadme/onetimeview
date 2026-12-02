import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSignedInUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const metadata = { title: 'Share details — OneTimeView' }

export default async function ShareDetailPage({
  params
}: {
  params: Promise<{ id: string }>
}) {
  const user = await getSignedInUser()
  if (!user) redirect('/login')
  const { id } = await params
  const workspaceIds = user.memberships.map(
    (membership) => membership.workspaceId
  )
  const share = await prisma.shareLink.findFirst({
    where: { id, workspaceId: { in: workspaceIds } },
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
        take: 100,
        select: { id: true, type: true, createdAt: true }
      }
    }
  })
  if (!share) notFound()

  const status = share.content.purgedAt
    ? 'Unavailable'
    : share.content.deletedAt
      ? 'Deletion pending'
      : share.state === 'REVOKED'
        ? 'Revoked'
        : share.state === 'DESTROYED'
          ? 'Unavailable'
          : share.policy.expiresAt <= new Date()
            ? 'Expired'
            : share.viewsUsed >= share.policy.maxViews
              ? 'Exhausted'
              : 'Active'

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="text-link" href="/dashboard">
          Back to shares
        </Link>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">Share details</p>
        <h1>
          {share.content.kind === 'SECRET'
            ? 'Secret'
            : share.content.kind === 'LINK'
              ? share.contentVersion.title || 'Controlled link'
              : share.content.deletedAt
                ? 'Deleted Note'
                : share.contentVersion.title || 'Private note'}
        </h1>
        <dl className="share-detail-list access-summary">
          <div>
            <dt>Status</dt>
            <dd>{status}</dd>
          </div>
          <div>
            <dt>Views</dt>
            <dd>
              {share.viewsUsed} of {share.policy.maxViews}
            </dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>
              <time dateTime={share.createdAt.toISOString()}>
                {formatDate(share.createdAt, user.timezone)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>
              <time dateTime={share.policy.expiresAt.toISOString()}>
                {formatDate(share.policy.expiresAt, user.timezone)}
              </time>
            </dd>
          </div>
        </dl>
        <h2>Recent activity</h2>
        {share.events.length ? (
          <ol className="share-detail-events">
            {share.events.map((event) => (
              <li key={event.id}>
                <span>{event.type.replaceAll('_', ' ').toLowerCase()}</span>
                <time dateTime={event.createdAt.toISOString()}>
                  {formatDate(event.createdAt, user.timezone)}
                </time>
              </li>
            ))}
          </ol>
        ) : (
          <p>No activity recorded.</p>
        )}
      </section>
    </main>
  )
}

function formatDate(date: Date, timezone: string | null) {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone ?? 'UTC'
  }).format(date)
}
