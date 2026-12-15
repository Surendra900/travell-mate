import { useState, useRef, useEffect } from 'react'
import { MapPin, Check, Building2, Plane } from 'lucide-react'

let stationsModPromise = null
let airportsModPromise = null

function loadSearchModule(isFlight) {
  if (isFlight) {
    if (!airportsModPromise) airportsModPromise = import('../data/airportsData')
    return airportsModPromise.then((m) => m.searchAirports)
  }
  if (!stationsModPromise) stationsModPromise = import('../data/stationsData')
  return stationsModPromise.then((m) => m.searchStations)
}

export default function StationAutocomplete({
  id = 'station-autocomplete',
  label = 'Station or City',
  value = '',
  onChange,
  placeholder = 'Search by station or city (e.g. NDLS, Mumbai)',
  required = false,
  className = '',
  inputTestId = '',
  mode = 'Train',
  flat = false,
  hideIcon = false,
  ...rest
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState(value)
  const [suggestions, setSuggestions] = useState([])
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const wrapperRef = useRef(null)
  const inputRef = useRef(null)
  const suppressNextFocusRef = useRef(false)

  const isFlight = mode === 'Flight'

  useEffect(() => {
    setQuery(value)
  }, [value])

  useEffect(() => {
    if (!isOpen) return undefined
    let active = true
    loadSearchModule(isFlight)
      .then((searchFn) => {
        if (!active) return
        const results = searchFn(query, 8)
        setSuggestions(results)
        setHighlightedIndex(results.length > 0 ? 0 : -1)
      })
      .catch(() => {})
    return () => { active = false }
  }, [query, isOpen, isFlight])

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function handleInputChange(e) {
    const val = e.target.value
    setQuery(val)
    onChange?.(val)
    if (!isOpen) setIsOpen(true)
  }

  function handleSelect(item) {
    const code = item.code || item.iataCode
    const rawCity = String(item.city || '').trim()
    const displayPlace = (rawCity && !/^india$/i.test(rawCity) && !/^unverified/i.test(rawCity))
      ? rawCity
      : (item.name || code)
    const formatted = `${displayPlace} (${code})`
    suppressNextFocusRef.current = true
    setQuery(formatted)
    onChange?.(formatted)
    setIsOpen(false)
    inputRef.current?.focus()
  }

  function handleKeyDown(e) {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true)
        return
      }
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex(prev => (prev < suggestions.length - 1 ? prev + 1 : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex(prev => (prev > 0 ? prev - 1 : suggestions.length - 1))
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
        e.preventDefault()
        handleSelect(suggestions[highlightedIndex])
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false)
    }
  }

  return (
    <div ref={wrapperRef} className={`relative w-full ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
          {label}
        </label>
      )}

      <div className="relative">
        {!hideIcon && (
          <MapPin size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        )}
        <input
          ref={inputRef}
          id={id}
          data-testid={inputTestId || rest['data-testid']}
          type="text"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          aria-activedescendant={isOpen && highlightedIndex >= 0 ? `${id}-item-${highlightedIndex}` : undefined}
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (suppressNextFocusRef.current) {
              suppressNextFocusRef.current = false
              return
            }
            setIsOpen(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          className={
            flat
              ? "w-full bg-transparent text-[15px] sm:text-[16px] font-bold text-gray-900 placeholder:text-gray-400 placeholder:font-normal focus:outline-none truncate p-0 transition"
              : "w-full h-11 pl-10 pr-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-medium placeholder-gray-400 focus:outline-none focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D] text-sm sm:text-base transition"
          }
        />
      </div>

      {isOpen && suggestions.length > 0 && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label || (isFlight ? 'Airport suggestions' : 'Station suggestions')}
          className="absolute z-50 left-0 mt-2 min-w-[340px] sm:min-w-[420px] max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto bg-white rounded-xl border border-gray-200 shadow-[0_12px_36px_rgba(0,0,0,0.16)] py-1 text-sm divide-y divide-gray-100 animate-in fade-in-50 zoom-in-95 duration-150"
        >
          <div className="px-3.5 py-1.5 bg-gray-50/80 text-[10px] uppercase font-bold tracking-wider text-gray-500 flex items-center justify-between select-none">
            <span>{isFlight ? 'Airports & Terminals' : 'Stations & Junction Hubs'}</span>
            <span className="text-[9px] text-gray-400 font-normal">Tap or Press Enter</span>
          </div>
          {suggestions.map((item, idx) => {
            const isHighlighted = idx === highlightedIndex
            const code = item.code || item.iataCode
            return (
              <div
                key={code}
                id={`${id}-item-${idx}`}
                role="option"
                aria-selected={isHighlighted}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => handleSelect(item)}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                  isHighlighted ? 'bg-[#EDF7F0] text-[#137333]' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-lg bg-gray-100 text-gray-800 border border-gray-200/70 flex items-center justify-center font-bold text-xs shrink-0 tabular tracking-wide shadow-2xs">
                    {code}
                  </div>
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="font-bold text-gray-900 text-[13px] sm:text-sm leading-snug whitespace-normal break-words">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-gray-500 whitespace-normal leading-tight mt-0.5">
                      {item.city}{item.state ? `, ${item.state}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                  {item.isJunction && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#15803D] border border-emerald-200">
                      <Building2 size={10} />
                      Hub
                    </span>
                  )}
                  {isFlight && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      <Plane size={10} />
                      Airport
                    </span>
                  )}
                  {query.toUpperCase().includes(code) && (
                    <Check size={14} className="text-[#15803D]" />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
