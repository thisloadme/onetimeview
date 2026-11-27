import { AccountActionForm } from '@/app/auth/AccountActionForm'

export const metadata = {
  title: 'Reset password — OneTimeView',
  robots: { index: false, follow: false }
}

export default function ForgotPasswordPage() {
  return <AccountActionForm mode="forgot" />
}
