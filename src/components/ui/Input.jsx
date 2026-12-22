import React from 'react'

export function Input({
  label = '',
  id,
  icon: Icon = null,
  error = '',
  hint = '',
  className = '',
  required = false,
  ...props
}) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined)

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-label-sm tv:text-label-md font-semibold text-light-on-surface-variant uppercase tracking-wide mb-1"
        >
          {label}
          {required && <span className="text-light-error ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        {Icon && (
          <Icon
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-light-outline pointer-events-none"
            aria-hidden="true"
          />
        )}
        <input
          id={inputId}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          aria-invalid={error ? 'true' : undefined}
          required={required}
          className={[
            'w-full min-h-[44px] tv:min-h-[52px] rounded-md border bg-light-surface-container-low text-light-on-surface font-medium placeholder-light-outline',
            'focus:outline-none focus:bg-light-surface-container-lowest focus:border-light-primary focus:ring-2 focus:ring-light-primary/20',
            'text-body-md tv:text-body-lg transition-colors duration-state-change',
            Icon ? 'pl-9 pr-3' : 'px-3',
            error ? 'border-light-error' : 'border-light-outline-variant',
            className
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
      </div>
      {hint && !error && (
        <p id={`${inputId}-hint`} className="mt-1 text-label-md text-light-on-surface-variant">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="mt-1 text-label-md text-light-error font-medium" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export default Input
