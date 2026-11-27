import Link from 'next/link'
import { BrandLink } from '@/app/components/BrandLink'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { authCookieName, getUserForSession } from '@/lib/auth'
import { SignOutButton } from '@/app/dashboard/SignOutButton'
import { ThemeControl } from '@/app/components/ThemeControl'
import { AccountSettingsForm } from './AccountSettingsForm'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Account settings — OneTimeView',
  robots: { index: false, follow: false }
}

export default async function SettingsPage() {
  const cookieStore = await cookies()
  const token = cookieStore.get(authCookieName)?.value
  const user = token ? await getUserForSession(token) : null
  if (!user) redirect('/login')

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <BrandLink />
        <div>
          <Link className="text-link" href="/dashboard">
            My shares
          </Link>
          <SignOutButton />
        </div>
      </header>
      <section className="dashboard-content">
        <div className="dashboard-title">
          <div>
            <p className="eyebrow">Your account</p>
            <h1>Account settings</h1>
          </div>
          <ThemeControl />
        </div>
        <AccountSettingsForm
          name={user.name}
          email={user.email}
          timezone={user.timezone}
        />
      </section>
    </main>
  )
}
