'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { BrandLink } from '@/app/components/BrandLink'
import { MarkdownRenderer } from '@/app/components/MarkdownRenderer'
import { parseDestination } from '@/lib/destination'
import { ReportLinkForm } from './ReportLinkForm'

type RevealedNote = {
  kind: 'NOTE' | 'SECRET'
  title: string
  body: string
  expiresAt: string
}

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function hasExpired(expiresAt: string) {
  const deadline = Date.parse(expiresAt)
  return !Number.isFinite(deadline) || deadline <= Date.now()
}

export function Viewer({ token }: { token: string }) {
  const [loading, setLoading] = useState(true)
  const [revealing, setRevealing] = useState(false)
  const [requiresPassword, setRequiresPassword] = useState(false)
  const [kind, setKind] = useState<'NOTE' | 'SECRET' | 'LINK'>('NOTE')
  const [destinationHost, setDestinationHost] = useState('')
  const [missingKey, setMissingKey] = useState(false)
  const [accessEnded, setAccessEnded] = useState(false)
  const [bootstrapFailed, setBootstrapFailed] = useState(false)
  const [password, setPassword] = useState('')
  const [note, setNote] = useState<RevealedNote | null>(null)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  async function receiveContent(result: {
    kind: 'NOTE' | 'SECRET'
    title: string
    body: string
    nonce: string | null
    ciphertext: string | null
    expiresAt: string
  }) {
    if (hasExpired(result.expiresAt)) {
      setNote(null)
      setAccessEnded(true)
      return
    }
    if (result.kind === 'NOTE') {
      setNote(result)
      return
    }

    const keyText = window.location.hash.slice('#key='.length)
    if (!keyText || !result.nonce || !result.ciphertext) {
      setMissingKey(true)
      return
    }
    try {
      const key = await crypto.subtle.importKey(
        'raw',
        decodeBase64Url(keyText),
        'AES-GCM',
        false,
        ['decrypt']
      )
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decodeBase64Url(result.nonce) },
        key,
        decodeBase64Url(result.ciphertext)
      )
      if (hasExpired(result.expiresAt)) {
        setNote(null)
        setAccessEnded(true)
        return
      }
      setNote({
        kind: 'SECRET',
        title: 'Secret',
        body: new TextDecoder().decode(plaintext),
        expiresAt: result.expiresAt
      })
    } catch {
      setError(
        'This secret could not be decrypted. The view may have been used. If you have the original link, open it in this browser to retry the same view.'
      )
    }
  }

  useEffect(() => {
    let active = true
    const storageKey = `onetimeview-reveal:${token}`
    let idempotencyKey = sessionStorage.getItem(storageKey)
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID()
      sessionStorage.setItem(storageKey, idempotencyKey)
    }
    fetch(`/api/view/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      headers: { 'x-reveal-key': idempotencyKey }
    })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok)
          throw new Error(result.message || 'This link is no longer available.')
        if (!active) return
        setRequiresPassword(result.requiresPassword && !result.resumeSession)
        setKind(result.kind)
        if (result.kind === 'LINK') {
          setDestinationHost(result.destinationHost)
          return
        }
        if (
          result.kind === 'SECRET' &&
          !window.location.hash.startsWith('#key=')
        ) {
          setMissingKey(true)
          return
        }
        if (result.resumeSession) {
          const resumed = await fetch(
            `/api/view/${encodeURIComponent(token)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              cache: 'no-store',
              body: JSON.stringify({ idempotencyKey, password: '' })
            }
          )
          const noteResult = await resumed.json()
          if (!resumed.ok)
            throw new Error(
              noteResult.message || 'This link is no longer available.'
            )
          if (active) await receiveContent(noteResult)
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setBootstrapFailed(true)
          setError(
            caught instanceof Error
              ? caught.message
              : 'This link is no longer available.'
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    if (!note) return
    heading.current?.focus()
    const deadline = Date.parse(note.expiresAt)
    const expire = () => {
      if (Date.now() < deadline) return
      setNote(null)
      setAccessEnded(true)
    }
    const checkWhenVisible = () => {
      if (document.visibilityState === 'visible') expire()
    }
    const timeout = window.setTimeout(
      expire,
      Math.max(0, deadline - Date.now())
    )
    document.addEventListener('visibilitychange', checkWhenVisible)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', checkWhenVisible)
    }
  }, [note])

  useEffect(() => {
    if (accessEnded) heading.current?.focus()
  }, [accessEnded])

  async function reveal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRevealing(true)
    setError('')
    try {
      const storageKey = `onetimeview-reveal:${token}`
      let idempotencyKey = sessionStorage.getItem(storageKey)
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID()
        sessionStorage.setItem(storageKey, idempotencyKey)
      }
      const response = await fetch(`/api/view/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ idempotencyKey, password })
      })
      const result = await response.json()
      if (kind === 'LINK' && response.status === 401) setRequiresPassword(true)
      if (!response.ok)
        throw new Error(result.message || 'This link is no longer available.')
      if (kind === 'LINK') {
        const destination = parseDestination(result.body)
        if (
          result.kind !== 'LINK' ||
          !destination ||
          destination.host !== destinationHost ||
          hasExpired(result.expiresAt)
        )
          throw new Error('This link is no longer available.')
        window.location.assign(destination.href)
        return
      }
      await receiveContent(result)
      setPassword('')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to reveal this note. Try again.'
      )
    } finally {
      setRevealing(false)
    }
  }

  return (
    <main className="viewer-page">
      <BrandLink />
      <section className="form-card viewer-card" aria-live="polite">
        {loading ? (
          <p className="viewer-loading" role="status">
            Checking link…
          </p>
        ) : note ? (
          <article>
            <h1 ref={heading} tabIndex={-1}>
              {note.title || 'Shared note'}
            </h1>
            {note.kind === 'SECRET' ? (
              <pre className="revealed-note">{note.body}</pre>
            ) : (
              <MarkdownRenderer source={note.body} />
            )}
            <p className="field-help access-summary viewer-expiry">
              Access ends{' '}
              <time dateTime={note.expiresAt}>
                {new Date(note.expiresAt).toLocaleString()}
              </time>
            </p>
            <p className="field-help">
              Copies already made may remain after access ends.
            </p>
          </article>
        ) : accessEnded ? (
          <>
            <h1 ref={heading} tabIndex={-1}>
              Access ended
            </h1>
            <p className="form-intro" role="status">
              This content has been removed from this page. Ask the sender for a
              new link if you need access again.
            </p>
          </>
        ) : missingKey ? (
          <>
            <h1>Secret key missing</h1>
            <p className="form-intro">
              Open the complete link from the sender. The decryption key is part
              of the link and is never sent to the server.
            </p>
          </>
        ) : bootstrapFailed ? (
          <>
            <h1>
              {error.includes('decrypt')
                ? 'Unable to decrypt'
                : 'Link unavailable'}
            </h1>
            <p className="form-intro">{error}</p>
            <p>
              <a className="text-link" href="/new">
                Create a private link
              </a>
            </p>
          </>
        ) : (
          <>
            <h1>
              {kind === 'LINK'
                ? 'Continue to an external site?'
                : 'A private item has been shared with you.'}
            </h1>
            {kind === 'LINK' && (
              <p className="access-summary destination-host">
                Destination <strong>{destinationHost}</strong>
              </p>
            )}
            <p className="form-intro">
              {
                {
                  LINK: 'Continue only if you trust this destination. The first authorized redirect uses one view.',
                  SECRET:
                    'Revealing the secret uses one view. Refreshing this page in the same browser reuses that view.',
                  NOTE: 'Revealing the note uses one view. Refreshing this page in the same browser reuses that view.'
                }[kind]
              }
            </p>
            <form onSubmit={reveal}>
              {requiresPassword && (
                <>
                  <label className="field-label" htmlFor="password">
                    Password
                  </label>
                  <input
                    className="text-input"
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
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
                disabled={revealing}
              >
                {kind === 'LINK'
                  ? revealing
                    ? 'Checking access…'
                    : 'Continue to site'
                  : revealing
                    ? 'Revealing…'
                    : kind === 'SECRET'
                      ? 'Reveal secret'
                      : 'Reveal note'}
              </button>
            </form>
          </>
        )}
        {!loading && <ReportLinkForm token={token} />}
      </section>
    </main>
  )
}
