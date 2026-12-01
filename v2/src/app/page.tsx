import Link from 'next/link'
import { MarketingHeader } from '@/app/components/MarketingHeader'
import { BrandLink } from '@/app/components/BrandLink'

export default function HomePage() {
  return (
    <div className="page">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <MarketingHeader home />
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div>
            <h1 id="hero-title">
              Share it.
              <br />
              Control it.
            </h1>
            <p className="intro">
              Create a private link with a view limit and expiration. No account
              needed to get started.
            </p>
            <div className="actions">
              <a className="button" href="/new">
                Create a private link
              </a>
              <a className="text-link" href="#how-it-works">
                How it works
              </a>
            </div>
          </div>
          <aside className="sample" aria-label="Example link access settings">
            <div className="sample-top">
              <span>Example private link</span>
              <span className="sample-status">
                <span className="sample-dot" aria-hidden="true" />
                Active
              </span>
            </div>
            <h2>Project handoff</h2>
            <p>Share a note for the next person on the project.</p>
            <dl className="sample-policy access-summary">
              <div>
                <dt>Views available</dt>
                <dd>
                  <span>3</span> views
                  <span className="sample-views" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </dd>
              </div>
              <div>
                <dt>Expires in</dt>
                <dd>
                  <span>24</span> hours
                </dd>
              </div>
            </dl>
          </aside>
        </section>
        <section
          className="steps"
          id="how-it-works"
          aria-label="How private links work"
        >
          <div className="steps-inner">
            <p className="step">
              <strong>Create</strong>
              <span>Write a note or prepare a secret.</span>
            </p>
            <p className="step">
              <strong>Set rules</strong>
              <span>Choose when access ends.</span>
            </p>
            <p className="step">
              <strong>Share</strong>
              <span>Send the link to its recipient.</span>
            </p>
          </div>
        </section>
        <section
          className="marketing-details"
          aria-labelledby="use-cases-title"
        >
          <header>
            <p className="eyebrow">Use cases</p>
            <h2 id="use-cases-title">When a private link helps</h2>
          </header>
          <div className="detail-columns">
            <article>
              <h3>For developers</h3>
              <p>
                Share a temporary code sample or configuration note with a view
                limit and expiry.
              </p>
            </article>
            <article>
              <h3>For independent work</h3>
              <p>
                Send a client note or project detail through a link that can be
                revoked.
              </p>
            </article>
            <article>
              <h3>For project handoffs</h3>
              <p>
                Pass a short handoff note without turning it into a permanent
                public page.
              </p>
            </article>
          </div>
        </section>
        <section
          className="marketing-details security-details"
          aria-labelledby="security-title"
        >
          <div>
            <p className="eyebrow">Know the limits</p>
            <h2 id="security-title">What link controls protect</h2>
          </div>
          <div>
            <p>
              Notes use transport security and managed encryption at rest. They
              are not end-to-end encrypted.
            </p>
            <p>
              Secret mode encrypts in your browser. Its key stays in the link
              fragment, so anyone with the complete link may attempt access.
            </p>
            <p>
              Neither expiry nor revocation can recall a copy someone already
              received.
            </p>
            <Link className="text-link" href="/faq">
              Read how privacy and Secret mode work
            </Link>
          </div>
        </section>
        <section
          className="marketing-details plans-preview"
          aria-labelledby="plans-title"
        >
          <div>
            <p className="eyebrow">Plans</p>
            <h2 id="plans-title">Guest and Free account limits</h2>
          </div>
          <div>
            <p>
              Guests can create up to five shares per UTC day. A Free account
              includes 30 shares per UTC month and up to ten views per Note.
            </p>
            <p>
              Paid plans are not available yet. We will publish prices when paid
              plans are ready.
            </p>
          </div>
        </section>
        <section
          className="marketing-details faq-preview"
          aria-labelledby="faq-title"
        >
          <div>
            <p className="eyebrow">Before you share</p>
            <h2 id="faq-title">Views, expiry and copies</h2>
          </div>
          <div>
            <p>
              A reveal can use a view. A page preview does not reveal content.
            </p>
            <p>Access can end. Copies already received may remain.</p>
            <Link className="text-link" href="/faq">
              Read frequently asked questions
            </Link>
          </div>
        </section>
        <section
          className="marketing-details capability-links-section"
          aria-labelledby="capability-links-title"
        >
          <header>
            <p className="eyebrow">Explore</p>
            <h2 id="capability-links-title">
              Find the right link for your note
            </h2>
          </header>
          <nav className="capability-links" aria-label="Sharing guides">
            <Link href="/one-time-note">View-limited Notes</Link>
            <Link href="/markdown-sharing">Markdown sharing</Link>
            <Link href="/password-sharing">Password-protected Notes</Link>
            <Link href="/expiring-link">Expiring links</Link>
          </nav>
        </section>
      </main>
      <footer className="footer">
        <BrandLink />
        Control future access. Copies already received may remain.
      </footer>
    </div>
  )
}
