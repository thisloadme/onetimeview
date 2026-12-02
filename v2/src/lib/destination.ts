export const destinationMaxLength = 2048

export function parseDestination(value: string) {
  const input = value.trim()
  if (
    input.length > destinationMaxLength ||
    !/^https?:\/\/[^/?#\\]/i.test(input) ||
    /[\s\\\u0000-\u001f\u007f]/u.test(input) ||
    /^https?:\/\/[^/?#]*@/i.test(input)
  )
    return null

  try {
    const url = new URL(input)
    if (!url.hostname || url.href.length > destinationMaxLength) return null
    return url
  } catch {
    return null
  }
}
