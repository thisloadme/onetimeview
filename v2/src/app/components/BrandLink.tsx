import Image from 'next/image'
import Link from 'next/link'

export function BrandLink({
  className = 'wordmark',
  label = 'OneTimeView home'
}: {
  className?: string
  label?: string
}) {
  return (
    <Link className={className} href="/" aria-label={label}>
      <Image
        className="brand-mark"
        src="/brand/logo.png"
        alt=""
        width={40}
        height={40}
        priority
      />
      <span>OneTimeView</span>
    </Link>
  )
}
