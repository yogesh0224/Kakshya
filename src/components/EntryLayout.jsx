import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'
import '../pages/EntryForms.css'

export default function EntryLayout({ title, board = false, children }) {
  return (
    <main className="entry-page bg-canvas text-ink">
      <div className="entry-wrap">
        <header>
          {board ? <BrandMark /> : (
            <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-lg">
              <BrandMark />
            </Link>
          )}
        </header>
        <section className="entry-card border border-line bg-surface" aria-labelledby="entry-title">
          <h1 id="entry-title">{title}</h1>
          {children}
        </section>
      </div>
    </main>
  )
}
