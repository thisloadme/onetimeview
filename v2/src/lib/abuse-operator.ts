type OperatorCandidate = {
  email: string
  emailVerifiedAt: Date | null
} | null

export function isAbuseOperator(user: OperatorCandidate) {
  if (!user?.emailVerifiedAt) return false

  const allowedEmails = new Set(
    (process.env.ABUSE_OPERATOR_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  )

  return allowedEmails.has(user.email.trim().toLowerCase())
}
