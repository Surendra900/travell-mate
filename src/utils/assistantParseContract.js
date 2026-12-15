/**
 * Shared client-side interpreter for `/api/assistant` `action: 'parse_query'` responses.
 * Surfaces real server errorClass & message cleanly instead of swallowing errors.
 */
export function interpretAssistantParseResponse({ ok, status, data }) {
  if (!ok || !data || data.ok === false) {
    const errClass = data?.errorClass || `HTTP_${status || 'ERROR'}`
    const errMsg = data?.message || 'Unable to reach assistant parser.'
    return {
      parsed: null,
      reply: `Assistant error [${errClass}]: ${errMsg}`,
      appliedPlan: null
    }
  }

  const patch = data.data || (data.routeDetected && data.planPatch?.from && data.planPatch?.to ? {
    origin: data.planPatch.from,
    destination: data.planPatch.to,
    date: data.planPatch.date || '',
    modePreferences: data.planPatch.transportMode || 'Any',
    passengers: data.planPatch.passengers || 1,
    budget: data.planPatch.budget ?? undefined
  } : null)

  if (patch?.origin && patch?.destination) {
    return {
      parsed: patch,
      reply: '',
      appliedPlan: {
        from: patch.origin,
        to: patch.destination,
        ...(patch.date ? { date: patch.date } : {}),
        ...(patch.modePreferences && patch.modePreferences !== 'Any' ? { transportMode: patch.modePreferences } : {}),
        ...(patch.passengers ? { passengers: patch.passengers } : {}),
        ...(patch.budget ? { budget: patch.budget } : {})
      }
    }
  }

  if (data.reply) {
    return {
      parsed: null,
      reply: data.reply,
      appliedPlan: null
    }
  }

  return {
    parsed: null,
    reply: 'Assistant returned an incomplete parse [MISSING_ROUTE_ENDPOINTS]: please include both origin and destination.',
    appliedPlan: null
  }
}
