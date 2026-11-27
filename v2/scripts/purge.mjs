const originValue = process.env.APP_ORIGIN
const secret = process.env.PURGE_JOB_SECRET

if (!originValue) {
  console.error('APP_ORIGIN is required.')
  process.exit(1)
}

if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
  console.error('PURGE_JOB_SECRET must contain at least 32 bytes.')
  process.exit(1)
}

let origin
try {
  origin = new URL(originValue)
} catch {
  console.error('APP_ORIGIN must be a valid origin URL.')
  process.exit(1)
}

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
if (
  !['http:', 'https:'].includes(origin.protocol) ||
  (origin.protocol !== 'https:' && !localHosts.has(origin.hostname)) ||
  origin.username ||
  origin.password ||
  origin.pathname !== '/' ||
  origin.search ||
  origin.hash
) {
  console.error('APP_ORIGIN must be an HTTPS origin or a local HTTP origin.')
  process.exit(1)
}

try {
  const response = await fetch(new URL('/api/internal/purge', origin), {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}` },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(300_000)
  })

  if (!response.ok) {
    console.error(`Purge request failed with HTTP ${response.status}.`)
    process.exit(1)
  }

  const result = await response.json()
  if (
    !Number.isInteger(result?.examined) ||
    !Number.isInteger(result?.purged) ||
    result.examined < 0 ||
    result.purged < 0 ||
    result.purged > result.examined ||
    !Number.isInteger(result?.sessions) ||
    !Number.isInteger(result?.emailTokens) ||
    !Number.isInteger(result?.abuseCounters) ||
    !Number.isInteger(result?.abuseReports) ||
    result.sessions < 0 ||
    result.emailTokens < 0 ||
    result.abuseCounters < 0 ||
    result.abuseReports < 0
  ) {
    console.error('Purge endpoint returned an invalid result.')
    process.exit(1)
  }

  console.log(JSON.stringify(result))
} catch {
  console.error('Purge request could not be completed.')
  process.exit(1)
}
