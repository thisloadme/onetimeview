import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Create an expiring private link — OneTimeView',
  description: 'Choose when a private note link stops granting new access.'
}

export default function ExpiringLinkPage() {
  return (
    <InformationPage
      eyebrow="Expiring links"
      title="Choose when a link stops granting new access."
      intro="Every OneTimeView link has an expiry. A link cannot grant new reveal sessions after that time."
      sections={[
        {
          title: 'Note link limits',
          paragraphs: [
            'Guest Notes expire within 24 hours. Notes from a Free account can expire in up to seven days.'
          ]
        },
        {
          title: 'Secret link limit',
          paragraphs: [
            'Secret links expire after one hour and allow one reveal session.'
          ]
        },
        {
          title: 'Expiry does not recall copies',
          paragraphs: [
            'Expiry blocks future access through OneTimeView. It cannot erase text, screenshots or other copies already received.'
          ]
        }
      ]}
    />
  )
}
