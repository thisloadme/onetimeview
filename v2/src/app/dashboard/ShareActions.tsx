'use client'

import { useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

function ShareActionButton({
  label,
  children,
  disabled,
  expanded,
  danger = false,
  onClick
}: {
  label: string
  children: ReactNode
  disabled: boolean
  expanded?: boolean
  danger?: boolean
  onClick: () => void
}) {
  const [tooltipDismissed, setTooltipDismissed] = useState(false)

  return (
    <span
      className="share-action"
      onMouseEnter={() => setTooltipDismissed(false)}
    >
      <button
        aria-expanded={expanded}
        aria-label={label}
        className={
          danger ? 'share-action-button is-danger' : 'share-action-button'
        }
        type="button"
        onClick={onClick}
        onFocus={() => setTooltipDismissed(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setTooltipDismissed(true)
        }}
        disabled={disabled}
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {children}
        </svg>
      </button>
      <span
        aria-hidden="true"
        className="share-action-tooltip"
        hidden={tooltipDismissed}
      >
        {label}
      </span>
    </span>
  )
}

export function ShareActions({
  id,
  status,
  isNote
}: {
  id: string
  status: string
  isNote: boolean
}) {
  const [pending, setPending] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmReplacement, setConfirmReplacement] = useState(false)
  const [replacementUrl, setReplacementUrl] = useState('')
  const [replacementCopied, setReplacementCopied] = useState(false)
  const [replacementOutcomeUnknown, setReplacementOutcomeUnknown] =
    useState(false)
  const [error, setError] = useState('')
  const replacementInput = useRef<HTMLInputElement>(null)
  const router = useRouter()

  async function revoke() {
    setPending(true)
    setError('')
    try {
      const response = await fetch(`/api/shares/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        cache: 'no-store'
      })
      if (!response.ok) throw new Error('Unable to revoke access. Try again.')
      router.refresh()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to revoke access.'
      )
    } finally {
      setPending(false)
    }
  }

  async function deleteNote() {
    setPending(true)
    setError('')
    try {
      const response = await fetch(
        `/api/shares/${encodeURIComponent(id)}/delete`,
        { method: 'POST', cache: 'no-store' }
      )
      if (!response.ok)
        throw new Error('Unable to delete this Note. Try again.')
      setConfirmDelete(false)
      router.refresh()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to delete this Note.'
      )
    } finally {
      setPending(false)
    }
  }

  async function replaceLink() {
    setPending(true)
    setError('')
    setReplacementOutcomeUnknown(false)
    try {
      const response = await fetch(
        `/api/shares/${encodeURIComponent(id)}/replacement`,
        { method: 'POST', cache: 'no-store' }
      )
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(
          body?.message || 'Unable to create a replacement link. Try again.'
        )
      }
      setReplacementUrl(body.shareUrl)
      setReplacementCopied(false)
      setConfirmReplacement(false)
    } catch (caught) {
      setReplacementOutcomeUnknown(caught instanceof TypeError)
      setError(
        caught instanceof TypeError
          ? 'The connection ended before the result arrived. Refresh the dashboard. If a new active Note appears, replace it again to receive another URL; each replacement uses one monthly share.'
          : caught instanceof Error
            ? caught.message
            : 'Unable to create a replacement link.'
      )
    } finally {
      setPending(false)
    }
  }

  async function copyReplacementUrl() {
    try {
      await navigator.clipboard.writeText(replacementUrl)
      setReplacementCopied(true)
      setError('')
    } catch {
      replacementInput.current?.focus()
      replacementInput.current?.select()
      setError('Copy is unavailable. Select the link and copy it manually.')
    }
  }

  return (
    <div className="share-actions">
      <div className="share-action-buttons">
        {isNote && status === 'ACTIVE' && !replacementUrl && (
          <ShareActionButton
            label="Replace link"
            onClick={() => {
              setError('')
              setConfirmReplacement(!confirmReplacement)
            }}
            expanded={confirmReplacement}
            disabled={pending}
          >
            <path d="M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5m-4 4a8 8 0 0 0 14 5l3-3m-5 0h5v5" />
          </ShareActionButton>
        )}
        {['ACTIVE', 'EXHAUSTED', 'EXPIRED'].includes(status) && (
          <ShareActionButton
            label="Revoke access"
            onClick={revoke}
            disabled={pending}
          >
            <circle cx="12" cy="12" r="8.5" />
            <path d="m6 6 12 12" />
          </ShareActionButton>
        )}
        {isNote && !['DELETION_PENDING', 'UNAVAILABLE'].includes(status) && (
          <ShareActionButton
            label="Delete Note"
            onClick={() => setConfirmDelete(!confirmDelete)}
            expanded={confirmDelete}
            disabled={pending}
            danger
          >
            <path d="M4 7h16m-10 4v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </ShareActionButton>
        )}
      </div>
      {isNote &&
        status === 'ACTIVE' &&
        !replacementUrl &&
        confirmReplacement && (
          <div className="inline-confirm" aria-label="Confirm link replacement">
            <span>
              This creates a link with the same expiry, password and remaining
              views. It uses one monthly share. The current link and its
              sessions will stop working.
            </span>
            <button type="button" onClick={replaceLink} disabled={pending}>
              {pending ? 'Replacing…' : 'Confirm replacement'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmReplacement(false)}
              disabled={pending}
            >
              Cancel
            </button>
          </div>
        )}
      {replacementUrl && (
        <div className="replacement-link" aria-label="Replacement link">
          <label className="field-label" htmlFor={`replacement-${id}`}>
            New link. The previous link is revoked.
          </label>
          <input
            ref={replacementInput}
            className="text-input"
            id={`replacement-${id}`}
            type="url"
            readOnly
            value={replacementUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            className="text-button"
            type="button"
            onClick={copyReplacementUrl}
          >
            {replacementCopied ? 'Copied' : 'Copy link'}
          </button>
          {replacementCopied && (
            <span className="success-message" role="status">
              Link copied.
            </span>
          )}
          <button
            className="text-button"
            type="button"
            onClick={() => router.refresh()}
          >
            Refresh dashboard
          </button>
        </div>
      )}
      {isNote &&
        !['DELETION_PENDING', 'UNAVAILABLE'].includes(status) &&
        confirmDelete && (
          <div className="inline-confirm" aria-label="Confirm Note deletion">
            <span>
              This blocks the Note now. Purge follows retention policy.
            </span>
            <button type="button" onClick={deleteNote} disabled={pending}>
              {pending ? 'Deleting…' : 'Confirm delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={pending}
            >
              Cancel
            </button>
          </div>
        )}
      {error && (
        <span role="alert">
          {error}
          {replacementOutcomeUnknown && (
            <button
              className="text-button"
              type="button"
              onClick={() => router.refresh()}
            >
              Refresh dashboard
            </button>
          )}
        </span>
      )}
    </div>
  )
}
