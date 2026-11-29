import { useState } from 'react'
import { Sparkles, ArrowRight, Check, X, LoaderCircle, Mic } from 'lucide-react'

export default function NaturalLanguageQueryInput({ onApplyPlan, toast }) {
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [parsedData, setParsedData] = useState(null)
  const [assistantReply, setAssistantReply] = useState('')
  const [isListening, setIsListening] = useState(false)

  async function executeParse(queryText) {
    const text = String(queryText || '').trim()
    if (!text) return

    setLoading(true)
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'parse_query',
          query: text
        })
      })

      const data = await res.json()
      if (data.ok && data.data) {
        setParsedData(data.data)
        setAssistantReply('')
        // Automatically fill search form boxes immediately
        onApplyPlan?.({
          from: data.data.origin,
          to: data.data.destination,
          ...(data.data.date ? { date: data.data.date } : {}),
          ...(data.data.modePreferences && data.data.modePreferences !== 'Any' ? { transportMode: data.data.modePreferences } : {}),
          ...(data.data.passengers ? { passengers: data.data.passengers } : {}),
          ...(data.data.budget ? { budget: data.data.budget } : {})
        })
        toast?.(`Auto-filled: ${data.data.origin} to ${data.data.destination}`)
      } else if (data.ok && data.reply) {
        setAssistantReply(data.reply)
        setParsedData(null)
      } else {
        setAssistantReply("I couldn't quite extract a complete route. Try typing something like 'Train from Delhi to Bengaluru tomorrow' or ask 'How do I book a ticket?'")
        setParsedData(null)
      }
    } catch (err) {
      console.warn('AI query parse error, falling back to form:', err)
      setAssistantReply("I am ready to help you plan your journey. Try typing 'Train from Delhi to Patna tomorrow' or use the search boxes below.")
    } finally {
      setLoading(false)
    }
  }

  async function handleParse(e) {
    e?.preventDefault()
    if (!query.trim()) return
    executeParse(query)
  }

  function handleApply() {
    if (!parsedData) return
    onApplyPlan?.({
      from: parsedData.origin,
      to: parsedData.destination,
      ...(parsedData.date ? { date: parsedData.date } : {}),
      ...(parsedData.modePreferences && parsedData.modePreferences !== 'Any' ? { transportMode: parsedData.modePreferences } : {}),
      ...(parsedData.passengers ? { passengers: parsedData.passengers } : {}),
      ...(parsedData.budget ? { budget: parsedData.budget } : {})
    })
    toast?.(`Applied route: ${parsedData.origin} to ${parsedData.destination}`)
    setParsedData(null)
    setQuery('')
  }

  function handleVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast?.('Speech recognition is not supported in this browser.')
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognition.lang = 'en-IN'
      recognition.interimResults = false

      recognition.onstart = () => {
        setIsListening(true)
        toast?.('Listening... Speak your journey, e.g. "tickets from Vijayawada to Delhi"')
      }
      recognition.onend = () => setIsListening(false)
      recognition.onerror = (e) => {
        setIsListening(false)
        const code = String(e?.error || '')
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          toast?.('Microphone permission is blocked. Please allow mic access in your browser.')
        } else if (code === 'no-speech') {
          toast?.('No speech detected. Please speak closer to the microphone.')
        } else {
          toast?.(`Voice input stopped: ${code || 'browser error'}. Please type your query.`)
        }
      }
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || ''
        if (transcript) {
          setQuery(transcript)
          toast?.(`Voice heard: "${transcript}"`)
          executeParse(transcript)
        }
      }

      recognition.start()
    } catch {
      setIsListening(false)
    }
  }

  return (
    <div className="w-full">
      <form onSubmit={handleParse} className="relative">
        <div className="flex items-center gap-2 p-1.5 rounded-lg border border-gray-200 bg-gray-50/80 focus-within:bg-white focus-within:border-[#168A47] focus-within:ring-1 focus-within:ring-[#168A47] transition">
          <div className="pl-2.5 text-[#168A47] shrink-0">
            <Sparkles size={16} />
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="ai-query-input"
            placeholder="Type in plain words: e.g. 'Tomorrow morning train from Delhi to Patna for 2 passengers'"
            className="w-full bg-transparent text-[13px] text-gray-900 placeholder:text-gray-400 font-medium focus:outline-none py-1.5 px-1"
          />
          <button
            type="button"
            onClick={handleVoiceInput}
            aria-label="Voice input query"
            className={`p-1.5 rounded transition cursor-pointer ${isListening ? 'bg-red-500 text-white animate-pulse' : 'text-gray-500 hover:text-[#168A47] hover:bg-gray-100'}`}
          >
            <Mic size={15} />
          </button>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            data-testid="ai-parse-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#168A47] hover:bg-[#12733B] disabled:opacity-50 text-white text-xs font-semibold transition shrink-0 cursor-pointer"
          >
            {loading ? <LoaderCircle size={14} className="animate-spin" /> : <span>Parse</span>}
          </button>
        </div>
      </form>

      {/* "I understood: ..." with editable chips per Section 7.a */}
      {parsedData && (
        <div data-testid="ai-understood-banner" className="mt-3 p-3.5 rounded-lg border border-gray-200 bg-white shadow-xs animate-in fade-in">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-[#EDF7F0] text-[#168A47] flex items-center justify-center font-bold">
                <Check size={13} />
              </span>
              <span className="text-xs font-bold uppercase tracking-wide text-gray-800">
                I understood:
              </span>
            </div>
            <button
              type="button"
              onClick={() => setParsedData(null)}
              className="text-gray-400 hover:text-gray-600 p-1 rounded"
              aria-label="Dismiss parsed chips"
            >
              <X size={14} />
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div data-testid="chip-origin" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 text-xs font-medium text-gray-800">
              <span className="text-gray-500 font-normal">From:</span>
              <span className="font-semibold">{parsedData.origin}</span>
            </div>

            <div data-testid="chip-destination" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 text-xs font-medium text-gray-800">
              <span className="text-gray-500 font-normal">To:</span>
              <span className="font-semibold">{parsedData.destination}</span>
            </div>

            {parsedData.date && (
              <div data-testid="chip-date" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 text-xs font-medium text-gray-800">
                <span className="text-gray-500 font-normal">Date:</span>
                <span className="font-semibold">{parsedData.date}</span>
              </div>
            )}

            <div data-testid="chip-mode" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 text-xs font-medium text-gray-800">
              <span className="text-gray-500 font-normal">Mode:</span>
              <span className="font-semibold">{parsedData.modePreferences || 'Any'}</span>
            </div>

            <div data-testid="chip-passengers" className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 bg-gray-50 text-xs font-medium text-gray-800">
              <span className="text-gray-500 font-normal">Passengers:</span>
              <span className="font-semibold">{parsedData.passengers || 1}</span>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setParsedData(null)}
              className="px-3 py-1 rounded text-xs font-medium text-gray-600 hover:bg-gray-50 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              data-testid="apply-ai-chips-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#168A47] hover:bg-[#12733B] text-white text-xs font-semibold shadow-xs transition"
            >
              <span>Apply to Form</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Conversational Assistant Answer Card */}
      {assistantReply && (
        <div data-testid="ai-assistant-reply" className="mt-3 p-4 rounded-lg border border-[#168A47]/30 bg-[#F0FDF4] shadow-xs animate-in fade-in">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#168A47] text-white flex items-center justify-center font-bold text-xs shrink-0">
                AI
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-[#168A47]">
                TravelMate Assistant Answer
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAssistantReply('')}
              className="text-gray-400 hover:text-gray-600 p-1 rounded"
              aria-label="Dismiss answer"
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-2.5 text-xs text-gray-800 whitespace-pre-line leading-relaxed font-normal">
            {assistantReply}
          </div>
          <div className="mt-3 pt-2.5 border-t border-[#168A47]/20 flex items-center justify-between gap-2">
            <span className="text-[11px] text-gray-500">Need more detailed travel help?</span>
            <button
              type="button"
              onClick={() => {
                const launcher = document.querySelector('.assistant-launcher')
                launcher?.click()
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#168A47] hover:bg-[#12733B] text-white text-[11px] font-semibold transition"
            >
              <Sparkles size={12} />
              Open TravelMate AI Chat
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
