import React from 'react'

const variantStyles = {
  default: 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant',
  primary: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  train: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  bus: 'bg-warning-container text-on-warning-container border-warning/30',
  flight: 'bg-info-container text-on-info-container border-info/30',
  combo: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  success: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  warning: 'bg-warning-container text-on-warning-container border-warning/30',
  danger: 'bg-light-error-container text-light-on-error-container border-light-error/30',
  neutral: 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant',
  live: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  static: 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant',
  estimated: 'bg-warning-container text-on-warning-container border-warning/30',
  nearby: 'bg-warning-container text-on-warning-container border-warning/30'
}

const sizeStyles = {
  xs: 'text-[11px] px-2 py-0.5',
  sm: 'text-label-sm px-2.5 py-0.5',
  md: 'text-label-md px-2.5 py-0.5 font-semibold',
  lg: 'text-label-md tv:text-label-lg px-3 py-1 font-semibold'
}

export function Badge({ children, variant = 'default', size = 'md', className = '', ...props }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold border ${sizeStyles[size] || sizeStyles.md} ${variantStyles[variant] || variantStyles.default} ${className}`.trim()}
      {...props}
    >
      {children}
    </span>
  )
}

export default Badge
