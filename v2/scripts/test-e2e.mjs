import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'

async function reservePort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Could not select a local browser-test port.')
  }
  const { port } = address
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
  return port
}

const databaseUrl = process.env.OTV_TEST_DATABASE_URL
if (!databaseUrl) {
  console.error('Set OTV_TEST_DATABASE_URL to an isolated test database.')
  process.exit(1)
}

let databaseName
try {
  databaseName = new URL(databaseUrl).pathname.slice(1)
} catch {
  console.error('OTV_TEST_DATABASE_URL must be a valid PostgreSQL URL.')
  process.exit(1)
}

if (!databaseName.endsWith('_test')) {
  console.error('The browser-test database name must end with _test.')
  process.exit(1)
}

const port = await reservePort()
const appOrigin = `http://127.0.0.1:${port}`
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  APP_ORIGIN: appOrigin,
  PORT: String(port),
  SESSION_SECRET:
    process.env.SESSION_SECRET ||
    'integration-test-session-secret-32-bytes-minimum',
  ABUSE_OPERATOR_EMAILS: 'otv-e2e-operator@example.test',
  OTV_ENABLE_LINK_SHARING: 'true',
  SMTP_HOST: process.env.OTV_TEST_SMTP_HOST || '127.0.0.1',
  SMTP_PORT: process.env.OTV_TEST_SMTP_PORT || '1026',
  SMTP_SECURE: 'false',
  MAIL_FROM:
    process.env.OTV_TEST_MAIL_FROM || 'OneTimeView <no-reply@example.test>',
  OTV_TEST_MAILPIT_URL:
    process.env.OTV_TEST_MAILPIT_URL || 'http://127.0.0.1:8026'
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

for (const args of [
  ['exec', '--', 'prisma', 'migrate', 'deploy'],
  ['exec', '--', 'playwright', 'test', '--config', 'playwright.config.ts']
]) {
  const result = spawnSync(npm, args, { env, stdio: 'inherit' })
  if (result.error) {
    console.error('Could not start the browser-test command.')
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}
