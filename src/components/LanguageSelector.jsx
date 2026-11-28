import { Languages } from 'lucide-react'
import { languages } from '../data/languageData'

export default function LanguageSelector({ language, onChange, compact = false }) {
  return (
    <label className={`language-control inline-flex items-center min-h-[44px] min-w-[44px] ${compact ? 'language-control-compact' : ''}`} title="Website language">
      <Languages size={18} aria-hidden="true" />
      <span className="sr-only">Select language</span>
      <select
        className="min-h-[44px] min-w-[44px] py-2 px-1 text-base bg-transparent text-slate-800 font-medium cursor-pointer outline-none"
        value={language}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Select website language"
        data-no-translate
      >
        {Object.entries(languages).map(([code, item]) => (
          <option key={code} value={code}>{item.name}</option>
        ))}
      </select>
    </label>
  )
}
