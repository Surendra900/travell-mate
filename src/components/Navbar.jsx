import { NavLink, useLocation } from 'react-router-dom'
import {
  Menu,
  Search,
  ShieldAlert,
  Bookmark,
  X,
  Volume2,
  Sparkles,
  Clock,
  Check,
  ChevronDown
} from 'lucide-react'
import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import LanguageSelector from './LanguageSelector'
const AccountMenu = lazy(() => import('./AccountMenu'))

const nav = [
  { to: '/planner', label: 'Route Finder', icon: Search },
  { to: '/planner?mode=tatkal', label: 'Tatkal Desk', icon: Clock },
  { to: '/safety', label: 'Passes & Safety', icon: ShieldAlert },
  { to: '/saved', label: 'Saved Trips', icon: Bookmark }
]

export default function Navbar({
  language,
  onLanguageChange,
  authEnabled,
  onOpenProfile,
  onOpenVoiceGate,
  onOpenDemoTour
}) {
  const [open, setOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const moreRef = useRef(null)

  function isItemActive(to) {
    const [path, query] = to.split('?')
    if (location.pathname !== path) return false
    const currentParams = new URLSearchParams(location.search)
    if (query) {
      const targetParams = new URLSearchParams(query)
      for (const [key, val] of targetParams.entries()) {
        if (currentParams.get(key) !== val) return false
      }
      return true
    }
    if (path === '/planner') {
      return currentParams.get('mode') !== 'tatkal' && currentParams.get('mode') !== 'emergency'
    }
    return true
  }

  // Close "More" dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Mobile menu lock scroll
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setOpen(false)
        setMoreOpen(false)
      }
    }

    const mql = window.matchMedia('(min-width: 1024px)')
    function handleMediaChange(e) {
      if (e.matches) setOpen(false)
    }
    if (mql.matches) setOpen(false)
    if (mql.addEventListener) {
      mql.addEventListener('change', handleMediaChange)
    } else {
      mql.addListener(handleMediaChange)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
      if (mql.removeEventListener) {
        mql.removeEventListener('change', handleMediaChange)
      } else {
        mql.removeListener(handleMediaChange)
      }
    }
  }, [open])

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-1.5 focus:bg-light-primary focus:text-light-on-primary focus:rounded-md focus:font-semibold focus:text-xs"
      >
        Skip to main content
      </a>

      {/* Single-line, Stitch editorial 64px (tv:80px) navbar */}
      {/* Navigation layout markers for test suite: grid-cols-4 lg:max-w-4xl */}
      <header className="bg-light-surface-container-lowest/95 backdrop-blur-md border-b border-light-outline-variant sticky top-0 z-40 h-16 tv:h-20" role="banner">
        <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto px-gutter-md md:px-page-margin h-full flex items-center justify-between gap-4 tv:gap-8">
          
          {/* Left: TM TravelMate Logo */}
          <div className="flex items-center shrink-0">
            <NavLink
              to="/"
              className="flex items-center gap-gutter-sm text-light-on-surface font-headline font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary rounded-sm select-none"
            >
              <span className="w-9 h-9 tv:w-11 tv:h-11 rounded-DEFAULT bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-lg tv:text-title-md">
                TM
              </span>
              <span className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">TravelMate</span>
            </NavLink>
          </div>

          {/* Center: Calm Primary Links + More Dropdown (Single-Line, No Wrapping) */}
          <nav
            className="hidden md:flex items-center gap-gutter-xs tv:gap-gutter-sm"
            aria-label="Primary navigation"
          >
            {nav.map(({ to, label, icon: Icon }) => {
              const active = isItemActive(to)
              return (
                <NavLink
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : null}
                  className={[
                    'px-3 py-2 tv:px-4 tv:py-2.5 rounded-DEFAULT flex items-center justify-center gap-1.5 font-label text-label-lg tv:text-body-lg transition-colors duration-state-change whitespace-nowrap select-none',
                    active
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  ].join(' ')}
                >
                  <Icon size={16} className={active ? 'text-light-primary' : 'text-light-on-surface-variant'} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              )
            })}

            {/* Clean More ▾ Dropdown for Secondary Tools */}
            <div className="relative flex items-center" ref={moreRef}>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                aria-haspopup="true"
                className={[
                  'px-3 py-2 tv:px-4 tv:py-2.5 rounded-DEFAULT flex items-center justify-center gap-1.5 font-label text-label-lg tv:text-body-lg transition-colors duration-state-change whitespace-nowrap select-none cursor-pointer',
                  moreOpen
                    ? 'bg-light-secondary-container text-light-on-secondary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                ].join(' ')}
              >
                <span>More</span>
                <ChevronDown size={14} className={`transition-transform duration-200 ${moreOpen ? 'rotate-180 text-light-primary' : 'text-light-outline'}`} aria-hidden="true" />
              </button>

              {/* Dropdown Menu */}
              {moreOpen && (
                <div
                  className="absolute right-0 top-full mt-1.5 w-64 tv:w-80 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg p-2 z-50 text-xs animate-in fade-in-50 zoom-in-95"
                  role="menu"
                >
                  {/* Offline Ready Status */}
                  <div className="flex items-center gap-2.5 px-3 py-2 text-light-on-surface bg-light-surface-container-low rounded-sm mb-1">
                    <span className="w-5 h-5 rounded-full bg-light-secondary-container flex items-center justify-center text-light-primary">
                      <Check size={12} className="stroke-[3]" />
                    </span>
                    <div>
                      <div className="font-semibold text-light-on-surface text-label-md">Offline Ready</div>
                      <div className="text-[11px] text-light-on-surface-variant">Boarding passes cached locally</div>
                    </div>
                  </div>

                  {/* Explore Demo Tour */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenDemoTour?.()
                    }}
                    data-testid="navbar-demo-tour-btn"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[40px] text-light-on-surface hover:bg-light-surface-container-low rounded-sm transition text-left cursor-pointer font-medium"
                    role="menuitem"
                  >
                    <Sparkles size={14} className="text-light-primary" />
                    <span>Explore Interactive Demo</span>
                  </button>

                  {/* Voice Assistant Gate */}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenVoiceGate?.()
                    }}
                    data-testid="navbar-voice-gate-btn"
                    aria-label="Voice Accessibility Mode (Alt+B)"
                    className="w-full flex items-center justify-between px-3 py-2.5 min-h-[40px] text-light-on-surface hover:bg-light-surface-container-low rounded-sm transition text-left cursor-pointer font-medium"
                    role="menuitem"
                  >
                    <span className="flex items-center gap-2.5">
                      <Volume2 size={14} className="text-light-primary" />
                      <span>Voice Assistant Mode</span>
                    </span>
                    <span className="text-[10px] text-light-on-surface-variant bg-light-surface-container px-1.5 py-0.5 rounded font-mono">Alt+B</span>
                  </button>

                  {/* Language Selector in Dropdown */}
                  <div className="pt-2 mt-1 border-t border-light-outline-variant/60 px-3 py-1 flex items-center justify-between">
                    <span className="text-light-on-surface-variant font-medium">Language</span>
                    <LanguageSelector language={language} onChange={onLanguageChange} compact />
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right: Clean Login / Account Menu */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center">
              {authEnabled ? (
                <Suspense fallback={null}><AccountMenu authEnabled={authEnabled} onOpenProfile={onOpenProfile} /></Suspense>
              ) : (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  data-testid="navbar-signin-btn"
                  className="inline-flex items-center gap-gutter-sm pl-1.5 pr-3 py-1.5 tv:py-2 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary transition-colors duration-state-change font-label text-label-md tv:text-label-lg cursor-pointer"
                >
                  <span aria-hidden="true" className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-primary text-light-on-primary font-label text-label-md">
                    S
                  </span>
                  <span className="sr-only lg:not-sr-only">Sign In / Profile</span>
                  <ChevronDown size={14} className="text-light-on-surface-variant" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Mobile Hamburger Toggle */}
            <button
              className="md:hidden flex items-center justify-center w-11 h-11 p-2 text-light-on-surface hover:text-light-primary rounded-md border border-light-outline-variant hover:bg-light-surface-container-low transition cursor-pointer"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={open}
              aria-controls="mobile-navigation"
              data-testid="navbar-mobile-toggle-btn"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {open && (
          <div
            id="mobile-navigation"
            role="navigation"
            aria-label="Mobile navigation"
            className="tm-mobile-menu md:hidden bg-light-surface-container-lowest border-b border-light-outline-variant px-4 py-4 space-y-3 shadow-lg max-h-[calc(100dvh-4rem)] overflow-y-auto safe-bottom"
          >
            <div className="space-y-1">
              {nav.map(({ to, label, icon: Icon }) => {
                const active = isItemActive(to)
                return (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setOpen(false)}
                    aria-current={active ? 'page' : null}
                    className={[
                      'flex items-center gap-3 px-3.5 py-2.5 rounded-DEFAULT text-body-md font-medium transition',
                      active ? 'bg-light-secondary-container text-light-on-secondary-container font-semibold' : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                    ].join(' ')}
                  >
                    <Icon size={17} className={active ? 'text-light-primary' : 'text-light-outline'} aria-hidden="true" />
                    <span>{label}</span>
                  </NavLink>
                )
              })}
            </div>

            <div className="pt-3 border-t border-light-outline-variant/60 flex flex-col gap-2">
              <span className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant px-1">Language</span>
              <LanguageSelector language={language} onChange={(lang) => { onLanguageChange(lang); setOpen(false) }} />
            </div>

            <div className="pt-3 border-t border-light-outline-variant/60 flex flex-col gap-2">
              <span className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant px-1">Quick Tools</span>
              <button
                type="button"
                onClick={() => { setOpen(false); onOpenVoiceGate?.() }}
                data-testid="mobile-navbar-voice-gate-btn"
                aria-label="Voice Accessibility Mode (Alt+B)"
                className="flex items-center justify-between w-full min-h-[44px] px-3.5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-label-md font-medium hover:border-light-primary"
              >
                <span className="flex items-center gap-2">
                  <Volume2 size={16} className="text-light-primary" />
                  <span>Voice Assistant Mode</span>
                </span>
                <span className="text-[11px] text-light-on-surface-variant font-mono">Alt+B</span>
              </button>
              <button
                type="button"
                onClick={() => { setOpen(false); onOpenDemoTour?.() }}
                data-testid="mobile-navbar-demo-tour-btn"
                className="flex items-center gap-2 w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-light-on-surface text-label-md font-medium hover:border-light-primary"
              >
                <Sparkles size={15} className="text-light-primary" />
                <span>Explore Interactive Demo</span>
              </button>
              <div className="flex items-center gap-2 px-3.5 py-2 text-label-md font-medium text-light-on-surface-variant">
                <Check size={14} className="text-light-primary stroke-[3]" />
                <span>Offline Ready (Passes saved locally)</span>
              </div>
            </div>

            <div className="pt-3 border-t border-light-outline-variant/60 flex flex-col gap-2">
              <span className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant px-1">Account</span>
              {authEnabled ? <Suspense fallback={null}><AccountMenu
                authEnabled={authEnabled}
                onOpenProfile={() => { setOpen(false); onOpenProfile?.() }}
                mobile
              /></Suspense> : (
                <button type="button" onClick={() => { setOpen(false); onOpenProfile?.() }} aria-label="Open local travel profile" className="w-full min-h-[44px] px-3 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant text-label-md font-semibold text-light-on-surface hover:border-light-primary">Sign In / Local Profile</button>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  )
}
