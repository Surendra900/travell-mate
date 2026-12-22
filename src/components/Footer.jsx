import { NavLink } from 'react-router-dom'

export default function Footer({ onOpenPrivacy, onOpenFeedback, onOpenContact }) {
  return (
    <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant pt-gutter-xl pb-28 md:pb-24 text-light-on-surface-variant text-body-md tv:text-body-lg" data-testid="app-footer">
      <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto px-gutter-md md:px-page-margin">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg tv:gap-gutter-xl pb-gutter-lg border-b border-light-outline-variant">
          <div className="flex flex-col gap-gutter-sm">
            <div className="inline-flex items-center gap-gutter-sm">
              <span className="inline-flex items-center justify-center w-8 h-8 tv:w-10 tv:h-10 rounded-DEFAULT bg-light-primary text-light-on-primary font-headline text-label-md tv:text-label-lg">
                TM
              </span>
              <span className="font-headline text-title-md tv:text-headline-md text-light-on-surface">
                TravelMate
              </span>
            </div>
            <p className="text-body-md tv:text-body-lg text-light-on-surface-variant max-w-xs leading-relaxed">
              Multimodal transit recovery engine for Indian Railways disruptions, Tatkal countdown assistance, and offline digital travel passes.
            </p>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-label text-label-md tv:text-label-lg text-light-on-surface uppercase mb-gutter-xs">
              Compliance &amp; Legal
            </h3>
            <NavLink to="/privacy" data-testid="footer-privacy-link" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Privacy Policy (DPDP)
            </NavLink>
            <NavLink to="/terms" data-testid="footer-terms-link" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Terms of Service
            </NavLink>
            <NavLink to="/disclaimer" data-testid="footer-disclaimer-link" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Statutory Disclaimers
            </NavLink>
            <NavLink to="/cookies" data-testid="footer-cookies-link" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Cookie &amp; Storage Policy
            </NavLink>
            <button
              type="button"
              data-testid="footer-dpdp-modal-btn"
              className="text-left cursor-pointer hover:underline text-label-md text-light-on-surface-variant hover:text-light-primary py-1 min-h-[36px]"
              onClick={onOpenPrivacy}
            >
              Manage DPDP Consent
            </button>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h3 className="font-label text-label-md tv:text-label-lg text-light-on-surface uppercase mb-gutter-xs">
              Resources &amp; Support
            </h3>
            <NavLink to="/safety" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Passes &amp; Safety Hub
            </NavLink>
            <NavLink to="/planner?mode=tatkal" className="text-body-md tv:text-body-lg text-light-on-surface-variant hover:text-light-primary transition-colors py-1 min-h-[36px] flex items-center">
              Tatkal Desk
            </NavLink>
            <button
              type="button"
              data-testid="footer-feedback-btn"
              className="text-left cursor-pointer hover:underline text-light-primary font-semibold py-1 min-h-[36px]"
              onClick={onOpenFeedback}
            >
              Give Feedback
            </button>
            <button
              type="button"
              data-testid="footer-contact-btn"
              className="text-left cursor-pointer hover:underline text-light-primary font-semibold py-1 min-h-[36px]"
              onClick={onOpenContact}
            >
              Contact Us
            </button>
          </div>
        </div>

        <div className="pt-gutter-md flex flex-col sm:flex-row items-center justify-between gap-gutter-sm text-label-md text-light-on-surface-variant">
          <span>© {new Date().getFullYear()} TravelMate. Built for Indian transit route recovery.</span>
          <span>Tickets are finalized directly on official operator portals.</span>
        </div>
      </div>
    </footer>
  )
}
