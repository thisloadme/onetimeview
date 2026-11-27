import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { ReportQueue } from './ReportQueue'
import { authCookieName, getUserForSession } from '@/lib/auth'
import { isAbuseOperator } from '@/lib/abuse-operator'

export const metadata = {
  title: 'Abuse reports — OneTimeView',
  robots: { index: false, follow: false }
}

export default async function AdminReportsPage() {
  const sessionToken = (await cookies()).get(authCookieName)?.value
  const user = sessionToken ? await getUserForSession(sessionToken) : null
  if (!isAbuseOperator(user)) notFound()

  return <ReportQueue />
}
