import * as Cesium from "cesium"

const ISR_CAMERA_RADIUS_METERS = 50000
const DEFAULT_CAMERA_DURATION_SECONDS = 1.8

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

const THREAT_CAMERA_TIERS = {
  critical: {
    duration: 1.15,
    settleDuration: 0.34,
    pitchMinDegrees: -34,
    pitchMaxDegrees: -26,
    rangeMultiplier: 0.76,
    orbitPitchDegrees: -30,
    orbitSpeedDegreesPerSecond: 1.2,
    orbitRangeMultiplier: 0.92,
    easingFunction: Cesium.EasingFunction.CUBIC_OUT
  },
  high: {
    duration: 1.6,
    settleDuration: 0.3,
    pitchMinDegrees: -42,
    pitchMaxDegrees: -34,
    rangeMultiplier: 0.94,
    orbitPitchDegrees: -37,
    orbitSpeedDegreesPerSecond: 0.72,
    orbitRangeMultiplier: 1.0,
    easingFunction: Cesium.EasingFunction.QUADRATIC_IN_OUT
  },
  low: {
    duration: 2.2,
    settleDuration: 0.24,
    pitchMinDegrees: -52,
    pitchMaxDegrees: -46,
    rangeMultiplier: 1.22,
    orbitPitchDegrees: -46,
    orbitSpeedDegreesPerSecond: 0.18,
    orbitRangeMultiplier: 1.14,
    easingFunction: Cesium.EasingFunction.SINUSOIDAL_IN_OUT
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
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

function resolveMode(mode) {
  if (typeof mode !== "string") {
    return "medium"
  }

  const normalizedMode = mode.toLowerCase()
  return normalizedMode in MODE_RANGES ? normalizedMode : "medium"
}

function getHeadingRadians(seed) {
  // We keep an oblique azimuth instead of looking straight down so the camera
  // feels like it is trailing the target from a tactical ISR orbit.
  const headingDegrees = 28 + seed * 76
  return Cesium.Math.toRadians(headingDegrees)
}

function getPitchRadians(seed, pitchMinDegrees, pitchMaxDegrees) {
  // Pitch stays in a forward-looking band to preserve depth and horizon.
  const pitchDegrees = lerp(pitchMinDegrees, pitchMaxDegrees, seed)
  return Cesium.Math.toRadians(pitchDegrees)
}

function getRangeMeters(seed, mode) {
  const { min, max } = MODE_RANGES[mode]
  return min + (max - min) * seed
}

function lerp(start, end, progress) {
  return start + (end - start) * progress
}

function getThreatCameraTier(threat) {
  const riskLevel = String(threat?.intel?.riskLevel ?? "")
    .trim()
    .toUpperCase()
  const priorityScore = Number(threat?.priorityScore ?? threat?.severity ?? 0)

  if (riskLevel === "CRITICAL" || priorityScore >= 80) {
    return "critical"
  }

  if (riskLevel === "HIGH" || priorityScore >= 60) {
    return "high"
  }

  return "low"
}

export function getThreatCameraProfile(threat, mode = "medium") {
  const resolvedMode = resolveMode(mode)
  const tier = getThreatCameraTier(threat)
  const seed = getThreatSeed(threat)
  const tierProfile = THREAT_CAMERA_TIERS[tier]
  const baseRangeMeters = getRangeMeters(seed, resolvedMode)
  const flyRangeMeters = clamp(
    baseRangeMeters * tierProfile.rangeMultiplier,
    MODE_RANGES.close.min * 0.72,
    MODE_RANGES.wide.max * 1.25
  )
  const orbitRangeMeters = clamp(
    baseRangeMeters * tierProfile.orbitRangeMultiplier,
    MODE_RANGES.close.min * 0.78,
    MODE_RANGES.wide.max * 1.35
  )

  return {
    tier,
    mode: resolvedMode,
    seed,
    duration: tierProfile.duration,
    headingRadians: getHeadingRadians(seed),
    flyPitchRadians: getPitchRadians(
      seed,
      tierProfile.pitchMinDegrees,
      tierProfile.pitchMaxDegrees
    ),
    flyRangeMeters,
    orbitPitchRadians: Cesium.Math.toRadians(tierProfile.orbitPitchDegrees),
    orbitSpeedRadiansPerSecond: Cesium.Math.toRadians(
      tierProfile.orbitSpeedDegreesPerSecond
    ),
    orbitRangeMeters,
    easingFunction: tierProfile.easingFunction
  }
}

function normalizeFlyOptions(input) {
  if (typeof input === "string") {
    return {
      mode: resolveMode(input),
      duration: undefined,
      onLock: undefined,
      onComplete: undefined,
      cancelExistingFlight: true,
      profile: null
    }
  }

  const options = input ?? {}

    return {
      mode: resolveMode(options.mode),
      duration: Number.isFinite(Number(options.duration))
        ? Number(options.duration)
        : undefined,
      onLock:
        typeof options.onLock === "function"
          ? options.onLock
          : undefined,
      onComplete:
        typeof options.onComplete === "function"
          ? options.onComplete
        : typeof options.complete === "function"
          ? options.complete
          : undefined,
    cancelExistingFlight: options.cancelExistingFlight !== false,
    profile:
      options.profile && typeof options.profile === "object"
        ? options.profile
        : null
  }
}

export function flyToThreatISRView(viewer, threat, options = {}) {
  if (!viewer || viewer.isDestroyed?.()) {
    return false
  }

  const lat = Number(threat?.lat)
  const lon = Number(threat?.lon)

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return false
  }

  const normalizedOptions = normalizeFlyOptions(options)
  const profile =
    normalizedOptions.profile ??
    getThreatCameraProfile(threat, normalizedOptions.mode)
  const center = Cesium.Cartesian3.fromDegrees(lon, lat)

  // BoundingSphere gives Cesium a stable target volume to interpolate around,
  // which avoids abrupt camera snapping and keeps the move deterministic.
  const boundingSphere = new Cesium.BoundingSphere(
    center,
    ISR_CAMERA_RADIUS_METERS
  )

  const offset = new Cesium.HeadingPitchRange(
    profile.headingRadians,
    profile.flyPitchRadians,
    profile.flyRangeMeters
  )
  const settleOffset = new Cesium.HeadingPitchRange(
    profile.headingRadians,
    profile.orbitPitchRadians,
    profile.orbitRangeMeters
  )

  if (normalizedOptions.cancelExistingFlight) {
    viewer.camera.cancelFlight?.()
  }

  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
  viewer.camera.flyToBoundingSphere(boundingSphere, {
    offset,
    duration: normalizedOptions.duration ?? profile.duration ?? DEFAULT_CAMERA_DURATION_SECONDS,
    easingFunction:
      profile.easingFunction ?? Cesium.EasingFunction.QUADRATIC_IN_OUT,
    complete: () => {
      viewer.scene.requestRender?.()
      normalizedOptions.onLock?.()
      viewer.camera.flyToBoundingSphere(boundingSphere, {
        offset: settleOffset,
        duration: profile.settleDuration ?? 0.28,
        easingFunction: Cesium.EasingFunction.CUBIC_OUT,
        complete: () => {
          viewer.scene.requestRender?.()
          normalizedOptions.onComplete?.()
        }
      })
    }
  })

  return true
}

export default flyToThreatISRView
