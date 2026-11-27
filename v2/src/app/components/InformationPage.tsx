import Link from 'next/link'
import { MarketingHeader } from './MarketingHeader'

type InformationSection = {
  title: string
  paragraphs?: string[]
  points?: string[]
}

export function InformationPage({
  eyebrow,
  title,
  intro,
  sections
}: {
  eyebrow: string
  title: string
  intro: string
  sections: InformationSection[]
}) {
  return (
    <div className="page">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <MarketingHeader />
      <main id="main" className="information-page">
        <header className="information-heading">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="intro">{intro}</p>
        </header>
        <div className="information-sections">
          {sections.map((section) => (
            <section className="information-section" key={section.title}>
              <h2>{section.title}</h2>
              <div>
                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.points && (
                  <ul>
                    {section.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </div>
        <p className="information-cta">
          <Link className="button" href="/new">
            Create a private link
          </Link>
        </p>
      </main>
      <footer className="footer">
        <span>Copies already received may remain after access ends.</span>
        <Link href="/faq">Read the FAQ</Link>
      </footer>
    </div>
  )
}
