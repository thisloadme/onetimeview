'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { BrandLink } from '@/app/components/BrandLink'

type Mode = 'forgot' | 'reset' | 'verify'

const copy: Record<Mode, { title: string; description: string }> = {
  forgot: {
    title: 'Reset your password',
    description:
      'We will send a reset link if an account matches that email address.'
  },
  reset: {
    title: 'Choose a new password',
    description: 'Use at least 12 characters. This link expires after one hour.'
  },
  verify: {
    title: 'Verify your email',
    description:
      'Confirm this email address to prepare your account for paid features.'
  }
}

export function AccountActionForm({ mode }: { mode: Mode }) {
  const [token, setToken] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fragmentHandled = useRef(false)

  useEffect(() => {
    if (mode === 'forgot' || fragmentHandled.current) return
    fragmentHandled.current = true
    const params = new URLSearchParams(window.location.hash.slice(1))
    const tokenFromFragment = params.get('token') || ''
    setToken(tokenFromFragment)
    window.history.replaceState(null, '', window.location.pathname)
  }, [mode])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    setMessage('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch(
        mode === 'forgot'
          ? '/api/auth/forgot-password'
          : mode === 'reset'
            ? '/api/auth/reset-password'
            : '/api/auth/verify-email',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(
            mode === 'forgot'
              ? { email: form.get('email') }
              : mode === 'reset'
                ? { token, password: form.get('password') }
                : { token }
          )
        }
      )
      const result = await response.json()
      if (!response.ok)
        throw new Error(result.message || 'Unable to complete this request.')
      setMessage(
        mode === 'forgot'
          ? result.message
          : mode === 'reset'
            ? 'Password changed. Sign in with your new password.'
            : 'Email verified. Thank you.'
      )
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to complete this request. Try again.'
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="create-page">
      <BrandLink />
      <form className="form-card" onSubmit={submit}>
        <p className="eyebrow">Account</p>
        <h1>{copy[mode].title}</h1>
        <p className="form-intro">{copy[mode].description}</p>
        {mode === 'forgot' && (
          <>
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input
              className="text-input"
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
            />
          </>
        )}
        {mode === 'reset' && (
          <>
            <label className="field-label" htmlFor="password">
              New password
            </label>
            <input
              className="text-input"
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={!token}
            />
          </>
        )}
        {mode === 'verify' && !token && (
          <p className="error-message" role="alert">
            This verification link is missing or invalid.
          </p>
        )}
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="success-message" role="status">
            {message}
          </p>
        )}
        {!message && (
          <button
            className="button submit-button"
            type="submit"
            disabled={
              pending || ((mode === 'reset' || mode === 'verify') && !token)
            }
          >
            {pending
              ? 'Please wait…'
              : mode === 'forgot'
                ? 'Send reset link'
                : mode === 'reset'
                  ? 'Update password'
                  : 'Verify email'}
          </button>
        )}
        <p className="field-help">
          <Link href="/login">Return to sign in</Link>
        </p>
      </form>
    </main>
  )
}
