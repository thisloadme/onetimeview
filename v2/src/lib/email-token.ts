import { createHash, randomBytes } from 'node:crypto'

export function createEmailToken() {
  const token = randomBytes(32).toString('base64url')
  const digest = createHash('sha256').update(token).digest('hex')
  return { token, digest }
}

export function digestEmailToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}
