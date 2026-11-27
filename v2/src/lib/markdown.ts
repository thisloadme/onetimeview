import { unified } from 'unified'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { visit } from 'unist-util-visit'

const processor = unified().use(remarkParse).use(remarkGfm)

function allowedUrl(value: string) {
  const url = value.trim()
  if (url.startsWith('#')) return true

  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname.length > 0
    }
    return parsed.protocol === 'mailto:' && parsed.pathname.length > 0
  } catch {
    return false
  }
}

export function markdownError(markdown: string) {
  const tree = (() => {
    try {
      return processor.parse(markdown)
    } catch {
      return null
    }
  })()
  if (!tree) return 'This Markdown could not be parsed.'
  let error: string | null = null

  visit(tree, (node) => {
    if (node.type === 'html') {
      error = 'Raw HTML is not supported.'
      return
    }
    if (node.type === 'image' || node.type === 'imageReference') {
      error = 'Images are not supported.'
      return
    }
    if (
      (node.type === 'link' || node.type === 'definition') &&
      !allowedUrl(node.url)
    ) {
      error = 'Use a full http, https, or mailto link.'
      return
    }
  })

  return error
}
