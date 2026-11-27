'use client'

import { useState } from 'react'

export function SignOutButton() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function signOut() {
    setPending(true)
    setError('')
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        cache: 'no-store'
      })
      if (!response.ok) throw new Error('Sign out failed.')
      window.location.replace('/')
    } catch {
      setError('Unable to sign out. Try again.')
      setPending(false)
    }
  }

  return (
    <>
      <button
        className="text-button"
        type="button"
        disabled={pending}
        onClick={signOut}
      >
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  )
}
