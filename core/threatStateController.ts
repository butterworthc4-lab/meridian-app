const THREAT_DECAY_DELAY_MS = 60_000
const THREAT_DECAY_RATE = 2
const THREAT_ESCALATION_THRESHOLD = 8
const THREAT_ESCALATION_WINDOW_MS = 5 * 60_000
const THREAT_REMOVAL_THRESHOLD = 6
const THREAT_REMOVAL_DELAY_MS = 90_000
const THREAT_MIN_SUSTAIN_MS = 15 * 60 * 1000

const THREAT_TIERS = {
  STABLE: "Stable",
  ELEVATED: "Elevated",
  CRITICAL: "Critical",
  HIGH_CRITICAL: "High Critical",
  ESCALATING: "Escalating",
  COOLING: "Cooling"
} as const

type ThreatTier = (typeof THREAT_TIERS)[keyof typeof THREAT_TIERS]
type TimestampInput = number | string | Date | null | undefined

export interface ThreatStateInput {
  id?: string | number
  severity?: number
  previousSeverity?: number
  delta?: number
  lastReinforcedAt?: TimestampInput
  lastReinforced?: TimestampInput
  lastUpdatedAt?: TimestampInput
  lastUpdated?: TimestampInput
  createdAt?: TimestampInput
  belowRemovalSince?: TimestampInput
  averageFreshnessWeight?: number
  categoryWeight?: number
}

export interface ThreatStateEvaluation {
  tier: ThreatTier
  priorityScore: number
  isEscalating: boolean
  isCooling: boolean
  shouldDecay: boolean
  shouldRemove: boolean
}

function clampSeverity(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.max(0, Math.min(100, Math.round(value)))
}

function roundPriorityScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Number(value.toFixed(2))
}

function toTimestamp(value: TimestampInput): number {
  if (value == null) {
    return 0
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0
  }

  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? 0 : time
  }

  const time = new Date(value).getTime()
  return Number.isNaN(time) ? 0 : time
}

function getSeverityTier(severity: number): ThreatTier {
  if (severity < 25) {
    return THREAT_TIERS.STABLE
  }

  if (severity < 50) {
    return THREAT_TIERS.ELEVATED
  }

  if (severity < 75) {
    return THREAT_TIERS.CRITICAL
  }

  return THREAT_TIERS.HIGH_CRITICAL
}

function getThreatDelta(threat: ThreatStateInput): number {
  if (Number.isFinite(threat.delta)) {
    return threat.delta as number
  }

  const currentSeverity = clampSeverity(threat.severity ?? 0)
  const previousSeverity = clampSeverity(
    Number.isFinite(threat.previousSeverity) ? (threat.previousSeverity as number) : currentSeverity
  )

  return currentSeverity - previousSeverity
}

function getEscalationTimestamp(threat: ThreatStateInput): number {
  return (
    toTimestamp(threat.lastReinforcedAt) ||
    toTimestamp(threat.lastReinforced) ||
    toTimestamp(threat.lastUpdatedAt) ||
    toTimestamp(threat.lastUpdated)
  )
}

function getPriorityScore(threat: ThreatStateInput, severity: number): number {
  const averageFreshnessWeight = Number.isFinite(threat.averageFreshnessWeight)
    ? (threat.averageFreshnessWeight as number)
    : 1
  const categoryWeight = Number.isFinite(threat.categoryWeight)
    ? (threat.categoryWeight as number)
    : 1

  return roundPriorityScore(severity * averageFreshnessWeight * categoryWeight)
}

function getNextSeverityAfterDecay(severity: number): number {
  return clampSeverity(severity - THREAT_DECAY_RATE)
}

export function evaluateThreatState(
  threat: ThreatStateInput,
  now: TimestampInput
): ThreatStateEvaluation {
  const nowMs = toTimestamp(now)
  const severity = clampSeverity(threat.severity ?? 0)
  const delta = getThreatDelta(threat)

  const lastReinforcedAt =
    toTimestamp(threat.lastReinforcedAt) || toTimestamp(threat.lastReinforced)
  const createdAt = toTimestamp(threat.createdAt)
  const belowRemovalSince = toTimestamp(threat.belowRemovalSince)
  const escalationAt = getEscalationTimestamp(threat)

  // Decay begins once the reinforcement quiet period has elapsed.
  const shouldDecay =
    severity > 0 &&
    lastReinforcedAt > 0 &&
    nowMs > 0 &&
    nowMs - lastReinforcedAt >= THREAT_DECAY_DELAY_MS

  const nextSeverityAfterDecay = shouldDecay ? getNextSeverityAfterDecay(severity) : severity

  // Cooling means the threat is either already trending down or is now
  // eligible to enter the decay phase.
  const isCooling = delta < 0 || nextSeverityAfterDecay < severity

  // Escalation requires a meaningful upward jump inside a short interval.
  const isEscalating =
    delta >= THREAT_ESCALATION_THRESHOLD &&
    (escalationAt === 0 || nowMs === 0 || nowMs - escalationAt <= THREAT_ESCALATION_WINDOW_MS)

  const meetsSustainWindow =
    createdAt > 0 && nowMs > 0 ? nowMs - createdAt >= THREAT_MIN_SUSTAIN_MS : false
  const removalDelayElapsed =
    belowRemovalSince === 0 || nowMs === 0
      ? true
      : nowMs - belowRemovalSince >= THREAT_REMOVAL_DELAY_MS

  const shouldRemove =
    severity < THREAT_REMOVAL_THRESHOLD && meetsSustainWindow && removalDelayElapsed

  let tier = getSeverityTier(severity)
  if (isEscalating) {
    tier = THREAT_TIERS.ESCALATING
  } else if (isCooling) {
    tier = THREAT_TIERS.COOLING
  }

  return {
    tier,
    priorityScore: getPriorityScore(threat, severity),
    isEscalating,
    isCooling,
    shouldDecay,
    shouldRemove
  }
}
