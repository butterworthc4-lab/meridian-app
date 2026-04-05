const EVENT_ENTRY_CAMERA_DELAY_SECONDS = 0.5
const PRIMARY_TARGET_LOCK_DURATION_MS = 30000
const SECONDS_PER_DAY = 24 * 60 * 60
const DEBUG_CINEMATIC = false
let isAutoMode = false
const KEYWORD_STOP_WORDS = new Set([
  "about",
  "after",
  "against",
  "alert",
  "amid",
  "around",
  "because",
  "between",
  "cluster",
  "critical",
  "event",
  "focus",
  "from",
  "into",
  "near",
  "over",
  "reports",
  "signal",
  "signals",
  "source",
  "sources",
  "summary",
  "that",
  "their",
  "there",
  "these",
  "this",
  "through",
  "under",
  "watch",
  "with"
])

function getNumericPriority(threat) {
  const priorityScore = Number(threat?.priorityScore ?? 0)
  return Number.isFinite(priorityScore) ? priorityScore : 0
}

function getNumericConfidence(threat) {
  const confidence = Number(threat?.intel?.confidence ?? 0)
  return Number.isFinite(confidence) ? confidence : 0
}

function hasValidCoordinates(threat) {
  return (
    Number.isFinite(Number(threat?.lat)) &&
    Number.isFinite(Number(threat?.lon))
  )
}

function isNoiseThreat(threat) {
  const region = String(threat?.region ?? "").trim().toUpperCase()
  const type = String(threat?.type ?? "").trim().toLowerCase()
  const category = String(threat?.category ?? "").trim().toLowerCase()

  return (
    region === "GLOBAL WATCH" ||
    type === "natural" ||
    type === "economic" ||
    category === "economic"
  )
}

function isEligibleThreat(threat) {
  return hasValidCoordinates(threat) && !isNoiseThreat(threat)
}

function getElapsedSeconds(now, startedAt) {
  if (typeof now !== "number" || typeof startedAt !== "number") {
    return 0
  }

  const rawDelta = now - startedAt
  return rawDelta >= 0 ? rawDelta : rawDelta + SECONDS_PER_DAY
}

function normalizeClockTime(now, anchor) {
  if (typeof now !== "number") {
    return 0
  }

  if (typeof anchor !== "number") {
    return now
  }

  return now < anchor ? now + SECONDS_PER_DAY : now
}

function normalizeTextParts(threat) {
  return [
    String(threat?.title ?? ""),
    String(threat?.region ?? ""),
    String(threat?.intel?.headline ?? ""),
    Array.isArray(threat?.intel?.details)
      ? threat.intel.details.join(" ")
      : ""
  ]
    .join(" ")
    .toLowerCase()
}

function extractKeywords(threat) {
  const uniqueKeywords = new Set()
  const tokens = normalizeTextParts(threat).split(/[^a-z0-9]+/g)

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (
      token.length < 4 ||
      KEYWORD_STOP_WORDS.has(token) ||
      /^\d+$/.test(token)
    ) {
      continue
    }

    uniqueKeywords.add(token)
  }

  return uniqueKeywords
}

function countSharedKeywords(leftThreat, rightThreat) {
  const leftKeywords = extractKeywords(leftThreat)
  const rightKeywords = extractKeywords(rightThreat)
  let matches = 0

  leftKeywords.forEach((keyword) => {
    if (rightKeywords.has(keyword)) {
      matches += 1
    }
  })

  return matches
}

function getThreatCategory(threat) {
  return String(threat?.category ?? threat?.type ?? "")
    .trim()
    .toLowerCase()
}

function compareThreatPriority(left, right) {
  const priorityDelta = getNumericPriority(right) - getNumericPriority(left)
  if (priorityDelta !== 0) {
    return priorityDelta
  }

  const confidenceDelta = getNumericConfidence(right) - getNumericConfidence(left)
  if (confidenceDelta !== 0) {
    return confidenceDelta
  }

  return String(left?.id ?? "").localeCompare(String(right?.id ?? ""))
}

function getRelatednessScore(primaryEvent, candidate) {
  let score = 0

  if (primaryEvent?.region && candidate?.region && primaryEvent.region === candidate.region) {
    score += 4
  }

  if (
    getThreatCategory(primaryEvent) &&
    getThreatCategory(primaryEvent) === getThreatCategory(candidate)
  ) {
    score += 3
  }

  score += Math.min(3, countSharedKeywords(primaryEvent, candidate))

  return score
}

export function selectPrimaryEvent(threats) {
  if (!Array.isArray(threats) || threats.length === 0) {
    return null
  }

  const eligibleThreats = threats.filter(isEligibleThreat)
  if (eligibleThreats.length === 0) {
    return null
  }

  const sorted = [...eligibleThreats].sort(compareThreatPriority)
  return sorted[0] ?? null
}

function selectCriticalEvent(threats) {
  if (!Array.isArray(threats) || threats.length === 0) {
    return null
  }

  const criticalThreats = threats
    .filter(isEligibleThreat)
    .filter((threat) => threat?.intel?.riskLevel === "CRITICAL")
    .sort(compareThreatPriority)

  return criticalThreats[0] ?? null
}

export function buildNarrative(primaryEvent, allThreats) {
  if (!primaryEvent) {
    return []
  }

  const relatedCandidates = Array.isArray(allThreats)
    ? allThreats
        .filter(isEligibleThreat)
        .filter((threat) => threat?.id !== primaryEvent.id)
        .map((threat) => ({
          threat,
          relatednessScore: getRelatednessScore(primaryEvent, threat)
        }))
        .filter((entry) => entry.relatednessScore > 0)
        .sort((left, right) => {
          if (right.relatednessScore !== left.relatednessScore) {
            return right.relatednessScore - left.relatednessScore
          }

          return compareThreatPriority(left.threat, right.threat)
        })
    : []

  const narrative = [primaryEvent]
  const seenThreatIds = new Set([primaryEvent.id])

  for (let i = 0; i < relatedCandidates.length && narrative.length < 3; i += 1) {
    const candidate = relatedCandidates[i].threat

    if (seenThreatIds.has(candidate.id)) {
      continue
    }

    narrative.push(candidate)
    seenThreatIds.add(candidate.id)
  }

  return narrative
}

function emitAlertOverlay(action, threat) {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {
    return
  }

  window.dispatchEvent(
    new CustomEvent("meridian:alert-overlay", {
      detail: {
        action,
        threatId: threat?.id ?? null,
        title: "CRITICAL ALERT",
        region: threat?.region ?? "GLOBAL WATCH",
        headline: String(
          threat?.intel?.headline ??
            threat?.title ??
            "Operational summary pending."
        ).trim(),
        details: Array.isArray(threat?.intel?.details)
          ? threat.intel.details
              .filter((detail) => typeof detail === "string" && detail.trim())
              .slice(0, 3)
          : [],
        summary: String(
          threat?.intel?.headline ??
            threat?.title ??
            "Operational summary pending."
        ).trim()
      }
    })
  )
}

export function getAutoMode() {
  return isAutoMode
}

export function toggleAutoMode() {
  isAutoMode = !isAutoMode
  if (DEBUG_CINEMATIC) {
    console.log("AUTO MODE:", isAutoMode)
  }
  return isAutoMode
}

function findThreatById(threats, threatId) {
  if (!Array.isArray(threats) || threatId == null) {
    return null
  }

  for (let i = 0; i < threats.length; i += 1) {
    if (threats[i]?.id === threatId) {
      return threats[i]
    }
  }

  return null
}

function isHigherPriorityThreat(candidate, currentTarget) {
  if (!candidate) {
    return false
  }

  if (!currentTarget) {
    return true
  }

  return compareThreatPriority(candidate, currentTarget) < 0
}

export function createCinematicDirector(cameraDirector) {
  let activeTargetId = null
  let primaryTarget = null
  let lockUntil = 0
  let pendingFocusThreat = null
  let isShowingAlert = false
  let alertStartTime = null

  function resetAlertState() {
    pendingFocusThreat = null
    isShowingAlert = false
    alertStartTime = null
    emitAlertOverlay("hide")
  }

  function clearPrimaryLock() {
    primaryTarget = null
    lockUntil = 0
  }

  function resetDirectorState() {
    activeTargetId = null
    resetAlertState()
    clearPrimaryLock()
  }

  function beginAlert(threat, now) {
    if (!threat) {
      return false
    }

    if (isShowingAlert && pendingFocusThreat?.id === threat.id) {
      return false
    }

    pendingFocusThreat = threat
    isShowingAlert = true
    alertStartTime = now
    emitAlertOverlay("show", threat)
    return true
  }

  function lockPrimaryTarget(threat, nowMs = Date.now()) {
    primaryTarget = threat
    lockUntil = nowMs + PRIMARY_TARGET_LOCK_DURATION_MS
  }

  function focusPendingTarget(nowMs = Date.now()) {
    const threat = pendingFocusThreat

    resetAlertState()

    if (!threat) {
      return false
    }

    if (threat.id === activeTargetId) {
      lockPrimaryTarget(threat, nowMs)
    } else {
      const didFocus = cameraDirector.requestFocus?.(threat) ?? false
      if (!didFocus) {
        return false
      }

      activeTargetId = threat.id
      lockPrimaryTarget(threat, nowMs)
    }

    if (typeof cameraDirector.showThreatPanel === "function") {
      cameraDirector.showThreatPanel(threat)
    }

    return true
  }

  return {
    needsImmediateUpdate() {
      return isShowingAlert
    },

    update(threats, now, options = {}) {
      if (!cameraDirector || typeof cameraDirector.requestFocus !== "function") {
        return
      }

      const nowMs = Number.isFinite(Number(options?.nowMs))
        ? Number(options.nowMs)
        : Date.now()

      if (!isAutoMode) {
        resetAlertState()
        return
      }

      if (!Array.isArray(threats) || threats.length === 0) {
        resetDirectorState()
        return
      }

      const eligibleThreats = threats.filter(isEligibleThreat)
      if (eligibleThreats.length === 0) {
        resetDirectorState()
        return
      }

      const activePrimaryThreat = primaryTarget
        ? findThreatById(eligibleThreats, primaryTarget.id)
        : null

      if (primaryTarget && !activePrimaryThreat) {
        const previousPrimaryId = primaryTarget.id
        clearPrimaryLock()

        if (activeTargetId === previousPrimaryId) {
          activeTargetId = null
        }
      } else if (activePrimaryThreat) {
        primaryTarget = activePrimaryThreat
      }

      const activePendingThreat = pendingFocusThreat
        ? findThreatById(eligibleThreats, pendingFocusThreat.id)
        : null

      if (pendingFocusThreat && !activePendingThreat) {
        resetAlertState()
      } else if (activePendingThreat) {
        pendingFocusThreat = activePendingThreat
      }

      const primaryEvent = selectPrimaryEvent(eligibleThreats)
      const criticalEvent = selectCriticalEvent(eligibleThreats)
      const nextTarget = criticalEvent ?? primaryEvent

      if (!nextTarget) {
        return
      }

      if (isShowingAlert) {
        if (isHigherPriorityThreat(nextTarget, pendingFocusThreat)) {
          beginAlert(nextTarget, now)
        }

        if (
          getElapsedSeconds(now, alertStartTime) < EVENT_ENTRY_CAMERA_DELAY_SECONDS
        ) {
          return
        }

        if (cameraDirector.isManualControlActive?.(now)) {
          return
        }

        focusPendingTarget(nowMs)
        return
      }

      if (cameraDirector.isManualControlActive?.(now)) {
        return
      }

      if (
        primaryTarget &&
        activeTargetId === nextTarget.id &&
        nowMs >= lockUntil
      ) {
        lockPrimaryTarget(nextTarget, nowMs)
        return
      }

      if (
        primaryTarget &&
        nowMs < lockUntil &&
        !isHigherPriorityThreat(nextTarget, primaryTarget)
      ) {
        return
      }

      if (activeTargetId === nextTarget.id) {
        lockPrimaryTarget(nextTarget, nowMs)
        return
      }

      if (primaryTarget?.id === nextTarget.id && nowMs < lockUntil) {
        return
      }

      beginAlert(nextTarget, now)
    }
  }
}

export default createCinematicDirector
