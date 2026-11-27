import { Viewer } from './Viewer'

export const metadata = {
  title: 'Private link — OneTimeView',
  description: 'A private item has been shared with you.',
  robots: { index: false, follow: false }
}

export default async function ViewPage({
  params
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <Viewer token={token} />
}
