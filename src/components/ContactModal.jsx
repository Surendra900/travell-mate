import { useState } from 'react'
import { Mail, Send, X, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus.js'

export default function ContactModal({ open, onClose, toast }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [companyFax, setCompanyFax] = useState('') // Honeypot
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const dialogRef = useDialogFocus({ isOpen: open, onClose })

  if (!open) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
          company_fax: companyFax // honeypot
        })
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        throw new Error(data.message || `Submission failed with status ${res.status}`)
      }

      setSubmitted(true)
      toast?.('Message sent successfully. Our support team will get back to you.')
      setTimeout(() => {
        setSubmitted(false)
        setName('')
        setEmail('')
        setSubject('')
        setMessage('')
        onClose()
      }, 2000)
    } catch (err) {
      setError(err.message || 'Unable to submit your inquiry. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
      data-testid="contact-modal"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
    >
      <div className="relative w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg border border-gray-300 bg-white p-5 text-gray-900 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close contact modal"
          data-testid="contact-close-btn"
          className="absolute right-4 top-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
        >
          <X size={20} />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#15803D] text-white">
            <Mail size={18} />
          </div>
          <div>
            <h2 id="contact-modal-title" className="text-base font-bold text-gray-900">
              Contact TravelMate Support
            </h2>
            <p className="text-xs text-gray-500">
              Need assistance with Indian route disruptions or have an inquiry? Reach out below.
            </p>
          </div>
        </div>

        {submitted ? (
          <div className="mt-6 py-6 text-center" role="status" aria-live="polite" data-testid="contact-success-state">
            <CheckCircle2 size={42} className="mx-auto text-[#166534]" />
            <h3 className="mt-2.5 text-base font-bold text-gray-900">Message Dispatched</h3>
            <p className="mt-1 text-xs text-gray-600">Thank you. Your message has reached our support operations.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 text-xs text-red-800" role="alert">
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Invisible honeypot field for bot spam trap */}
            <div style={{ display: 'none' }} aria-hidden="true">
              <label htmlFor="company-fax-input">Leave this field blank</label>
              <input
                id="company-fax-input"
                type="text"
                name="company_fax"
                tabIndex="-1"
                autoComplete="off"
                value={companyFax}
                onChange={(e) => setCompanyFax(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="contact-name" className="block text-xs font-semibold text-gray-700 mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                id="contact-name"
                type="text"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Suresh Kumar"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm sm:text-xs text-gray-900 placeholder-gray-400 focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D] outline-none min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="contact-email" className="block text-xs font-semibold text-gray-700 mb-1">
                Email Address <span className="text-red-500">*</span>
              </label>
              <input
                id="contact-email"
                type="email"
                required
                maxLength={100}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="suresh@travelmate.in"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm sm:text-xs text-gray-900 placeholder-gray-400 focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D] outline-none min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="contact-subject" className="block text-xs font-semibold text-gray-700 mb-1">
                Subject <span className="text-red-500">*</span>
              </label>
              <input
                id="contact-subject"
                type="text"
                required
                maxLength={200}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Inquiry regarding corridor transfer buffer"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm sm:text-xs text-gray-900 placeholder-gray-400 focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D] outline-none min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="contact-message" className="block text-xs font-semibold text-gray-700 mb-1">
                Message <span className="text-red-500">*</span>
              </label>
              <textarea
                id="contact-message"
                rows={4}
                required
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Please describe your question or issue in detail..."
                className="w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm sm:text-xs text-gray-900 placeholder-gray-400 focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D] outline-none"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 pt-2 border-t border-gray-200">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                data-testid="submit-contact-btn"
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] px-5 py-2 text-xs font-bold text-white transition disabled:opacity-50 shadow-xs"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    <span>Send Inquiry</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
