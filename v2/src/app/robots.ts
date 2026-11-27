import type { MetadataRoute } from 'next'

export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  const siteOrigin = getSiteOrigin()

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/dashboard',
        '/settings',
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/verify-email',
        '/new',
        '/manage/',
        '/v/'
      ]
    },
    ...(siteOrigin ? { sitemap: new URL('/sitemap.xml', siteOrigin).href } : {})
  }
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
