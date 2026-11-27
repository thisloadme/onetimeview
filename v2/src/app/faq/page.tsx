import { InformationPage } from '@/app/components/InformationPage'

export const metadata = {
  title: 'Frequently asked questions — OneTimeView',
  description: 'How OneTimeView links, views, passwords and Secret mode work.'
}

export default function FaqPage() {
  return (
    <InformationPage
      eyebrow="FAQ"
      title="Questions about private links"
      intro="Here is what a OneTimeView link can control, and what it cannot control."
      sections={[
        {
          title: 'Does opening a link use a view?',
          paragraphs: [
            'Loading the page or its preview does not reveal the content or use a view. A successful reveal can use one view. A later request from the same authorized browser session reuses that session.'
          ]
        },
        {
          title: 'Can I stop someone from copying what they see?',
          paragraphs: [
            'No. Expiry and revocation stop future access through the link. They cannot recall screenshots, downloads, or copies that someone already made.'
          ]
        },
        {
          title: 'Are Notes end-to-end encrypted?',
          paragraphs: [
            'No. Notes use transport security and managed encryption at rest. Do not treat Notes as end-to-end encrypted.'
          ]
        },
        {
          title: 'How does Secret mode work?',
          paragraphs: [
            'Your browser encrypts a Secret before it is uploaded. The decryption key is in the URL fragment and is not sent to the server. The server cannot recover a lost key. A compromised browser or frontend can still expose plaintext. This feature has not been independently audited.'
          ]
        },
        {
          title: 'Can I add a password?',
          paragraphs: [
            'Note links can require a password. Send that password to the recipient through a separate channel. Secret links use the decryption key in the complete link and do not have a separate password field.'
          ]
        },
        {
          title: 'When does access end?',
          paragraphs: [
            'A link stops granting new reveal sessions when it expires, reaches its view limit, or its owner revokes it. Existing authorized sessions have their own short expiry. Copies already received may remain.'
          ]
        },
        {
          title: 'What happens to a deleted Note?',
          paragraphs: [
            'Deletion blocks access immediately. The payload is scheduled for purge under the applicable retention window. Backups may retain data longer; actual backup retention has not been verified.'
          ]
        }
      ]}
    />
  )
}
