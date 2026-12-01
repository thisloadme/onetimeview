'use client'

import { useEffect, useState } from 'react'
import { BrandLink } from '@/app/components/BrandLink'

type ShareStatus = {
  status: string
  viewsUsed: number
  maxViews: number
  expiresAt: string
  kind: 'NOTE' | 'SECRET'
  canDelete: boolean
}

export function Manager({ token }: { token: string }) {
  const [share, setShare] = useState<ShareStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')

  async function loadStatus() {
    const response = await fetch(`/api/manage/${encodeURIComponent(token)}`, {
      cache: 'no-store'
    })
    const result = await response.json()
    if (!response.ok)
      throw new Error(result.message || 'This management link is unavailable.')
    setShare(result)
  }

  useEffect(() => {
    let active = true
    fetch(`/api/manage/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok)
          throw new Error(
            result.message || 'This management link is unavailable.'
          )
        if (active) setShare(result)
      })
      .catch((caught: unknown) => {
        if (active)
          setError(
            caught instanceof Error
              ? caught.message
              : 'Unable to load share status.'
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  async function revoke() {
    setSaving(true)
    setError('')
    try {
      const response = await fetch(`/api/manage/${encodeURIComponent(token)}`, {
        method: 'DELETE',
        cache: 'no-store'
      })
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.message || 'Unable to revoke this link.')
      }
      await loadStatus()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to revoke this link.'
      )
    } finally {
      setSaving(false)
    }
  }

  async function deleteNote() {
    setSaving(true)
    setError('')
    try {
      const response = await fetch(
        `/api/manage/${encodeURIComponent(token)}/delete`,
        { method: 'POST', cache: 'no-store' }
      )
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.message || 'Unable to delete this Note.')
      }
      setConfirmDelete(false)
      await loadStatus()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to delete this Note.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="viewer-page">
      <BrandLink />
      <section className="form-card viewer-card">
        <p className="eyebrow">Private management link</p>
        <h1>Manage access</h1>
        {loading ? (
          <p className="form-intro" role="status">
            Loading share status…
          </p>
        ) : error && !share ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : (
          share && (
            <>
              <dl className="status-list access-summary">
                <div>
                  <dt>Status</dt>
                  <dd>{share.status}</dd>
                </div>
                <div>
                  <dt>Views used</dt>
                  <dd>
                    {share.viewsUsed} of {share.maxViews}
                  </dd>
                </div>
                <div>
                  <dt>Expires</dt>
                  <dd>
                    <time dateTime={share.expiresAt}>
                      {new Date(share.expiresAt).toLocaleString()}
                    </time>
                  </dd>
                </div>
              </dl>
              {['Active', 'Exhausted', 'Expired'].includes(share.status) && (
                <button
                  className="button danger-button"
                  type="button"
                  onClick={revoke}
                  disabled={saving}
                >
                  {saving ? 'Revoking…' : 'Revoke access'}
                </button>
              )}
              {['Active', 'Exhausted'].includes(share.status) && (
                <p className="field-help">
                  Revoking access blocks future reveals and invalidates active
                  sessions.
                </p>
              )}
              {share.canDelete &&
                (confirmDelete ? (
                  <div
                    className="inline-confirm"
                    aria-label="Confirm Note deletion"
                  >
                    <p>
                      This blocks the Note now. Purge follows retention policy.
                    </p>
                    <button
                      className="button danger-button"
                      type="button"
                      onClick={deleteNote}
                      disabled={saving}
                    >
                      {saving ? 'Deleting…' : 'Confirm delete Note'}
                    </button>
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={saving}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    className="text-button danger-text-button"
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    disabled={saving}
                  >
                    Delete Note
                  </button>
                ))}
            </>
          )
        )}
        {error && share && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
      </section>
    </main>
  )
}
