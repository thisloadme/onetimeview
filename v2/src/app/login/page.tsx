import { redirect } from 'next/navigation'
import { AuthForm } from '@/app/auth/AuthForm'
import { getSignedInUser } from '@/lib/auth'

export const metadata = {
  title: 'Sign in — OneTimeView',
  robots: { index: false, follow: false }
}

export default async function LoginPage() {
  if (await getSignedInUser()) redirect('/dashboard')

  return <AuthForm mode="login" />
}
