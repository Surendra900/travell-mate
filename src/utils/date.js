/**
 * Local Calendar & India Standard Time (Asia/Kolkata) Date Utilities
 * Never shifts local midnight across UTC boundaries when computing ISO YYYY-MM-DD dates.
 */

export function localDateIso(value = new Date(), offsetDays = 0) {
  const base = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  if (Number.isNaN(base.getTime())) return localDateIso(new Date(), offsetDays)
  if (offsetDays) base.setDate(base.getDate() + offsetDays)
  const y = base.getFullYear()
  const m = String(base.getMonth() + 1).padStart(2, '0')
  const d = String(base.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getISTClockParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(date)
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  const hour = Number(map.hour) % 24
  const minute = Number(map.minute)
  const second = Number(map.second)
  return {
    dateIso: `${map.year}-${map.month}-${map.day}`,
    hour,
    minute,
    second,
    totalMinutes: hour * 60 + minute
  }
}

export function istDateIso(offsetDays = 0) {
  const now = new Date(Date.now() + offsetDays * 86_400_000)
  return getISTClockParts(now).dateIso
}
