export class StrategicIntelligenceEngine {
  constructor(threatSystem, viewer) {
    this.threatSystem = threatSystem
    this.viewer = viewer
    this.currentFocus = null
    this.currentFocusMode = null
    this.previousState = new Map()
    this.focusThreshold = 15
  }

  getActiveThreats() {
    return this.threatSystem.threats.filter((threat) => {
      if (typeof threat.lat !== "number" || typeof threat.lon !== "number") {
        return false
      }

      const categoryState = this.threatSystem.activeCategories?.[threat.type]
      return categoryState == null ? true : categoryState
    })
  }

  evaluate() {
    const threats = this.getActiveThreats()
    if (threats.length === 0) {
      return
    }

    let highestCritical = null
    let highestCriticalScore = Number.NEGATIVE_INFINITY
    let highestPriority = null
    let highestPriorityScore = Number.NEGATIVE_INFINITY

    threats.forEach((threat) => {
      const prev = this.previousState.get(threat.id) ?? threat.severity
      const delta = threat.severity - prev
      const clusterWeight = this.computeClusterWeight(threat)
      const priorityScore = Number(threat.priorityScore ?? 0)
      const rankingScore =
        priorityScore +
        Math.max(delta, 0) * 1.5 +
        clusterWeight * 0.25 +
        threat.severity * 0.1

      if (rankingScore > highestPriorityScore) {
        highestPriorityScore = rankingScore
        highestPriority = threat
      }

      if (
        threat.intel?.riskLevel === "CRITICAL" &&
        rankingScore > highestCriticalScore
      ) {
        highestCriticalScore = rankingScore
        highestCritical = threat
      }

      this.previousState.set(threat.id, threat.severity)
    })

    const nextTarget = highestCritical ?? highestPriority
    if (!nextTarget) {
      return
    }

    const nextMode =
      nextTarget.intel?.riskLevel === "CRITICAL" ? "close" : "wide"
    const nextPriority =
      nextTarget.intel?.riskLevel === "CRITICAL"
        ? highestCriticalScore
        : highestPriorityScore

    if (nextPriority < this.focusThreshold) {
      return
    }

    const focusChanged =
      this.currentFocus?.id !== nextTarget.id ||
      this.currentFocusMode !== nextMode

    if (!focusChanged) {
      return
    }

    if (this.shiftFocus(nextTarget, nextMode)) {
      this.currentFocus = nextTarget
      this.currentFocusMode = nextMode
    }
  }

  shiftFocus(threat, mode) {
    const now = this.viewer.clock.currentTime.secondsOfDay
    if (this.threatSystem.cameraDirector?.isManualControlActive?.(now)) {
      return false
    }

    return this.threatSystem.cameraDirector?.requestFocus?.(threat, mode) ?? false
  }

  computeClusterWeight(threat) {
    const radius = 10
    const threats = this.getActiveThreats()

    return (
      threats.filter(
        (candidate) =>
          Math.abs(candidate.lat - threat.lat) < radius &&
          Math.abs(candidate.lon - threat.lon) < radius
      ).length * 10
    )
  }
}

export default StrategicIntelligenceEngine
