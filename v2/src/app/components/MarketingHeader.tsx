import Link from 'next/link'
import { getSignedInUser } from '@/lib/auth'
import { ThemeControl } from './ThemeControl'
import { BrandLink } from './BrandLink'

export async function MarketingHeader({ home = false }: { home?: boolean }) {
  const user = await getSignedInUser()

  return (
    <header className="header">
      <BrandLink />
      <ThemeControl />
      <nav className="nav" aria-label="Main navigation">
        {home ? (
          <a href="#how-it-works">How it works</a>
        ) : (
          <Link href="/#how-it-works">How it works</Link>
        )}
        <Link href="/faq">FAQ</Link>
        {user ? (
          <Link href="/dashboard">Dashboard</Link>
        ) : (
          <Link href="/login">Sign in</Link>
        )}
        <Link className="nav-action" href="/new">
          Create a link
        </Link>
      </nav>
    </header>
  )
}
