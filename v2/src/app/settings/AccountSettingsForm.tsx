'use client'

import { FormEvent, useState } from 'react'

type ApiResult = {
  message?: string
  user?: { name?: string; timezone?: string | null }
}

async function requestUpdate(url: string, body: unknown) {
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body)
  })
  const result = (await response.json()) as ApiResult
  if (!response.ok) throw new Error(result.message || 'Unable to save changes.')
  return result
}

export function AccountSettingsForm({
  name: initialName,
  email,
  timezone: initialTimezone
}: {
  name: string
  email: string
  timezone: string | null
}) {
  const [name, setName] = useState(initialName)
  const [namePending, setNamePending] = useState(false)
  const [nameMessage, setNameMessage] = useState('')
  const [nameError, setNameError] = useState('')
  const [timezone, setTimezone] = useState(initialTimezone ?? '')
  const [timezonePending, setTimezonePending] = useState(false)
  const [timezoneMessage, setTimezoneMessage] = useState('')
  const [timezoneError, setTimezoneError] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordPending, setPasswordPending] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState('')

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNamePending(true)
    setNameMessage('')
    setNameError('')
    try {
      const result = await requestUpdate('/api/auth/profile', { name })
      setName(result.user?.name || name.trim())
      setNameMessage('Name updated.')
    } catch (caught) {
      setNameError(
        caught instanceof Error ? caught.message : 'Unable to update your name.'
      )
    } finally {
      setNamePending(false)
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordPending(true)
    setPasswordMessage('')
    setPasswordError('')
    try {
      await requestUpdate('/api/auth/password', {
        currentPassword,
        newPassword
      })
      setCurrentPassword('')
      setNewPassword('')
      setPasswordMessage('Password changed. Other signed-in sessions ended.')
    } catch (caught) {
      setPasswordError(
        caught instanceof Error
          ? caught.message
          : 'Unable to change your password.'
      )
    } finally {
      setPasswordPending(false)
    }
  }

  async function saveTimezone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTimezonePending(true)
    setTimezoneMessage('')
    setTimezoneError('')
    try {
      const result = await requestUpdate('/api/auth/profile', {
        timezone: timezone.trim() || null
      })
      setTimezone(result.user?.timezone ?? '')
      setTimezoneMessage('Timezone updated.')
    } catch (caught) {
      setTimezoneError(
        caught instanceof Error
          ? caught.message
          : 'Enter a valid IANA timezone, such as Asia/Jakarta.'
      )
    } finally {
      setTimezonePending(false)
    }
  }

  return (
    <div className="settings-forms">
      <section className="form-card" aria-labelledby="profile-heading">
        <p className="eyebrow">Profile</p>
        <h2 id="profile-heading">Your account</h2>
        <p className="form-intro">
          Sign-in email: <strong>{email}</strong>
        </p>
        <form onSubmit={saveName}>
          <label className="field-label" htmlFor="account-name">
            Name
          </label>
          <input
            className="text-input"
            id="account-name"
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {nameError && (
            <p className="error-message" role="alert">
              {nameError}
            </p>
          )}
          {nameMessage && (
            <p className="success-message" role="status">
              {nameMessage}
            </p>
          )}
          <button
            className="button submit-button"
            type="submit"
            disabled={namePending}
          >
            {namePending ? 'Saving…' : 'Save name'}
          </button>
        </form>
      </section>

      <section className="form-card" aria-labelledby="timezone-heading">
        <p className="eyebrow">Display</p>
        <h2 id="timezone-heading">Timezone</h2>
        <p className="form-intro">
          Use an IANA timezone such as Asia/Jakarta. Leave this blank to use
          UTC. Share limits and expiry rules still use UTC.
        </p>
        <form onSubmit={saveTimezone}>
          <label className="field-label" htmlFor="account-timezone">
            IANA timezone
          </label>
          <input
            className="text-input"
            id="account-timezone"
            name="timezone"
            autoComplete="off"
            maxLength={100}
            placeholder="Asia/Jakarta"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
          />
          {timezoneError && (
            <p className="error-message" role="alert">
              {timezoneError}
            </p>
          )}
          {timezoneMessage && (
            <p className="success-message" role="status">
              {timezoneMessage}
            </p>
          )}
          <button
            className="button submit-button"
            type="submit"
            disabled={timezonePending}
          >
            {timezonePending ? 'Saving…' : 'Save timezone'}
          </button>
        </form>
      </section>

      <section className="form-card" aria-labelledby="password-heading">
        <p className="eyebrow">Security</p>
        <h2 id="password-heading">Change password</h2>
        <p className="form-intro">
          Changing your password signs out your other sessions.
        </p>
        <form onSubmit={changePassword}>
          <label className="field-label" htmlFor="current-password">
            Current password
          </label>
          <input
            className="text-input"
            id="current-password"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <label className="field-label" htmlFor="new-password">
            New password
          </label>
          <input
            className="text-input"
            id="new-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          {passwordError && (
            <p className="error-message" role="alert">
              {passwordError}
            </p>
          )}
          {passwordMessage && (
            <p className="success-message" role="status">
              {passwordMessage}
            </p>
          )}
          <button
            className="button submit-button"
            type="submit"
            disabled={passwordPending}
          >
            {passwordPending ? 'Updating…' : 'Change password'}
          </button>
        </form>
      </section>

      <section className="form-card" aria-labelledby="export-heading">
        <p className="eyebrow">Your data</p>
        <h2 id="export-heading">Download account data</h2>
        <p className="form-intro" id="export-description">
          Download your profile, workspaces, Notes, share policies, event
          history, report categories and usage as JSON. Secret payloads stay
          encrypted. Their decryption keys are only in the original link
          fragment and are not stored or included. Password hashes, sessions,
          and link tokens are not included.
        </p>
        <a
          className="button submit-button"
          href="/api/auth/export"
          aria-describedby="export-description"
        >
          Download account data
        </a>
      </section>
    </div>
  )
}
