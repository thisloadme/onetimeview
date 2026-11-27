'use client'

import { FormEvent, useId, useState } from 'react'

const categories = [
  ['SPAM', 'Spam or unwanted promotion'],
  ['PHISHING', 'Phishing or fraud'],
  ['HARASSMENT', 'Harassment or threats'],
  ['NON_CONSENSUAL', 'Private content shared without consent'],
  ['OTHER', 'Another safety concern']
] as const

export function ReportLinkForm({ token }: { token: string }) {
  const categoryId = useId()
  const [category, setCategory] =
    useState<(typeof categories)[number][0]>('SPAM')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(false)

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    setMessage('')
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ token, category })
      })
      if (!response.ok) throw new Error()
      const result = await response.json()
      setMessage(result.message)
      setSubmitted(true)
    } catch {
      setMessage('The report could not be submitted. Try again later.')
    } finally {
      setSending(false)
    }
  }

  return (
    <details className="report-link">
      <summary>Report this link</summary>
      {submitted ? (
        <p role="status">{message}</p>
      ) : (
        <form onSubmit={submitReport}>
          <label className="field-label" htmlFor={categoryId}>
            Reason
          </label>
          <select
            className="text-input"
            id={categoryId}
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as (typeof categories)[number][0])
            }
          >
            {categories.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="field-help">
            Do not include private details. This form only sends the selected
            reason.
          </p>
          {message && (
            <p className="error-message" role="alert">
              {message}
            </p>
          )}
          <button
            className="button report-submit"
            type="submit"
            disabled={sending}
          >
            {sending ? 'Sending…' : 'Send report'}
          </button>
        </form>
      )}
    </details>
  )
}
