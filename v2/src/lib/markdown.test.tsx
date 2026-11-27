import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MarkdownRenderer } from '../app/components/MarkdownRenderer'
import { markdownError } from './markdown'

describe('markdownError', () => {
  it('accepts the supported note syntax and safe link protocols', () => {
    const markdown = [
      '# Heading',
      '',
      '**bold**, _italic_, ~~strike~~, and `code`.',
      '',
      '- first item',
      '- second item',
      '',
      '[web](https://example.com) · [mail](mailto:hello@example.com) · [section](#details)'
    ].join('\n')

    expect(markdownError(markdown)).toBeNull()
  })

  it('rejects raw HTML', () => {
    expect(markdownError('<script>alert(1)</script>')).toBe(
      'Raw HTML is not supported.'
    )
  })

  it('rejects inline and reference images', () => {
    expect(
      markdownError('![tracking pixel](https://example.com/pixel.png)')
    ).toBe('Images are not supported.')
    expect(
      markdownError(
        '![tracking pixel][pixel]\n\n[pixel]: https://example.com/pixel.png'
      )
    ).toBe('Images are not supported.')
  })

  it.each([
    '[run](javascript:alert(1))',
    '[read](data:text/html,hello)',
    '[external](//example.com/path)'
  ])('rejects unsafe link URL %s', (markdown) => {
    expect(markdownError(markdown)).toBe(
      'Use a full http, https, or mailto link.'
    )
  })

  it('renders undefined link references as plain text', () => {
    const source = 'Read [the details][missing].'
    const html = renderToStaticMarkup(<MarkdownRenderer source={source} />)

    expect(markdownError(source)).toBeNull()
    expect(html).toContain('[the details][missing]')
    expect(html).not.toContain('<a ')
  })

  it('accepts a defined link reference with a safe URL', () => {
    expect(
      markdownError(
        'Read [the details][guide].\n\n[guide]: https://example.com/guide'
      )
    ).toBeNull()
  })
})
