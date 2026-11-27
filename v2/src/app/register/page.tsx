import { AuthForm } from '@/app/auth/AuthForm'

export const metadata = {
  title: 'Create account — OneTimeView',
  robots: { index: false, follow: false }
}

export default function RegisterPage() {
  return <AuthForm mode="register" />
}
