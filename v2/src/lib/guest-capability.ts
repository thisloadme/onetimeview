import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const guestCookieName = 'otv-guest'

function secret() {
  const value = process.env.SESSION_SECRET
  if (!value || Buffer.byteLength(value, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes')
  }
  return value
}

function signature(nonce: string) {
  return createHmac('sha256', secret()).update(nonce).digest('base64url')
}

export function createGuestCapability() {
  const nonce = randomBytes(32).toString('base64url')
  return `${nonce}.${signature(nonce)}`
}

export function verifyGuestCapability(value: string | undefined) {
  if (!value) return false
  const [nonce, supplied, extra] = value.split('.')
  if (!nonce || !supplied || extra || !/^[A-Za-z0-9_-]{43}$/.test(nonce))
    return false

  const expected = Buffer.from(signature(nonce))
  const actual = Buffer.from(supplied)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
