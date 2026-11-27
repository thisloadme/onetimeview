'use client'

import { useState } from 'react'

export function VerificationNotice() {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function send() {
    setPending(true)
    setMessage('')
    setError('')
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'PUT',
        cache: 'no-store'
      })
      const result = await response.json()
      if (!response.ok)
        throw new Error(result.message || 'Unable to send verification email.')
      setMessage('Check your inbox for a verification link.')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to send verification email.'
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <aside className="verification-notice">
      <div>
        <strong>Verify your email</strong>
        <p>Verification is required before paid features become available.</p>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <button
        className="button"
        type="button"
        onClick={send}
        disabled={pending}
      >
        {pending ? 'Sending…' : 'Send verification email'}
      </button>
    </aside>
  )
}
