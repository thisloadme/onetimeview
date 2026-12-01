import Link from 'next/link'
import { BrandLink } from '@/app/components/BrandLink'

export const metadata = {
  title: 'Page not found — OneTimeView',
  robots: { index: false, follow: false }
}

export default function NotFound() {
  return (
    <div className="page">
      <header className="header">
        <BrandLink />
      </header>
      <main className="route-fallback" aria-labelledby="not-found-title">
        <p className="eyebrow">404</p>
        <h1 id="not-found-title">Page not found</h1>
        <p className="intro">Check the address or return to OneTimeView.</p>
        <p className="route-fallback-actions">
          <Link className="button" href="/">
            Return home
          </Link>
        </p>
      </main>
    </div>
  )
}
