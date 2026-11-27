import { AccountActionForm } from '@/app/auth/AccountActionForm'

export const metadata = {
  title: 'Choose a new password — OneTimeView',
  robots: { index: false, follow: false }
}

export default function ResetPasswordPage() {
  return <AccountActionForm mode="reset" />
}
