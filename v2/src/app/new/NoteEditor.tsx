'use client'

import { useEffect, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'

type NoteEditorProps = {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}

function normalizeEndings(markdown: string) {
  return markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')
}

function isAllowedLink(value: string) {
  try {
    const url = new URL(value.trim())
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return false
    return url.protocol === 'mailto:'
      ? url.pathname.length > 0
      : url.hostname.length > 0
  } catch {
    return false
  }
}

export function NoteEditor({ value, onChange, disabled }: NoteEditorProps) {
  const [mode, setMode] = useState<'source' | 'visual'>('source')
  const [warning, setWarning] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: {
          autolink: false,
          linkOnPaste: false,
          openOnClick: false,
          isAllowedUri: isAllowedLink
        }
      }),
      Markdown.configure({ markedOptions: { gfm: true } })
    ],
    content: value,
    contentType: 'markdown',
    immediatelyRender: false,
    editable: !disabled,
    editorProps: {
      attributes: {
        id: 'content',
        role: 'textbox',
        'aria-label': 'Note content',
        'aria-describedby': 'content-help',
        'aria-multiline': 'true',
        'aria-required': 'true'
      }
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getMarkdown())
    }
  })
  const activeFormats = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive('bold') ?? false,
      italic: editor?.isActive('italic') ?? false,
      heading: editor?.isActive('heading', { level: 2 }) ?? false,
      bulletList: editor?.isActive('bulletList') ?? false,
      orderedList: editor?.isActive('orderedList') ?? false,
      code: editor?.isActive('code') ?? false
    })
  })

  useEffect(() => {
    if (!editor) return
    editor.setEditable(!disabled)
    if (normalizeEndings(editor.getMarkdown()) !== normalizeEndings(value)) {
      editor.commands.setContent(value, { contentType: 'markdown' })
    }
  }, [disabled, editor, value])

  function enterVisualMode() {
    if (!editor) return
    try {
      const markdown = editor.markdown
      if (!markdown) {
        setWarning(
          'Markdown conversion is unavailable. Keep editing in source.'
        )
        return
      }
      const parsed = markdown.parse(value)
      const converted = markdown.serialize(parsed)
      if (normalizeEndings(converted) !== normalizeEndings(value)) {
        setWarning(
          'This Markdown uses syntax that the visual editor cannot preserve. Keep editing in Markdown source.'
        )
        return
      }
      setWarning('')
      editor.commands.setContent(value, { contentType: 'markdown' })
      setMode('visual')
    } catch {
      setWarning(
        'This Markdown could not be converted safely. Keep editing in source.'
      )
    }
  }

  function applyLink() {
    if (!editor) return
    const url = linkUrl.trim()
    if (!isAllowedLink(url)) {
      setWarning('Use a full http, https, or mailto link.')
      return
    }
    editor.chain().focus().setLink({ href: url }).run()
    setLinkUrl('')
    setWarning('')
  }

  return (
    <div className="note-editor">
      <div className="editor-toggle" role="group" aria-label="Note editor mode">
        <button
          className="editor-toggle-button"
          type="button"
          aria-pressed={mode === 'source'}
          onClick={() => setMode('source')}
        >
          Markdown source
        </button>
        <button
          className="editor-toggle-button"
          type="button"
          aria-pressed={mode === 'visual'}
          onClick={enterVisualMode}
          disabled={!editor || disabled}
        >
          Rich text
        </button>
      </div>

      {mode === 'source' ? (
        <textarea
          className="text-input note-input"
          id="content"
          required
          maxLength={65536}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-describedby="content-help"
        />
      ) : (
        <>
          <div
            className="markdown-toolbar"
            role="toolbar"
            aria-label="Rich text formatting"
          >
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().toggleBold().run()}
              disabled={disabled}
              aria-label="Bold"
              aria-pressed={activeFormats?.bold ?? false}
            >
              Bold
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              disabled={disabled}
              aria-label="Italic"
              aria-pressed={activeFormats?.italic ?? false}
            >
              Italic
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
              disabled={disabled}
              aria-label="Heading"
              aria-pressed={activeFormats?.heading ?? false}
            >
              Heading
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              disabled={disabled}
              aria-label="Bulleted list"
              aria-pressed={activeFormats?.bulletList ?? false}
            >
              Bullets
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              disabled={disabled}
              aria-label="Numbered list"
              aria-pressed={activeFormats?.orderedList ?? false}
            >
              Numbered list
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().toggleCode().run()}
              disabled={disabled}
              aria-label="Inline code"
              aria-pressed={activeFormats?.code ?? false}
            >
              Code
            </button>
          </div>
          <div className="note-link-control">
            <label className="field-label" htmlFor="note-link-url">
              Link URL
            </label>
            <input
              className="text-input"
              id="note-link-url"
              type="text"
              inputMode="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://example.com"
              disabled={disabled}
            />
            <button
              className="toolbar-button"
              type="button"
              onClick={applyLink}
              disabled={disabled || !linkUrl.trim()}
            >
              Apply to selection
            </button>
            <button
              className="toolbar-button"
              type="button"
              onClick={() => editor?.chain().focus().unsetLink().run()}
              disabled={disabled}
            >
              Remove link
            </button>
          </div>
          <EditorContent
            editor={editor}
            className="text-input note-input rich-note-input"
          />
        </>
      )}
      {warning && (
        <p className="error-message" role="status">
          {warning}
        </p>
      )}
    </div>
  )
}
