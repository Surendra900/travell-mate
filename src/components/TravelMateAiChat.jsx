import { Fragment, useState, useRef, useEffect } from 'react'
import { tokenizeFormattedLines } from '../utils/chatFormatter'
import { Sparkles, X, Send, Bot, User, RotateCcw, ChevronDown, Check, ArrowRight, ShieldCheck, Users } from 'lucide-react'
import {
  parsePassengerCommand,
  parseQuickActions,
  generateSmartAiReply
} from '../utils/aiAssistantEngine'

const SUGGESTED_QUESTIONS = [
  'How do I book a ticket on this website?',
  'Add passenger Surendra 28 M Lower',
  'What are Tatkal booking timings?',
  'Check PNR status'
]

const INITIAL_MESSAGE = {
  id: 'init-1',
  role: 'assistant',
  content: `👋 Hi! I’m **TravelMate AI**, your dedicated travel concierge for this website.

I can guide you step-by-step through:
• Booking trains, flights, buses, and smart combinations
• Checking Tatkal countdown timers and rules
• PNR confirmation probabilities
• Offline boarding passes and emergency safety

How can I help you today? Tap a suggestion below or type your question.`
}

export default function TravelMateAiChat({ onApplyPlan, toast }) {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState([INITIAL_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)
  const launcherRef = useRef(null)

  // Scroll to bottom when messages change
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isOpen, loading])

  // Focus input when opened, focus launcher when closed
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150)
    } else {
      launcherRef.current?.focus()
    }
  }, [isOpen])

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  async function handleSendMessage(textToSend) {
    const query = String(textToSend || input).trim()
    if (!query || loading) return

    const userMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: query
    }

    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setLoading(true)

    // Retrieve saved passengers from device storage
    let savedPassengers = []
    try {
      const parsed = JSON.parse(localStorage.getItem('travelmate-tatkal-master-list'))
      if (Array.isArray(parsed) && parsed.length) savedPassengers = parsed
    } catch {}

    // Build history for backend (last 6 messages)
    const history = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content
    }))

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history,
          passengers: savedPassengers
        })
      })

      const data = await res.json()
      if (data.ok && data.reply) {
        const assistantMessage = {
          id: `asst-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          planPatch: data.planPatch || null,
          applyPlan: Boolean(data.applyPlan)
        }

        setMessages((prev) => [...prev, assistantMessage])

        // 1. Sync passenger master list to device localStorage
        if (Array.isArray(data.passengers) && data.passengers.length) {
          try {
            localStorage.setItem('travelmate-tatkal-master-list', JSON.stringify(data.passengers))
            window.dispatchEvent(new CustomEvent('travelmate:passengers-updated', { detail: { passengers: data.passengers } }))
          } catch {}
        }

        // 2. Apply plan changes (From, To, Date, Mode, Passengers)
        if (data.applyPlan && data.planPatch) {
          onApplyPlan?.(data.planPatch)
          if (data.planPatch.from && data.planPatch.to) {
            toast?.(`Route updated: ${data.planPatch.from} to ${data.planPatch.to}`)
          } else if (data.planPatch.passengers) {
            toast?.(`Updated travellers: ${data.planPatch.passengers}`)
          }
        }

        // 3. Quick Action handlers
        if (data.planPatch?.searchNow) {
          window.dispatchEvent(new CustomEvent('travelmate:trigger-search', { detail: data.planPatch }))
        }
        if (data.planPatch?.action === 'open_tatkal') {
          const tatkalBtn = document.querySelector('[data-testid="open-tatkal-desk-btn"]')
          tatkalBtn?.click?.()
        }
        if (data.planPatch?.action === 'open_pnr') {
          const pnrBtn = document.querySelector('[data-testid="check-pnr-button"]')
          pnrBtn?.click?.()
        }
        if (data.planPatch?.action === 'open_passes') {
          const passBtn = document.querySelector('[data-testid="nav-passes-btn"]')
          passBtn?.click?.()
        }
      } else {
        throw new Error(data.message || 'API responded with error')
      }
    } catch (err) {
      const errorClass = err?.errorClass || 'API_UNAVAILABLE'
      // Visible Local Rule-Based Fallback (Master Rule 3.2: never silent)
      const localPassenger = parsePassengerCommand(query, savedPassengers)
      const localAction = parseQuickActions(query)
      const localReply = generateSmartAiReply({
        message: query,
        currentPlan: {},
        passengerResult: localPassenger,
        quickAction: localAction
      })

      if (localPassenger.isPassengerAction && Array.isArray(localPassenger.passengers)) {
        try {
          localStorage.setItem('travelmate-tatkal-master-list', JSON.stringify(localPassenger.passengers))
          window.dispatchEvent(new CustomEvent('travelmate:passengers-updated', { detail: { passengers: localPassenger.passengers } }))
        } catch {}
      }

      const patch = {
        ...(localPassenger.isPassengerAction ? { passengers: localPassenger.count } : {}),
        ...(localAction.searchNow ? { searchNow: true } : {}),
        ...(localAction.action ? { action: localAction.action } : {})
      }

      if (Object.keys(patch).length) {
        onApplyPlan?.(patch)
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          role: 'assistant',
          content: localReply,
          provider: 'Local Rule Engine (Fallback)',
          source: 'LOCAL_FALLBACK',
          errorClass,
          fetchedAt: new Date().toISOString(),
          planPatch: patch,
          applyPlan: Object.keys(patch).length > 0
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  function handleClearChat() {
    setMessages([INITIAL_MESSAGE])
  }

  // Format simple markdown bold and bullet points safely
  function renderFormattedContent(content) {
    return tokenizeFormattedLines(content).map((lineObj, idx) => (
      <p
        key={idx}
        className={`leading-relaxed ${idx > 0 ? 'mt-1.5' : ''} ${lineObj.isBullet ? 'pl-3 relative before:content-["•"] before:absolute before:left-0 before:text-[#15803D]' : ''} ${lineObj.isNumber ? 'font-medium text-gray-900' : ''}`}
      >
        {lineObj.segments.map((seg, sIdx) => {
          if (seg.kind === 'bold') return <strong key={sIdx}>{seg.text}</strong>
          if (seg.kind === 'code') {
            return (
              <code key={sIdx} className="bg-gray-100 text-gray-800 px-1 py-0.5 rounded text-[11px]">
                {seg.text}
              </code>
            )
          }
          return <Fragment key={sIdx}>{seg.text}</Fragment>
        })}
      </p>
    ))
  }

  return (
    <>
      {/* Floating Launcher Button */}
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="fixed assistant-launcher inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container text-light-on-primary shadow-lg hover:shadow-xl transition-all duration-state-change cursor-pointer font-semibold text-xs sm:text-[13px] z-[75] focus:outline-none focus:ring-2 focus:ring-light-primary focus:ring-offset-2 select-none"
        aria-label="Open TravelMate AI Assistant"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        data-testid="travelmate-ai-chat-launcher"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
        </span>
        <Sparkles size={16} aria-hidden="true" />
        <span className="font-semibold tracking-wide">TravelMate AI</span>
      </button>

      {/* Floating Chat Modal / Drawer */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="TravelMate AI Chat Window"
          className="fixed bottom-0 sm:bottom-28 right-0 sm:right-6 w-full sm:w-[400px] h-[85dvh] sm:h-[550px] max-h-[640px] bg-light-surface-container-lowest rounded-t-xl sm:rounded-lg shadow-2xl border border-light-outline-variant flex flex-col z-[85] animate-in slide-in-from-bottom-4 duration-200"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-light-primary text-light-on-primary rounded-t-xl sm:rounded-t-lg shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center font-bold text-white shrink-0">
                <Bot size={18} />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="font-display font-bold text-[14px] leading-tight">TravelMate AI</h2>
                  <span className="px-1.5 py-0.2 rounded-full bg-light-on-secondary-container/40 text-[10px] font-semibold text-light-secondary-container uppercase tracking-wider">
                    Online
                  </span>
                </div>
                <p className="text-[11px] text-light-secondary-container/90 leading-tight">
                  Instant help with booking &amp; routes
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClearChat}
                title="Clear conversation"
                aria-label="Clear chat history"
                className="p-1.5 rounded-sm text-light-secondary-container hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close TravelMate AI chat"
                className="p-1.5 rounded-sm text-light-secondary-container hover:text-white hover:bg-white/10 transition cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Messages Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-light-surface text-[13px]">
            {messages.map((m) => {
              const isUser = m.role === 'user'
              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-2 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${isUser ? 'bg-gray-800 text-white' : 'bg-[#EDF7F0] text-[#15803D] border border-[#C6E8D1]'}`}
                  >
                    {isUser ? <User size={13} /> : <Bot size={13} />}
                  </div>

                  <div
                    className={`max-w-[85%] rounded-lg p-3 text-[13px] shadow-2xs ${
                      isUser
                        ? 'bg-[#15803D] text-white rounded-tr-none'
                        : 'bg-white text-gray-800 border border-gray-200 rounded-tl-none'
                    }`}
                  >
                    {isUser ? (
                      <p className="leading-relaxed whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <>
                        {renderFormattedContent(m.content)}
                        {(m.provider || m.errorClass || m.fetchedAt) && (
                          <div className="mt-2 pt-1.5 border-t border-gray-100 flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                            {m.provider && <span className="font-semibold text-gray-700">{m.provider}</span>}
                            {m.source && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">{m.source}</span>}
                            {m.errorClass && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-mono">{m.errorClass}</span>}
                            {m.fetchedAt && <span>· {new Date(m.fetchedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST</span>}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}

            {/* Loading Indicator */}
            {loading && (
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-full bg-[#EDF7F0] text-[#15803D] border border-[#C6E8D1] flex items-center justify-center shrink-0 text-xs">
                  <Bot size={13} />
                </div>
                <div className="bg-white border border-gray-200 rounded-lg rounded-tl-none p-3 shadow-2xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#15803D] animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-2 h-2 rounded-full bg-[#15803D] animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-2 h-2 rounded-full bg-[#15803D] animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggestion Chips */}
          <div className="px-3 py-2 bg-white border-t border-gray-100 flex items-center gap-1.5 overflow-x-auto scrollbar-hide shrink-0">
            {SUGGESTED_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSendMessage(q)}
                className="shrink-0 px-2.5 py-1 rounded-full border border-gray-200 bg-gray-50 hover:bg-[#EDF7F0] hover:border-[#15803D] text-[11px] font-medium text-gray-700 hover:text-[#15803D] transition cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Form */}
          <div className="p-3 bg-white border-t border-gray-200 rounded-b-xl shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSendMessage()
              }}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-gray-50/70 p-1 focus-within:bg-white focus-within:border-[#15803D] focus-within:ring-1 focus-within:ring-[#15803D] transition"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask e.g. 'How do I book a ticket?'"
                data-testid="travelmate-ai-input"
                disabled={loading}
                className="w-full bg-transparent px-2.5 py-1.5 text-[13px] text-gray-900 placeholder:text-gray-400 outline-none font-medium min-h-[38px]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                data-testid="travelmate-ai-send"
                aria-label="Send message to TravelMate AI"
                className="p-2 rounded bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white transition shrink-0 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
              >
                <Send size={15} />
              </button>
            </form>

            <div className="mt-1.5 flex items-center justify-between text-[10px] text-gray-400 px-1">
              <span className="flex items-center gap-1">
                <ShieldCheck size={11} className="text-[#15803D]" />
                Official partner booking disclosure
              </span>
              <span>ESC to close</span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
