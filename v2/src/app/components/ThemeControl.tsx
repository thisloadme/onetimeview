'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { themeCookieName, type Theme } from '@/lib/theme'

const ThemeContext = createContext<{
  theme: Theme
  updateTheme: (theme: Exclude<Theme, 'system'>) => void
} | null>(null)

export function ThemeProvider({
  initialTheme,
  children
}: {
  initialTheme: Theme
  children: ReactNode
}) {
  const [theme, setTheme] = useState(initialTheme)

  function updateTheme(nextTheme: Exclude<Theme, 'system'>) {
    document.documentElement.dataset.theme = nextTheme
    setTheme(nextTheme)

    const maxAge = 365 * 24 * 60 * 60
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${themeCookieName}=${nextTheme}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`
  }

  return (
    <ThemeContext.Provider value={{ theme, updateTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function ThemeControl() {
  const preference = useContext(ThemeContext)
  if (!preference) return null

  return (
    <button
      type="button"
      className="theme-control"
      onClick={() => {
        const isDark =
          preference.theme === 'dark' ||
          (preference.theme === 'system' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches)
        preference.updateTheme(isDark ? 'light' : 'dark')
      }}
    >
      <span className="theme-control-moon">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z" />
        </svg>
        <span className="sr-only">Switch to dark theme</span>
      </span>
      <span className="theme-control-sun">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </svg>
        <span className="sr-only">Switch to light theme</span>
      </span>
    </button>
  )
}
