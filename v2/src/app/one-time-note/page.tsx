import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Share a view-limited note — OneTimeView',
  description: 'Create a note link with a view limit and an expiry time.'
}

export default function OneTimeNotePage() {
  return (
    <InformationPage
      eyebrow="View-limited notes"
      title="Share a note with a defined access window."
      intro="Write a note, choose how many successful reveals it allows, and set when new access ends."
      sections={[
        {
          title: 'Set the access rules',
          paragraphs: [
            'Guest Notes allow up to five views and expire within 24 hours. Free account Notes allow up to ten views and can expire in up to seven days.'
          ]
        },
        {
          title: 'Keep the limits clear',
          paragraphs: [
            'A view is a successful reveal session, not a count of unique people. The recipient can still copy what they see. Expiry does not erase copies already received.'
          ]
        },
        {
          title: 'Choose the content format',
          paragraphs: [
            'Notes support Markdown and a rich-text editor for supported formatting. Raw HTML, remote images and unsafe links are not accepted.'
          ]
        }
      ]}
    />
  )
}
