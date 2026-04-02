const ALERT_DURATION_SECONDS = 4.5
const FOCUS_LOCK_DURATION_SECONDS = 10
const SECONDS_PER_DAY = 24 * 60 * 60
let isAutoMode = true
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
  console.log("AUTO MODE:", isAutoMode)
  return isAutoMode
}

export function createCinematicDirector(cameraDirector) {
  let activeTargetId = null
  let currentNarrative = []
  let narrativeIndex = 0
  let pendingFocusThreat = null
  let pendingFocusIndex = null
  let isShowingAlert = false
  let alertStartTime = null
  let isInFocusLock = false
  let focusLockStartTime = null
  let focusLockUntil = null

  function resetAlertState() {
    pendingFocusThreat = null
    pendingFocusIndex = null
    isShowingAlert = false
    alertStartTime = null
    emitAlertOverlay("hide")
  }

  function clearFocusLock() {
    isInFocusLock = false
    focusLockStartTime = null
    focusLockUntil = null
  }

  function resetNarrativeState() {
    currentNarrative = []
    narrativeIndex = 0
    activeTargetId = null
    resetAlertState()
    clearFocusLock()
  }

  function beginAlert(threat, now, nextIndex) {
    if (!threat || threat.id === activeTargetId) {
      return false
    }

    if (isShowingAlert && pendingFocusThreat?.id === threat.id) {
      return false
    }

    pendingFocusThreat = threat
    pendingFocusIndex = nextIndex
    isShowingAlert = true
    alertStartTime = now
    emitAlertOverlay("show", threat)
    return true
  }

  function focusPendingTarget(now) {
    const threat = pendingFocusThreat
    const nextIndex =
      typeof pendingFocusIndex === "number" ? pendingFocusIndex : narrativeIndex

    resetAlertState()

    if (!threat || threat.id === activeTargetId) {
      return false
    }

    const didFocus = cameraDirector.requestFocus?.(threat) ?? false
    if (!didFocus) {
      return false
    }

    activeTargetId = threat.id
    narrativeIndex = nextIndex
    isInFocusLock = true
    focusLockStartTime = now
    focusLockUntil = now + FOCUS_LOCK_DURATION_SECONDS

    if (typeof cameraDirector.showThreatPanel === "function") {
      cameraDirector.showThreatPanel(threat)
    }

    return true
  }

  function startNarrative(primaryEvent, allThreats, now) {
    currentNarrative = buildNarrative(primaryEvent, allThreats)
    narrativeIndex = 0
    clearFocusLock()
    resetAlertState()

    if (currentNarrative.length > 0) {
      beginAlert(currentNarrative[0], now, 0)
    }
  }

  return {
    update(threats, now) {
      if (!cameraDirector || typeof cameraDirector.requestFocus !== "function") {
        return
      }

      if (!isAutoMode) {
        emitAlertOverlay("hide")
        return
      }

      if (!Array.isArray(threats) || threats.length === 0) {
        resetNarrativeState()
        return
      }

      if (isShowingAlert) {
        if (getElapsedSeconds(now, alertStartTime) < ALERT_DURATION_SECONDS) {
          return
        }

        if (cameraDirector.isManualControlActive?.(now)) {
          return
        }

        focusPendingTarget(now)
        return
      }

      if (isInFocusLock) {
        if (
          normalizeClockTime(now, focusLockStartTime) <= focusLockUntil
        ) {
          return
        }

        clearFocusLock()

        if (currentNarrative.length > 0 && narrativeIndex < currentNarrative.length - 1) {
          beginAlert(currentNarrative[narrativeIndex + 1], now, narrativeIndex + 1)
          return
        }
      }

      if (cameraDirector.isManualControlActive?.(now)) {
        return
      }

      const primaryEvent = selectPrimaryEvent(threats)
      const criticalEvent = selectCriticalEvent(threats)
      const narrativeLead = criticalEvent ?? primaryEvent
      const currentLeadId = currentNarrative[0]?.id ?? null

      if (!narrativeLead) {
        return
      }

      if (currentNarrative.length === 0) {
        startNarrative(narrativeLead, threats, now)
        return
      }

      if (currentLeadId && narrativeLead.id !== currentLeadId) {
        startNarrative(narrativeLead, threats, now)
        return
      }
    }
  }
}

export default createCinematicDirector
