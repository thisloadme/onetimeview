import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { parseTheme, themeCookieName } from '@/lib/theme'
import { ThemeProvider } from './components/ThemeControl'
import './globals.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN ?? 'http://localhost:3001'),
  title: 'OneTimeView — Share it. Control it.',
  description:
    'Create a private link with a view limit and expiration. No account needed to get started.',
  robots: { index: true, follow: true },
  icons: {
    icon: '/brand/logo.png',
    apple: '/brand/logo_whitebg.png'
  },
  openGraph: {
    type: 'website',
    siteName: 'OneTimeView',
    title: 'OneTimeView — Share it. Control it.',
    description:
      'Create a private link with a view limit and expiration. No account needed to get started.',
    images: [
      {
        url: '/brand/logo_whitebg.png',
        width: 1024,
        height: 1024,
        alt: 'OneTimeView brand mark'
      }
    ]
  },
  twitter: {
    card: 'summary',
    title: 'OneTimeView — Share it. Control it.',
    description:
      'Create a private link with a view limit and expiration. No account needed to get started.',
    images: ['/brand/logo_whitebg.png']
  }
}

export default async function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  const theme = parseTheme((await cookies()).get(themeCookieName)?.value)

  return (
    <html lang="en" data-theme={theme}>
      <body>
        <ThemeProvider initialTheme={theme}>{children}</ThemeProvider>
      </body>
    </html>
  )
}
