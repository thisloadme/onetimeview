import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  purgeExpiredContentBatch,
  purgeExpiredOperationalRecordsBatch
} from '@/lib/retention'

export const runtime = 'nodejs'

function authorized(request: NextRequest) {
  const expected = process.env.PURGE_JOB_SECRET
  const supplied = request.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!expected || Buffer.byteLength(expected, 'utf8') < 32 || !supplied)
    return false

  const expectedBuffer = Buffer.from(expected, 'utf8')
  const suppliedBuffer = Buffer.from(supplied, 'utf8')
  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  )
}

export async function POST(request: NextRequest) {
  if (!process.env.PURGE_JOB_SECRET) {
    return NextResponse.json(
      { code: 'PURGE_NOT_CONFIGURED', message: 'Purge is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  if (!authorized(request)) {
    return NextResponse.json(
      { code: 'UNAVAILABLE', message: 'Request could not be verified.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const content = await purgeExpiredContentBatch()
  const operationalRecords = await purgeExpiredOperationalRecordsBatch()
  return NextResponse.json(
    { ...content, ...operationalRecords },
    {
      headers: { 'Cache-Control': 'no-store' }
    }
  )
}
