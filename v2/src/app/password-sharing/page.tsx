import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Password-protect a note link — OneTimeView',
  description: 'Require a separate password before revealing a shared Note.'
}

export default function PasswordSharingPage() {
  return (
    <InformationPage
      eyebrow="Password-protected Notes"
      title="Add a password before a Note can be revealed."
      intro="A Note link can ask the recipient for a password before the server grants a reveal session."
      sections={[
        {
          title: 'Send the password separately',
          paragraphs: [
            'Share the link and password through different channels. Anyone who has both may attempt to reveal the Note.'
          ]
        },
        {
          title: 'Failed passwords do not reveal the Note',
          paragraphs: [
            'The server checks the password before claiming a view. Repeated attempts are rate-limited.'
          ]
        },
        {
          title: 'This applies to Notes',
          paragraphs: [
            'Secret links use browser-side encryption and the key in the link fragment. Secret mode does not use a separate Note password.'
          ]
        }
      ]}
    />
  )
}
