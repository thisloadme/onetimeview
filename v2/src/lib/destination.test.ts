import { describe, expect, it } from 'vitest'
import { parseDestination } from './destination'

describe('parseDestination', () => {
  it('uses the ASCII host and preserves the path, query and fragment', () => {
    const destination = parseDestination(
      'https://bücher.example:8443/path?q=1#top'
    )
    expect(destination?.host).toBe('xn--bcher-kva.example:8443')
    expect(destination?.href).toBe(
      'https://xn--bcher-kva.example:8443/path?q=1#top'
    )
  })

  it.each([
    'javascript:alert(1)',
    '//example.test',
    'https:///example.test',
    'https://@example.test',
    'https://name:password@example.test',
    String.raw`https://example.test\path`,
    'https://example.test/path with spaces'
  ])('rejects invalid destinations (%s)', (value) => {
    expect(parseDestination(value)).toBeNull()
  })
})
