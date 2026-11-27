import { Manager } from './Manager'

export const metadata = {
  title: 'Manage private link — OneTimeView',
  description: 'Manage access to your private link.',
  robots: { index: false, follow: false }
}

export default async function ManagePage({
  params
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <Manager token={token} />
}
