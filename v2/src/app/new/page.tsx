import Link from 'next/link'
import { NoteForm } from './NoteForm'
import { ThemeControl } from '@/app/components/ThemeControl'
import { BrandLink } from '@/app/components/BrandLink'
import { getSignedInUser } from '@/lib/auth'

export const metadata = {
  title: 'Create a private link — OneTimeView',
  robots: { index: false, follow: false }
}

export default async function NewSharePage() {
  const user = await getSignedInUser()

  return (
    <main className="create-page new-share-page">
      <header className="editor-header">
        <BrandLink />
        <div className="editor-header-actions">
          <Link
            className="button editor-back-link"
            href={user ? '/dashboard' : '/'}
          >
            {user ? 'Back to dashboard' : 'Home'}
          </Link>
          <ThemeControl />
        </div>
      </header>
      <NoteForm />
    </main>
  )
}
