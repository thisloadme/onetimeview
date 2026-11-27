import { AccountActionForm } from '@/app/auth/AccountActionForm'

export const metadata = {
  title: 'Verify email — OneTimeView',
  robots: { index: false, follow: false }
}

export default function VerifyEmailPage() {
  return <AccountActionForm mode="verify" />
}
