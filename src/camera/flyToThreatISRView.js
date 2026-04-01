import * as Cesium from "cesium"

const ISR_CAMERA_RADIUS_METERS = 50000
const ISR_CAMERA_DURATION_SECONDS = 1.8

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

function getPitchRadians(seed) {
  // Pitch stays in a forward-looking band to preserve depth and horizon.
  const pitchDegrees = clamp(-48 + seed * 10, -50, -35)
  return Cesium.Math.toRadians(pitchDegrees)
}

function getRangeMeters(seed, mode) {
  const { min, max } = MODE_RANGES[mode]
  return min + (max - min) * seed
}

function normalizeFlyOptions(input) {
  if (typeof input === "string") {
    return {
      mode: resolveMode(input),
      duration: ISR_CAMERA_DURATION_SECONDS,
      onComplete: undefined,
      cancelExistingFlight: true
    }
  }

  const options = input ?? {}

  return {
    mode: resolveMode(options.mode),
    duration: options.duration ?? ISR_CAMERA_DURATION_SECONDS,
    onComplete:
      typeof options.onComplete === "function"
        ? options.onComplete
        : typeof options.complete === "function"
          ? options.complete
          : undefined,
    cancelExistingFlight: options.cancelExistingFlight !== false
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
  const seed = getThreatSeed(threat)
  const center = Cesium.Cartesian3.fromDegrees(lon, lat)

  // BoundingSphere gives Cesium a stable target volume to interpolate around,
  // which avoids abrupt camera snapping and keeps the move deterministic.
  const boundingSphere = new Cesium.BoundingSphere(
    center,
    ISR_CAMERA_RADIUS_METERS
  )

  const offset = new Cesium.HeadingPitchRange(
    getHeadingRadians(seed),
    getPitchRadians(seed),
    getRangeMeters(seed, normalizedOptions.mode)
  )

  if (normalizedOptions.cancelExistingFlight) {
    viewer.camera.cancelFlight?.()
  }

  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
  viewer.camera.flyToBoundingSphere(boundingSphere, {
    offset,
    duration: normalizedOptions.duration,
    easingFunction: Cesium.EasingFunction.QUADRATIC_IN_OUT,
    complete: () => {
      viewer.scene.requestRender?.()
      normalizedOptions.onComplete?.()
    }
  })

  return true
}

export default flyToThreatISRView
