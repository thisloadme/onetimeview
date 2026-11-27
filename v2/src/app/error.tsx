'use client'

import Link from 'next/link'

export default function ErrorPage({
  reset
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <main className="route-fallback" aria-labelledby="error-title">
      <p className="eyebrow">Page error</p>
      <h1 id="error-title">We could not load this page.</h1>
      <p className="intro">
        Try again. If the problem continues, return to the home page.
      </p>
      <div className="route-fallback-actions">
        <button className="button" type="button" onClick={reset}>
          Try again
        </button>
        <Link className="text-link" href="/">
          Return home
        </Link>
      </div>
    </main>
  )
}
