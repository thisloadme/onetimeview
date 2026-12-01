import Link from 'next/link'
import { getSignedInUser } from '@/lib/auth'
import { ThemeControl } from './ThemeControl'
import { BrandLink } from './BrandLink'

export async function MarketingHeader({ home = false }: { home?: boolean }) {
  const user = await getSignedInUser()
  const links = (
    <>
      <Link href={home ? '#how-it-works' : '/#how-it-works'}>How it works</Link>
      <Link href="/faq">FAQ</Link>
      {user ? (
        <Link href="/dashboard">Dashboard</Link>
      ) : (
        <Link href="/login">Sign in</Link>
      )}
      <Link className="nav-action" href="/new">
        Create a link
      </Link>
    </>
  )

  return (
    <header className="header">
      <BrandLink />
      <ThemeControl />
      <nav className="nav desktop-nav" aria-label="Main navigation">
        {links}
      </nav>
      <details className="mobile-menu">
        <summary>Menu</summary>
        <nav className="nav" aria-label="Main navigation">
          {links}
        </nav>
      </details>
    </header>
  )
}
