/**
 * Safe structured tokenizer for TravelMateAiChat messages.
 * Produces line/segment descriptors rendered as pure React elements — never HTML strings.
 */
export function tokenizeFormattedLines(content = '') {
  const lines = String(content || '').split('\n')
  return lines.map((line) => {
    const trimmed = line.trim()
    const isBullet = trimmed.startsWith('•') || trimmed.startsWith('-')
    const isNumber = /^\d+\.\s/.test(trimmed)
    const rawParts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((p) => p.length > 0)
    const segments = rawParts.map((tok) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return { kind: 'bold', text: tok.slice(2, -2) }
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return { kind: 'code', text: tok.slice(1, -1) }
      }
      return { kind: 'text', text: tok }
    })
    return { isBullet, isNumber, segments }
  })
}
