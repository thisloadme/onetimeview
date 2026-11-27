const databaseUrl = process.env.OTV_TEST_DATABASE_URL

if (!databaseUrl) {
  throw new Error('Set OTV_TEST_DATABASE_URL to an isolated test database.')
}

const databaseName = new URL(databaseUrl).pathname.slice(1)
if (!databaseName.endsWith('_test')) {
  throw new Error('The integration-test database name must end with _test.')
}

process.env.DATABASE_URL = databaseUrl
process.env.APP_ORIGIN = 'http://localhost:3001'
process.env.SESSION_SECRET ??=
  'integration-test-session-secret-32-bytes-minimum'
