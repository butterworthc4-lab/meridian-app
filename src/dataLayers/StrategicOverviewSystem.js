import * as Cesium from "cesium"

export class StrategicOverviewSystem {
  constructor(viewer, threatSystem) {
    this.viewer = viewer
    this.threatSystem = threatSystem
    this.enabled = false
    this.polylineCollection = null
    this.currentBoundingSphere = null
    this.sweepTimeoutId = null
    this.sweepToken = 0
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

  createThreatConnections() {
    const grouped = {}
    const threats = this.getActiveThreats()
    if (!threats.length) {
      return
    }

    threats.forEach((threat) => {
      if (!grouped[threat.type]) {
        grouped[threat.type] = []
      }

      grouped[threat.type].push(threat)
    })

    this.polylineCollection = this.viewer.scene.primitives.add(
      new Cesium.PolylineCollection()
    )

    const arcMaterial = Cesium.Material.fromType(Cesium.Material.ColorType, {
      color: Cesium.Color.WHITE.withAlpha(0.25)
    })

    Object.values(grouped).forEach((group) => {
      for (let i = 0; i < group.length - 1; i += 1) {
        const midpointLon = (group[i].lon + group[i + 1].lon) / 2
        const midpointLat = (group[i].lat + group[i + 1].lat) / 2
        const arcPositions = Cesium.Cartesian3.fromDegreesArrayHeights([
          group[i].lon,
          group[i].lat,
          0,
          midpointLon,
          midpointLat,
          400000,
          group[i + 1].lon,
          group[i + 1].lat,
          0
        ])

        this.polylineCollection.add({
          positions: arcPositions,
          width: 1.5,
          material: arcMaterial
        })
      }
    })
  }

  queueSweepStep(callback, delay, sweepToken) {
    if (this.sweepTimeoutId) {
      window.clearTimeout(this.sweepTimeoutId)
      this.sweepTimeoutId = null
    }

    this.sweepTimeoutId = window.setTimeout(() => {
      this.sweepTimeoutId = null

      if (!this.enabled || sweepToken !== this.sweepToken) {
        return
      }

      callback()
    }, delay)
  }

  startSweep() {
    if (!this.currentBoundingSphere) {
      return
    }

    const threats = [...this.getActiveThreats()].sort(
      (left, right) => right.severity - left.severity
    )

    if (!threats.length) {
      return
    }

    this.stopSweep()
    const sweepToken = this.sweepToken

    const flyToOverview = () => {
      if (!this.enabled || sweepToken !== this.sweepToken || !this.currentBoundingSphere) {
        return
      }

      const now = this.viewer.clock.currentTime.secondsOfDay
      if (this.threatSystem.cameraDirector?.isManualControlActive?.(now)) {
        this.queueSweepStep(flyToOverview, 1000, sweepToken)
        return
      }

      const heading = Cesium.Math.toRadians(35)
      const pitch = Cesium.Math.toRadians(-35)
      const range = this.currentBoundingSphere.radius * 3.2

      this.viewer.camera.flyToBoundingSphere(this.currentBoundingSphere, {
        offset: new Cesium.HeadingPitchRange(
          heading,
          pitch,
          range
        ),
        duration: 2.0,
        complete: () => {
          if (!this.enabled || sweepToken !== this.sweepToken) {
            return
          }

          this.queueSweepStep(() => runSweep(0), 1800, sweepToken)
        }
      })
    }

    const runSweep = (index) => {
      if (!this.enabled || sweepToken !== this.sweepToken) {
        return
      }

      const now = this.viewer.clock.currentTime.secondsOfDay
      if (this.threatSystem.cameraDirector?.isManualControlActive?.(now)) {
        this.queueSweepStep(() => runSweep(index), 1000, sweepToken)
        return
      }

      if (index >= threats.length) {
        flyToOverview()
        return
      }

      const threat = threats[index]
      const targetSphere = Cesium.BoundingSphere.fromPoints([
        Cesium.Cartesian3.fromDegrees(threat.lon, threat.lat)
      ])

      this.viewer.camera.flyToBoundingSphere(targetSphere, {
        offset: new Cesium.HeadingPitchRange(
          Cesium.Math.toRadians(25),
          Cesium.Math.toRadians(-30),
          1500000
        ),
        duration: 1.6,
        complete: () => {
          if (!this.enabled || sweepToken !== this.sweepToken) {
            return
          }

          this.queueSweepStep(() => runSweep(index + 1), 2500, sweepToken)
        }
      })
    }

    flyToOverview()
  }

  enable() {
    if (this.enabled) {
      return
    }

    const threats = this.getActiveThreats()
    const threatPositions = threats.map((threat) =>
      Cesium.Cartesian3.fromDegrees(threat.lon, threat.lat)
    )

    if (!threatPositions.length) {
      return
    }

    const boundingSphere = Cesium.BoundingSphere.fromPoints(threatPositions)

    this.enabled = true
    this.currentBoundingSphere = boundingSphere

    this.threatSystem.setOverviewMode(true)
    this.createThreatConnections()
    this.startSweep()
  }

  disable() {
    if (!this.enabled) {
      return
    }

    this.enabled = false

    this.stopSweep()
    this.clearConnections()
    this.threatSystem.setOverviewMode(false)
    this.currentBoundingSphere = null
  }

  clearConnections() {
    if (this.polylineCollection) {
      this.viewer.scene.primitives.remove(this.polylineCollection)
      this.polylineCollection = null
    }
  }

  stopSweep() {
    this.sweepToken += 1

    if (this.sweepTimeoutId) {
      window.clearTimeout(this.sweepTimeoutId)
      this.sweepTimeoutId = null
    }

    this.viewer.camera.cancelFlight?.()
  }

  toggle() {
    if (this.enabled) {
      this.disable()
      return
    }

    this.enable()
  }
}

export default StrategicOverviewSystem
