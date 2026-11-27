import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Share Markdown privately — OneTimeView',
  description: 'Share a Markdown note with controlled link access.'
}

export default function MarkdownSharingPage() {
  return (
    <InformationPage
      eyebrow="Markdown sharing"
      title="Share readable Markdown without a public post."
      intro="Write in Markdown or use the rich-text editor. OneTimeView renders the supported note format for the recipient."
      sections={[
        {
          title: 'Supported content',
          paragraphs: [
            'Notes support common Markdown formatting such as headings, emphasis, lists, links and code.'
          ]
        },
        {
          title: 'Safe rendering',
          paragraphs: [
            'Raw HTML, remote images and unsafe link schemes are rejected or removed. The viewer does not load remote embeds by default.'
          ]
        },
        {
          title: 'Keep access bounded',
          paragraphs: [
            'Every Note link has a view limit and expiry. Those rules control future access through the link; they cannot remove a copy already received.'
          ]
        }
      ]}
    />
  )
}
