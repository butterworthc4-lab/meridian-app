import * as Cesium from "cesium"

export class StrategicIntelligenceEngine {
  constructor(threatSystem, viewer) {
    this.threatSystem = threatSystem
    this.viewer = viewer
    this.currentFocus = null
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

    let highest = null
    let highestScore = 0

    threats.forEach((threat) => {
      const prev = this.previousState.get(threat.id) ?? threat.severity
      const delta = threat.severity - prev
      const clusterWeight = this.computeClusterWeight(threat)
      const score =
        threat.severity * 0.6 +
        delta * 0.25 +
        clusterWeight * 0.15

      if (score > highestScore) {
        highestScore = score
        highest = threat
      }

      this.previousState.set(threat.id, threat.severity)
    })

    if (
      highest &&
      highestScore >= this.focusThreshold &&
      (!this.currentFocus || highest.id !== this.currentFocus.id)
    ) {
      this.shiftFocus(highest)
      this.currentFocus = highest
    }
  }

  shiftFocus(threat) {
    const now = this.viewer.clock.currentTime.secondsOfDay
    if (this.threatSystem.cameraDirector?.isManualControlActive?.(now)) {
      return
    }

    const sphere = Cesium.BoundingSphere.fromPoints([
      Cesium.Cartesian3.fromDegrees(threat.lon, threat.lat)
    ])

    this.viewer.camera.flyToBoundingSphere(sphere, {
      offset: new Cesium.HeadingPitchRange(
        Cesium.Math.toRadians(25),
        Cesium.Math.toRadians(-30),
        1200000
      ),
      duration: 1.6
    })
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
