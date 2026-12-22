import React from 'react'

export function Card({ children, className = '', padding = true, ...props }) {
  return (
    <div
      className={`bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm ${padding ? 'p-4 sm:p-6 tv:p-8' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ children, className = '', ...props }) {
  return (
    <div className={`pb-3 mb-3 border-b border-light-outline-variant/70 ${className}`.trim()} {...props}>
      {children}
    </div>
  )
}

export function CardBody({ children, className = '', ...props }) {
  return (
    <div className={className} {...props}>
      {children}
    </div>
  )
}

export function CardFooter({ children, className = '', ...props }) {
  return (
    <div className={`pt-3 mt-3 border-t border-light-outline-variant/70 bg-light-surface-container-low -mx-4 sm:-mx-6 tv:-mx-8 -mb-4 sm:-mb-6 tv:-mb-8 px-4 sm:px-6 tv:px-8 py-3 rounded-b-lg ${className}`.trim()} {...props}>
      {children}
    </div>
  )
}

Card.Header = CardHeader
Card.Body = CardBody
Card.Footer = CardFooter

export default Card
