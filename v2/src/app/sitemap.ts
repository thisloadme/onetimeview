import type { MetadataRoute } from 'next'

export const dynamic = 'force-dynamic'

const publicPaths = [
  '/',
  '/faq',
  '/one-time-note',
  '/markdown-sharing',
  '/password-sharing',
  '/expiring-link'
]

export default function sitemap(): MetadataRoute.Sitemap {
  const siteOrigin = getSiteOrigin()
  if (!siteOrigin) return []

  return publicPaths.map((path) => ({
    url: new URL(path, siteOrigin).href
  }))
}

function getSiteOrigin() {
  const configuredOrigin = process.env.APP_ORIGIN
  if (!configuredOrigin) return null

  try {
    const url = new URL(configuredOrigin)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.origin
  } catch {
    return null
  }
}
