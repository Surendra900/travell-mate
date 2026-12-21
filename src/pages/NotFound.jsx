import { Link } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Search, ShieldAlert, Compass } from 'lucide-react'
import { usePageMetadata } from '../hooks/usePageMetadata'

export default function NotFound() {
  usePageMetadata({
    title: 'Page Not Found (404) | TravelMate',
    description: 'The requested route does not exist. Navigate back to TravelMate home or search for transit routes.'
  })

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8 text-center text-light-on-surface" data-testid="not-found-page">
      <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-8 sm:p-12 shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-md bg-warning-container border border-warning/30 text-warning mb-6">
          <AlertCircle size={28} />
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-low px-3 py-1 text-xs font-bold uppercase tracking-wider text-light-on-surface-variant">
          HTTP 404
        </span>

        <h1 className="mt-4 font-display text-2xl sm:text-3xl font-bold tracking-tight text-light-on-surface">
          Page not found
        </h1>

        <p className="mt-3 text-sm text-light-on-surface-variant max-w-md mx-auto leading-relaxed">
          The destination or URL you requested does not exist on TravelMate. It may have been moved or entered incorrectly.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-sm bg-light-primary hover:bg-light-primary-container text-light-on-primary px-5 py-2.5 text-sm font-bold shadow-xs transition"
          >
            <ArrowLeft size={16} /> Back to TravelMate Home
          </Link>

          <Link
            to="/planner"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-light-outline-variant hover:border-light-primary bg-light-surface-container-lowest hover:bg-light-surface-container-low text-light-on-surface px-5 py-2.5 text-sm font-bold shadow-xs transition"
          >
            <Search size={16} /> Open Route Finder
          </Link>

          <Link
            to="/safety"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-light-outline-variant hover:border-light-error/50 bg-light-surface-container-lowest hover:bg-light-error-container/40 text-light-on-surface hover:text-light-error px-5 py-2.5 text-sm font-bold shadow-xs transition"
          >
            <ShieldAlert size={16} /> Passes &amp; Safety Hub
          </Link>
        </div>
      </div>
    </div>
  )
}
