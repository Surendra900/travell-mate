import { NavLink } from 'react-router-dom'

export default function Footer({ onOpenPrivacy, onOpenFeedback, onOpenContact }) {
  return (
    <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant mt-auto text-light-on-surface-variant text-xs" data-testid="app-footer">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-sm bg-light-primary text-light-on-primary flex items-center justify-center font-display font-bold text-xs">TM</span>
            <span className="font-display font-bold text-[15px] text-light-on-surface tracking-tight">TravelMate</span>
          </div>
          <p className="text-[12px] text-light-on-surface-variant leading-relaxed max-w-sm">
            Multimodal transit recovery engine for Indian Railways disruptions, Tatkal countdown assistance, and offline digital travel passes.
          </p>
          <p className="text-[11px] text-light-outline pt-1">
            © {new Date().getFullYear()} TravelMate. Built for Indian transit route recovery.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="font-semibold text-light-on-surface uppercase tracking-wider text-[11px] mb-1">Compliance & Legal</p>
          <NavLink to="/privacy" data-testid="footer-privacy-link" className="hover:text-light-primary transition-colors py-1">
            Privacy Policy (DPDP)
          </NavLink>
          <NavLink to="/terms" data-testid="footer-terms-link" className="hover:text-light-primary transition-colors py-1">
            Terms of Service
          </NavLink>
          <NavLink to="/disclaimer" data-testid="footer-disclaimer-link" className="hover:text-light-primary transition-colors py-1">
            Statutory Disclaimers
          </NavLink>
          <NavLink to="/cookies" data-testid="footer-cookies-link" className="hover:text-light-primary transition-colors py-1">
            Cookie & Storage Policy
          </NavLink>
          <button
            type="button"
            data-testid="footer-dpdp-modal-btn"
            className="text-left cursor-pointer hover:underline text-[11px] text-light-outline hover:text-light-primary py-1"
            onClick={onOpenPrivacy}
          >
            Manage DPDP Consent
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="font-semibold text-light-on-surface uppercase tracking-wider text-[11px] mb-1">Resources & Support</p>
          <NavLink to="/safety" className="hover:text-light-primary transition-colors py-1">
            Passes & Safety Hub
          </NavLink>
          <NavLink to="/planner?mode=tatkal" className="hover:text-light-primary transition-colors py-1">
            Tatkal Desk
          </NavLink>
          <button
            type="button"
            data-testid="footer-feedback-btn"
            className="text-left cursor-pointer hover:underline text-light-primary font-semibold py-1"
            onClick={onOpenFeedback}
          >
            Give Feedback
          </button>
          <button
            type="button"
            data-testid="footer-contact-btn"
            className="text-left cursor-pointer hover:underline text-light-primary font-semibold py-1"
            onClick={onOpenContact}
          >
            Contact Us
          </button>
        </div>
      </div>

      <div className="border-t border-light-outline-variant/60 py-4 bg-light-surface-container-low text-center text-[11px] text-light-on-surface-variant px-4">
        <p>Timetable data: Indian Railways community snapshot &amp; live provider feeds. Tickets are finalized directly on official operator portals.</p>
      </div>
    </footer>
  )
}
