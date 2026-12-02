'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { MarkdownRenderer } from '@/app/components/MarkdownRenderer'
import { destinationMaxLength, parseDestination } from '@/lib/destination'
import { NoteEditor } from './NoteEditor'

type CreatedShare = {
  shareUrl: string
  managementUrl: string
  expiresAt: string
  maxViews: number
  passwordProtected: boolean
  kind: 'NOTE' | 'SECRET' | 'LINK'
}

type NoteLimits = {
  maxViews: number
  maxExpiryHours: number
  monthlySharesLimit: number | null
  monthlySharesUsed: number | null
}

type PendingPublishAttempt = {
  fingerprint: string
  idempotencyKey: string
  body: Record<string, unknown>
  decryptionKey: string
}

const secretPolicy = { maxViews: 1, expiresInHours: 1 }

function encodeBase64Url(bytes: Uint8Array) {
  let binary = ''
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)))
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

export function NoteForm({
  linkSharingEnabled
}: {
  linkSharingEnabled: boolean
}) {
  const [pending, setPending] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<CreatedShare | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const shareUrlRef = useRef<HTMLInputElement>(null)
  const publishAttemptRef = useRef<PendingPublishAttempt | null>(null)
  const [kind, setKind] = useState<CreatedShare['kind']>('NOTE')
  const [draftContent, setDraftContent] = useState('')
  const [destination, setDestination] = useState('')
  const [preview, setPreview] = useState(false)
  const [limits, setLimits] = useState<NoteLimits>({
    maxViews: 5,
    maxExpiryHours: 24,
    monthlySharesLimit: null,
    monthlySharesUsed: null
  })

  useEffect(() => {
    let active = true
    async function prepareSession() {
      try {
        const accountResponse = await fetch('/api/auth/me', {
          cache: 'no-store'
        })
        if (!accountResponse.ok)
          throw new Error('Unable to read account limits.')
        const account = await accountResponse.json()
        if (account.user) {
          if (active) {
            setLimits({
              maxViews: account.limits.noteMaxViews,
              maxExpiryHours: account.limits.noteMaxExpiryHours,
              monthlySharesLimit: account.limits.monthlySharesLimit,
              monthlySharesUsed: account.limits.monthlySharesUsed
            })
            setSessionReady(true)
          }
          return
        }

        const guestResponse = await fetch('/api/guest-session', {
          cache: 'no-store'
        })
        if (!guestResponse.ok)
          throw new Error('Unable to start a guest session.')
        if (active) setSessionReady(true)
      } catch (caught) {
        if (active)
          setError(
            caught instanceof Error
              ? caught.message
              : 'Unable to prepare a secure session. Reload this page to try again.'
          )
      }
    }
    void prepareSession()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if ((!draftContent && !destination) || created) return
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeave)
    return () => window.removeEventListener('beforeunload', warnBeforeLeave)
  }, [created, destination, draftContent])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setPending(true)
    setError('')

    const form = new FormData(formElement)
    try {
      const content = kind === 'LINK' ? destination : draftContent
      if (kind === 'LINK' && !parseDestination(content))
        throw new Error('Enter a valid HTTP or HTTPS destination.')
      if (content.length === 0 || (kind === 'NOTE' && content.trim() === '')) {
        throw new Error('Enter text before creating the link.')
      }
      const contentBytes = new TextEncoder().encode(content).byteLength
      if (contentBytes > 65_536) {
        throw new Error(
          `${kind === 'SECRET' ? 'Secret' : 'Note'} must be 64 KiB or less.`
        )
      }
      const title = String(form.get('title') ?? '')
      const maxViews = String(form.get('maxViews') ?? '')
      const expiresInHours = String(form.get('expiresInHours') ?? '')
      const password = String(form.get('password') ?? '')
      const fingerprint = JSON.stringify({
        kind,
        content,
        title,
        maxViews,
        expiresInHours,
        password
      })
      let attempt = publishAttemptRef.current
      if (!attempt || attempt.fingerprint !== fingerprint) {
        let body: Record<string, unknown>
        let decryptionKey = ''
        if (kind === 'SECRET') {
          const rawKey = crypto.getRandomValues(new Uint8Array(32))
          const nonce = crypto.getRandomValues(new Uint8Array(12))
          const key = await crypto.subtle.importKey(
            'raw',
            rawKey,
            'AES-GCM',
            false,
            ['encrypt']
          )
          const ciphertext = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: nonce },
            key,
            new TextEncoder().encode(content)
          )
          decryptionKey = encodeBase64Url(rawKey)
          body = {
            kind: 'SECRET',
            nonce: encodeBase64Url(nonce),
            ciphertext: encodeBase64Url(new Uint8Array(ciphertext)),
            ...secretPolicy
          }
        } else {
          body = {
            kind,
            title,
            content,
            maxViews,
            expiresInHours,
            password
          }
        }
        attempt = {
          fingerprint,
          idempotencyKey: encodeBase64Url(
            crypto.getRandomValues(new Uint8Array(32))
          ),
          body,
          decryptionKey
        }
        publishAttemptRef.current = attempt
      }
      const response = await fetch('/api/shares', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': attempt.idempotencyKey
        },
        cache: 'no-store',
        body: JSON.stringify(attempt.body)
      })
      const result = await response.json().catch(() => null)
      if (!response.ok)
        throw new Error(result?.message || 'Unable to create the link.')
      if (!result)
        throw new Error(
          'The result could not be read. Retry this submission to recover the same link.'
        )
      setCreated({
        ...result,
        kind,
        shareUrl: attempt.decryptionKey
          ? `${result.shareUrl}#key=${attempt.decryptionKey}`
          : result.shareUrl
      })
      publishAttemptRef.current = null
      setDraftContent('')
      setDestination('')
      formElement.reset()
    } catch (caught) {
      setError(
        caught instanceof TypeError
          ? 'The connection ended before the result arrived. Retry this submission to recover the same link.'
          : caught instanceof Error
            ? caught.message
            : 'Unable to create the link. Try again.'
      )
    } finally {
      setPending(false)
    }
  }

  async function copyLink() {
    if (!created) return
    setCopyFailed(false)
    try {
      await navigator.clipboard.writeText(created.shareUrl)
      setCopied(true)
    } catch {
      setCopied(false)
      setCopyFailed(true)
      shareUrlRef.current?.focus()
      shareUrlRef.current?.select()
    }
  }

  if (created) {
    return (
      <section
        className="form-card create-result"
        aria-labelledby="ready-title"
      >
        <h1 id="ready-title">Your private link is ready.</h1>
        <p className="form-intro">
          {created.kind === 'SECRET'
            ? 'This link contains the decryption key. Keep it private. The key cannot be recovered.'
            : 'Keep the management link private. It cannot be recovered.'}
        </p>
        <label className="field-label" htmlFor="share-url">
          Share link
        </label>
        <div className="copy-link-row">
          <input
            ref={shareUrlRef}
            id="share-url"
            className="text-input"
            readOnly
            value={created.shareUrl}
            onFocus={(event) => event.currentTarget.select()}
            aria-describedby={copyFailed ? 'share-copy-help' : undefined}
          />
          <button className="button" type="button" onClick={copyLink}>
            {copied ? 'Copied' : 'Copy share link'}
          </button>
        </div>
        {(copied || copyFailed) && (
          <p
            id={copyFailed ? 'share-copy-help' : undefined}
            className="field-help"
            role="status"
          >
            {copyFailed
              ? 'Copy is unavailable. The full link is selected; copy it manually.'
              : 'Share link copied.'}
          </p>
        )}
        <p className="policy-note access-summary created-policy">
          Up to {created.maxViews} {created.maxViews === 1 ? 'view' : 'views'} ·
          Expires{' '}
          <time dateTime={created.expiresAt}>
            {new Date(created.expiresAt).toLocaleString()}
          </time>
        </p>
        <div className="management-warning">
          <strong>Management link</strong>
          <p>
            Use this private link to manage access. Anyone who has it can
            control this share.
          </p>
          <input
            aria-label="Management link"
            className="text-input"
            readOnly
            value={created.managementUrl}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
        {created.passwordProtected && (
          <p className="policy-note">
            Send the password to the recipient separately.
          </p>
        )}
        <p>
          <a className="text-link" href="/new">
            Create another link
          </a>
        </p>
      </section>
    )
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h1>Create a private link</h1>
      <p className="form-intro">
        Choose how many views are available and when access expires.
      </p>
      <div className="create-editor-pane">
        <label className="field-label" htmlFor="kind">
          Content type
        </label>
        <select
          className="text-input"
          id="kind"
          name="kind"
          value={kind}
          onChange={(event) =>
            setKind(event.target.value as CreatedShare['kind'])
          }
        >
          <option value="NOTE">Note</option>
          <option value="SECRET">Secret</option>
          {linkSharingEnabled && <option value="LINK">Link</option>}
        </select>
        {kind !== 'SECRET' && (
          <>
            <label className="field-label" htmlFor="title">
              Title <span className="optional">Optional</span>
            </label>
            <input
              className="text-input"
              id="title"
              name="title"
              maxLength={200}
            />
          </>
        )}
        <label className="field-label" htmlFor="content">
          {
            { NOTE: 'Note', SECRET: 'Secret text', LINK: 'Destination URL' }[
              kind
            ]
          }
        </label>
        {kind === 'NOTE' && (
          <div
            className="editor-toggle"
            role="group"
            aria-label="Note editor view"
          >
            <button
              className="editor-toggle-button"
              type="button"
              aria-pressed={!preview}
              onClick={() => setPreview(false)}
            >
              Write
            </button>
            <button
              className="editor-toggle-button"
              type="button"
              aria-pressed={preview}
              onClick={() => setPreview(true)}
            >
              Preview
            </button>
          </div>
        )}
        {kind === 'NOTE' && preview ? (
          <div className="note-preview" aria-label="Markdown preview">
            {draftContent ? (
              <MarkdownRenderer source={draftContent} />
            ) : (
              <span className="field-help">Nothing to preview yet.</span>
            )}
          </div>
        ) : kind === 'NOTE' ? (
          <NoteEditor
            value={draftContent}
            onChange={setDraftContent}
            disabled={pending}
          />
        ) : kind === 'LINK' ? (
          <input
            className="text-input"
            id="content"
            type="url"
            required
            maxLength={destinationMaxLength}
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            aria-describedby="content-help"
          />
        ) : (
          <textarea
            className="text-input note-input"
            id="content"
            required
            maxLength={65536}
            value={draftContent}
            onChange={(event) => setDraftContent(event.target.value)}
            aria-describedby="content-help"
          />
        )}
        <p className="field-help" id="content-help">
          {
            {
              SECRET:
                'Up to 64 KiB. Your browser encrypts this text before it is sent.',
              NOTE: 'Up to 64 KiB. Rich text converts to Markdown. Use Markdown source to preserve syntax outside the visual editor.',
              LINK: 'Recipients see the destination host before they continue. They can copy the destination and visit it directly.'
            }[kind]
          }
        </p>
      </div>
      <section className="create-policy-pane" aria-labelledby="access-settings">
        <h2 id="access-settings">Access settings</h2>
        {kind === 'SECRET' && (
          <p className="policy-note access-summary">
            {secretPolicy.maxViews} view · Expires in{' '}
            {secretPolicy.expiresInHours} hour
          </p>
        )}
        {kind !== 'SECRET' && (
          <div className="settings-row">
            <div>
              <label className="field-label" htmlFor="maxViews">
                {kind === 'LINK' ? 'Redirect session limit' : 'View limit'}
              </label>
              <select
                className="text-input"
                id="maxViews"
                name="maxViews"
                defaultValue="3"
              >
                {[1, 3, 5, 10]
                  .filter((views) => views <= limits.maxViews)
                  .map((views) => (
                    <option key={views} value={views}>
                      {views} {views === 1 ? 'view' : 'views'}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="expiresInHours">
                Expiration
              </label>
              <select
                className="text-input"
                id="expiresInHours"
                name="expiresInHours"
                defaultValue="24"
              >
                {(
                  [
                    [1, '1 hour'],
                    [24, '24 hours'],
                    [48, '2 days'],
                    [72, '3 days'],
                    [168, '7 days']
                  ] as const
                )
                  .filter(([hours]) => hours <= limits.maxExpiryHours)
                  .map(([hours, label]) => (
                    <option key={hours} value={hours}>
                      {label}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}
        {kind !== 'SECRET' && limits.monthlySharesLimit !== null && (
          <p className="field-help" role="status">
            {Math.max(
              0,
              limits.monthlySharesLimit - (limits.monthlySharesUsed ?? 0)
            )}{' '}
            of {limits.monthlySharesLimit} shares left this month.
          </p>
        )}
        {kind !== 'SECRET' && (
          <>
            <label className="field-label" htmlFor="password">
              Password{' '}
              <span className="optional">Optional, send separately</span>
            </label>
            <input
              className="text-input"
              id="password"
              name="password"
              type="password"
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
            />
          </>
        )}
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <button
          className="button submit-button"
          type="submit"
          disabled={pending || !sessionReady}
        >
          {pending
            ? 'Creating link…'
            : sessionReady
              ? 'Create link'
              : 'Preparing secure session…'}
        </button>
      </section>
    </form>
  )
}
