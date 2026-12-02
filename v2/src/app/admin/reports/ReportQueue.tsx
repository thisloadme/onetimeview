'use client'

import { useCallback, useEffect, useState } from 'react'
import { reportCategories } from '@/app/components/report-categories'

type Report = {
  id: string
  category: (typeof reportCategories)[number][0]
  createdAt: string
  share: {
    state: 'ACTIVE' | 'REVOKED' | 'DESTROYED'
    kind: 'NOTE' | 'SECRET' | 'LINK'
    viewsUsed: number
    maxViews: number
    expiresAt: string
  }
}

type ReviewAction = 'DISABLE_SHARE' | 'DISMISS_REPORT'

const shareStateLabels: Record<Report['share']['state'], string> = {
  ACTIVE: 'Active',
  REVOKED: 'Revoked',
  DESTROYED: 'Destroyed'
}

export function ReportQueue() {
  const [reports, setReports] = useState<Report[]>([])
  const [loading, setLoading] = useState(true)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadReports = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/reports', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error('Unable to load abuse reports.')
      setReports(result.reports)
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to load abuse reports.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/admin/reports', {
      cache: 'no-store',
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load abuse reports.')
        return response.json()
      })
      .then((result) => setReports(result.reports))
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'Unable to load abuse reports.'
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [])

  async function review(reportId: string, action: ReviewAction) {
    setPendingId(reportId)
    setError('')
    setNotice('')
    try {
      const response = await fetch(
        `/api/admin/reports/${encodeURIComponent(reportId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
          cache: 'no-store'
        }
      )
      if (!response.ok) throw new Error('Unable to save the report review.')
      setReports((current) =>
        current.filter((report) => report.id !== reportId)
      )
      setConfirmId(null)
      setNotice(
        action === 'DISABLE_SHARE'
          ? 'Share disabled and report review recorded.'
          : 'Report dismissed and review recorded.'
      )
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to save the report review.'
      )
    } finally {
      setPendingId(null)
    }
  }

  return (
    <main className="dashboard-page report-queue-page">
      <header className="dashboard-heading">
        <p className="eyebrow">Restricted operations</p>
        <h1>Abuse reports</h1>
        <p className="form-intro">
          Review the reason for each report and the current link status.
        </p>
      </header>

      {error && (
        <div className="error-message" role="alert">
          <p>{error}</p>
          {!loading && (
            <button className="text-button" type="button" onClick={loadReports}>
              Retry
            </button>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {loading ? (
        <p role="status">Loading reports…</p>
      ) : reports.length === 0 ? (
        <section className="form-card" aria-live="polite">
          <h2>No reports waiting for review</h2>
          <p>New reports will appear here.</p>
        </section>
      ) : (
        <div className="report-list">
          {reports.map((report) => (
            <article className="form-card report-card" key={report.id}>
              <div className="report-heading">
                <div>
                  <p className="eyebrow">
                    {
                      reportCategories.find(
                        ([value]) => value === report.category
                      )?.[1]
                    }
                  </p>
                  <h2>
                    {
                      { NOTE: 'Note', SECRET: 'Secret', LINK: 'Link' }[
                        report.share.kind
                      ]
                    }{' '}
                    share
                  </h2>
                </div>
                <span className="status-pill">
                  {shareStateLabels[report.share.state]}
                </span>
              </div>
              <dl className="status-list access-summary">
                <div>
                  <dt>Reported</dt>
                  <dd>
                    <time dateTime={report.createdAt}>
                      {new Date(report.createdAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt>Views</dt>
                  <dd>
                    {report.share.viewsUsed} of {report.share.maxViews}
                  </dd>
                </div>
                <div>
                  <dt>Expires</dt>
                  <dd>
                    <time dateTime={report.share.expiresAt}>
                      {new Date(report.share.expiresAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
              </dl>

              {confirmId === report.id ? (
                <div className="inline-confirm">
                  <p>
                    This blocks future reveals and invalidates active sessions.
                    The report and operator action will remain in the review log
                    for 90 days.
                  </p>
                  <button
                    className="button danger-button"
                    type="button"
                    disabled={pendingId === report.id}
                    onClick={() => void review(report.id, 'DISABLE_SHARE')}
                  >
                    {pendingId === report.id ? 'Disabling…' : 'Confirm disable'}
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    disabled={pendingId === report.id}
                    onClick={() => setConfirmId(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="report-actions">
                  {report.share.state === 'ACTIVE' ? (
                    <button
                      className="button danger-button"
                      type="button"
                      disabled={pendingId === report.id}
                      onClick={() => setConfirmId(report.id)}
                    >
                      Disable share
                    </button>
                  ) : (
                    <p className="field-help">
                      This share is already unavailable.
                    </p>
                  )}
                  <button
                    className="text-button"
                    type="button"
                    disabled={pendingId === report.id}
                    onClick={() => void review(report.id, 'DISMISS_REPORT')}
                  >
                    Dismiss report
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  )
}
