'use client'

import { useEffect, useId, useRef } from 'react'

export function DeleteNoteDialog({
  open,
  pending,
  error,
  onCancel,
  onConfirm
}: {
  open: boolean
  pending: boolean
  error: string
  onCancel: () => void
  onConfirm: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (open) dialog?.showModal()
    else dialog?.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="delete-note-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onCancel()
      }}
    >
      <h2 id={titleId}>Delete Note?</h2>
      <p id={descriptionId}>
        This immediately blocks access to the Note. You can’t undo this. The
        Note will be purged according to the retention policy.
      </p>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <div className="delete-note-dialog-actions">
        <button
          className="button delete-note-cancel"
          type="button"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </button>
        <button
          className="button danger-button"
          type="button"
          onClick={() => {
            if (!pending) onConfirm()
          }}
          aria-disabled={pending}
        >
          {pending ? 'Deleting…' : 'Delete Note'}
        </button>
      </div>
    </dialog>
  )
}
