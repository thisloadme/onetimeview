import { spawnSync } from 'node:child_process'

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
  console.error('The integration-test database name must end with _test.')
  process.exit(1)
}

const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  APP_ORIGIN: process.env.APP_ORIGIN || 'http://localhost:3001',
  SESSION_SECRET:
    process.env.SESSION_SECRET ||
    'integration-test-session-secret-32-bytes-minimum'
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

for (const args of [
  ['exec', '--', 'prisma', 'migrate', 'deploy'],
  ['exec', '--', 'vitest', 'run', '--config', 'vitest.integration.config.mts']
]) {
  const result = spawnSync(npm, args, { env, stdio: 'inherit' })
  if (result.error) {
    console.error('Could not start the integration-test command.')
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}
