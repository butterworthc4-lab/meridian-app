const HIGH_VELOCITY_THRESHOLD = 1

let visualIntensity = 0

function clampUnit(value) {
  return Math.max(0, Math.min(1, value))
}

function toFiniteNumber(value, fallback = 0) {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : fallback
}

function getThreatSeverity(threat) {
  return Math.max(
    0,
    Math.min(100, toFiniteNumber(threat?.severity, toFiniteNumber(threat?.priorityScore, 0)))
  )
}

function getThreatVelocity(threat) {
  return Math.max(0, toFiniteNumber(threat?.meta?.velocity, 0))
}

export function getVisualIntensity() {
  return visualIntensity
}

export function setVisualIntensity(nextIntensity) {
  visualIntensity = clampUnit(toFiniteNumber(nextIntensity, 0))
  return visualIntensity
}

export function computeVisualIntensity(threats) {
  if (!Array.isArray(threats) || threats.length === 0) {
    return setVisualIntensity(0)
  }

  let highestSeverity = 0
  let highestVelocity = 0

  for (let i = 0; i < threats.length; i += 1) {
    const threat = threats[i]
    highestSeverity = Math.max(highestSeverity, getThreatSeverity(threat))
    highestVelocity = Math.max(highestVelocity, getThreatVelocity(threat))
  }

  let nextIntensity = Math.min(1, highestSeverity / 100)

  if (highestVelocity >= HIGH_VELOCITY_THRESHOLD) {
    nextIntensity += highestVelocity * 0.2
  }

  return setVisualIntensity(nextIntensity)
}

export default {
  computeVisualIntensity,
  getVisualIntensity,
  setVisualIntensity
}
