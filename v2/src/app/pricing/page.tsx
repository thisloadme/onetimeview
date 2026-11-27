import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Plans and limits — OneTimeView',
  description: 'Current guest and Free account limits for OneTimeView.'
}

export default function PricingPage() {
  return (
    <InformationPage
      eyebrow="Plans and limits"
      title="Private sharing, with clear limits."
      intro="Create a link as a guest or use a free account to manage more shares. Paid plans are not available yet."
      sections={[
        {
          title: 'Guest sharing',
          paragraphs: [
            'You can create links without registering. Guest limits are abuse controls tied to a browser capability, not a verified identity.'
          ],
          points: [
            'Up to five shares per UTC day',
            'Notes expire within 24 hours',
            'Up to five views per link'
          ]
        },
        {
          title: 'Free account',
          paragraphs: [
            'A free account keeps your shares in a private dashboard. Monthly usage resets on the first day of each UTC month.'
          ],
          points: [
            '30 shares per UTC month',
            'Notes can expire in up to seven days',
            'Up to ten views per Note'
          ]
        },
        {
          title: 'Secret links',
          paragraphs: [
            'Secret links use one view and expire after one hour. The decryption key stays in the link fragment. Anyone with the complete link may attempt access.'
          ]
        },
        {
          title: 'Paid plans',
          paragraphs: [
            'Checkout and paid plans are not enabled. We will publish prices and limits after those plans are validated and available.'
          ]
        }
      ]}
    />
  )
}
