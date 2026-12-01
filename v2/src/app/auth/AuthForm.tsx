'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { BrandLink } from '@/app/components/BrandLink'

export function AuthForm({ mode }: { mode: 'register' | 'login' }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          name: form.get('name'),
          email: form.get('email'),
          password: form.get('password')
        })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'Unable to sign in.')
      window.location.replace('/dashboard')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to sign in. Try again.'
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="create-page account-page">
      <BrandLink />
      <form className="form-card" onSubmit={submit}>
        <h1>{mode === 'register' ? 'Create an account' : 'Sign in'}</h1>
        <p className="form-intro">
          Your account keeps your shares organized in one private workspace.
        </p>
        {mode === 'register' && (
          <>
            <label className="field-label" htmlFor="name">
              Name
            </label>
            <input
              className="text-input"
              id="name"
              name="name"
              autoComplete="name"
              required
              maxLength={100}
            />
          </>
        )}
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
        <label className="field-label" htmlFor="password">
          Password
        </label>
        <input
          className="text-input"
          id="password"
          name="password"
          type="password"
          autoComplete={
            mode === 'register' ? 'new-password' : 'current-password'
          }
          required
          minLength={mode === 'register' ? 12 : 1}
          maxLength={128}
        />
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <button
          className="button submit-button"
          type="submit"
          disabled={pending}
        >
          {pending
            ? 'Please wait…'
            : mode === 'register'
              ? 'Create account'
              : 'Sign in'}
        </button>
        <div className="account-links">
          {mode === 'register' ? (
            <div>
              Already have an account? <Link href="/login">Sign in</Link>
            </div>
          ) : (
            <>
              <div>
                <Link href="/forgot-password">Forgot password?</Link>
              </div>
              <div>
                New to OneTimeView?{' '}
                <Link href="/register">Create an account</Link>
              </div>
            </>
          )}
        </div>
      </form>
    </main>
  )
}
