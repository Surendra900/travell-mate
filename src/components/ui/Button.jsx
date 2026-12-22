import React from 'react'

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  loading = false,
  type = 'button',
  onClick,
  ...props
}) {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold rounded-md transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer'

  const sizeStyles = {
    xs: 'text-label-md px-2.5 py-1 min-h-[36px] tv:min-h-[44px] gap-1',
    sm: 'text-label-md px-3 py-1.5 min-h-[40px] tv:min-h-[48px] gap-1.5',
    md: 'text-label-lg px-4 py-2.5 min-h-[44px] tv:min-h-[52px] tv:text-body-lg gap-2',
    lg: 'text-label-lg px-5 py-3 min-h-[48px] tv:min-h-[56px] tv:text-body-lg gap-2'
  }[size] || 'text-label-lg px-4 py-2.5 min-h-[44px] tv:min-h-[52px] gap-2'

  const variantStyles = {
    primary:
      'bg-light-primary hover:bg-light-primary-container text-light-on-primary shadow-sm',
    secondary:
      'bg-light-secondary-container hover:bg-light-surface-container-high text-light-on-secondary-container border border-light-outline-variant',
    outline:
      'border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-surface-container-low text-light-on-surface',
    ghost:
      'bg-transparent hover:bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface',
    danger:
      'bg-light-error hover:bg-red-800 text-light-on-error shadow-sm',
    success:
      'bg-light-primary hover:bg-light-primary-container text-light-on-primary shadow-sm'
  }[variant] || 'bg-light-primary hover:bg-light-primary-container text-light-on-primary'

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`${baseStyles} ${sizeStyles} ${variantStyles} ${className}`.trim()}
      aria-disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <svg
          className="animate-spin shrink-0"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.3" />
          <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {children}
    </button>
  )
}

export default Button
