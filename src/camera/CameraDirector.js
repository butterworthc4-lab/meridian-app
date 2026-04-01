import * as Cesium from "cesium"

import { flyToThreatISRView } from "./flyToThreatISRView"

const DEFAULT_MODE = "medium"
const GLOBAL_VIEW_DESTINATION = Cesium.Cartesian3.fromDegrees(-20, 30, 20000000)
const GLOBAL_VIEW_DURATION_SECONDS = 2.0
const MANUAL_CONTROL_DURATION_SECONDS = 6
const TRANSITION_SAFETY_TIMEOUT_SECONDS = 5
const ORBIT_PITCH_RADIANS = Cesium.Math.toRadians(-38)
const ORBIT_SPEED_RADIANS_PER_SECOND = Cesium.Math.toRadians(2.4)
const IDLE_ROTATION_SPEED_RADIANS_PER_SECOND = Cesium.Math.toRadians(0.12)
const SECONDS_PER_DAY = 24 * 60 * 60

const MODE_RANGES = {
  close: {
    min: 800000,
    max: 1000000
  },
  medium: {
    min: 1000000,
    max: 1250000
  },
  wide: {
    min: 1250000,
    max: 1500000
  }
}

function normalizeMode(mode) {
  if (typeof mode !== "string") {
    return DEFAULT_MODE
  }

  const normalizedMode = mode.toLowerCase()
  return normalizedMode in MODE_RANGES ? normalizedMode : DEFAULT_MODE
}

function getViewerClockSeconds(viewer) {
  return viewer?.clock?.currentTime?.secondsOfDay ?? 0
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

function isSameThreat(left, right) {
  if (!left || !right) {
    return false
  }

  if (left.id != null && right.id != null) {
    return left.id === right.id
  }

  return false
}

function getThreatSeed(threat) {
  const source = String(
    threat?.id ??
      threat?.region ??
      `${threat?.lat ?? "0"}:${threat?.lon ?? "0"}`
  )

  let hash = 0

  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0
  }

  return hash / 4294967295
}

function getOrbitHeadingRadians(threat, now, focusedAt) {
  const seed = getThreatSeed(threat)
  const baseHeading = Cesium.Math.toRadians(28 + seed * 76)
  return baseHeading + getElapsedSeconds(now, focusedAt) * ORBIT_SPEED_RADIANS_PER_SECOND
}

function getOrbitRangeMeters(threat, mode) {
  const normalizedMode = normalizeMode(mode)
  const seed = getThreatSeed(threat)
  const { min, max } = MODE_RANGES[normalizedMode]
  return min + (max - min) * seed
}

function clearCameraTransform(viewer) {
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
}

export function createCameraDirector(viewer) {
  let currentTarget = null
  let currentMode = DEFAULT_MODE
  let lastFocusTime = null
  let transitionStartedAt = null
  let lastUpdateTime = null
  let manualControlUntil = null
  let isTransitioning = false

  return {
    requestFocus(threat, mode = DEFAULT_MODE) {
      if (!viewer || viewer.isDestroyed?.() || !threat) {
        return false
      }

      const nextMode = normalizeMode(mode)
      const focusTime = getViewerClockSeconds(viewer)

      // Even if the requested target is already focused, the manual-control
      // window should extend so automated systems stay out of the way.
      manualControlUntil = focusTime + MANUAL_CONTROL_DURATION_SECONDS

      const sameThreat = isSameThreat(currentTarget, threat)

      if (sameThreat && currentMode === nextMode) {
        return false
      }

      if (isTransitioning) {
        viewer.camera.cancelFlight?.()
      }

      isTransitioning = true
      transitionStartedAt = focusTime
      lastFocusTime = focusTime
      lastUpdateTime = focusTime

      const didStart = flyToThreatISRView(viewer, threat, {
        mode: nextMode,
        cancelExistingFlight: false,
        onComplete: () => {
          isTransitioning = false
          transitionStartedAt = null
          viewer.scene.requestRender?.()
        }
      })

      if (!didStart) {
        isTransitioning = false
        transitionStartedAt = null
        return false
      }

      currentTarget = threat
      currentMode = nextMode
      return true
    },

    clearFocus() {
      if (!viewer || viewer.isDestroyed?.()) {
        return false
      }

      const now = getViewerClockSeconds(viewer)

      currentTarget = null
      currentMode = DEFAULT_MODE
      lastUpdateTime = now

      if (isTransitioning) {
        viewer.camera.cancelFlight?.()
      }

      isTransitioning = true
      transitionStartedAt = now

      clearCameraTransform(viewer)
      viewer.camera.flyTo({
        destination: GLOBAL_VIEW_DESTINATION,
        duration: GLOBAL_VIEW_DURATION_SECONDS,
        easingFunction: Cesium.EasingFunction.QUADRATIC_IN_OUT,
        complete: () => {
          isTransitioning = false
          transitionStartedAt = null
          viewer.scene.requestRender?.()
        }
      })

      return true
    },

    isManualControlActive(now) {
      if (manualControlUntil == null || lastFocusTime == null) {
        return false
      }

      const normalizedNow = normalizeClockTime(now, lastFocusTime)
      return normalizedNow <= manualControlUntil
    },

    update(now) {
      if (!viewer || viewer.isDestroyed?.() || typeof now !== "number") {
        return
      }

      const deltaSeconds =
        lastUpdateTime == null ? 0 : getElapsedSeconds(now, lastUpdateTime)
      lastUpdateTime = now

      // Cesium completion remains the main transition end signal. This fallback
      // only prevents the director from getting stuck in transition state.
      if (
        isTransitioning &&
        transitionStartedAt != null &&
        getElapsedSeconds(now, transitionStartedAt) > TRANSITION_SAFETY_TIMEOUT_SECONDS
      ) {
        isTransitioning = false
        transitionStartedAt = null
      }

      if (isTransitioning) {
        return
      }

      if (currentTarget) {
        const lat = Number(currentTarget.lat)
        const lon = Number(currentTarget.lon)

        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          return
        }

        const targetPosition = Cesium.Cartesian3.fromDegrees(lon, lat)
        const orbitOffset = new Cesium.HeadingPitchRange(
          getOrbitHeadingRadians(currentTarget, now, lastFocusTime ?? now),
          ORBIT_PITCH_RADIANS,
          getOrbitRangeMeters(currentTarget, currentMode)
        )

        clearCameraTransform(viewer)
        viewer.camera.lookAt(targetPosition, orbitOffset)
        viewer.scene.requestRender?.()
        return
      }

      if (deltaSeconds <= 0) {
        return
      }

      clearCameraTransform(viewer)
      viewer.camera.rotate(
        Cesium.Cartesian3.UNIT_Z,
        deltaSeconds * IDLE_ROTATION_SPEED_RADIANS_PER_SECOND
      )
      viewer.scene.requestRender?.()
    }
  }
}

export default createCameraDirector
