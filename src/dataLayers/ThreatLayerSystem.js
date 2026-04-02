import * as Cesium from "cesium"

import { createCameraDirector } from "../camera/CameraDirector"

const THREAT_COLORS = {
  military: new Cesium.Color(0.65, 0.07, 0.07, 0.55),
  economic: new Cesium.Color(0.85, 0.45, 0.05, 0.55),
  cyber: new Cesium.Color(0.45, 0.1, 0.6, 0.55),
  political: new Cesium.Color(0.85, 0.85, 0.85, 0.45),
  natural: new Cesium.Color(0.75, 0.4, 0.15, 0.55)
}

const THREAT_STATES = {
  ACTIVE: "ACTIVE",
  ESCALATING: "ESCALATING",
  STABILIZING: "STABILIZING",
  DORMANT: "DORMANT"
}

const THREAT_UPDATE_INTERVAL_MS = 10000
const THREAT_INTEL_POLL_INTERVAL_MS = 20000
const THREAT_INTEL_ENDPOINTS = [
  "http://localhost:3000/intel",
  "http://localhost:4000/intel"
]

const THREAT_PULSE_SHADER = `
  uniform vec4 color;
  uniform float time;
  uniform float pulseSpeed;
  uniform float ringBoost;
  uniform float alphaScale;
  uniform float pulseStrength;
  uniform float u_scale;
  uniform float u_alphaMultiplier;
  uniform float u_pulseIntensity;

  czm_material czm_getMaterial(czm_materialInput materialInput)
  {
      czm_material material = czm_getDefaultMaterial(materialInput);

      vec2 st = (materialInput.st - vec2(0.5)) / max(u_scale, 0.0001);
      float dist = length(st) * 2.0;

      float baseGlow = smoothstep(1.0, 0.18, dist);
      float ring = smoothstep(0.46, 0.48, dist) - smoothstep(0.48, 0.50, dist);

      float pulse = sin(time * pulseSpeed) * 0.5 + 0.5;
      float waveRadius = 0.28 + pulse * 0.42;
      float pulseWave =
        (smoothstep(waveRadius - 0.035, waveRadius, dist) -
        smoothstep(waveRadius, waveRadius + 0.035, dist)) *
        pulseStrength *
        u_pulseIntensity;
      float softEdge = 1.0 - smoothstep(0.90, 1.02, dist);

      float alpha =
        (baseGlow * 0.34 + ring * (0.92 * ringBoost) + pulseWave * 0.52) *
        alphaScale *
        u_alphaMultiplier *
        softEdge;

      material.diffuse = color.rgb;
      material.alpha = clamp(alpha, 0.0, 1.0) * color.a;

      return material;
  }
`

function cloneColor(color, alpha = color.alpha) {
  return new Cesium.Color(color.red, color.green, color.blue, alpha)
}

function syncColor(targetColor, sourceColor, alpha = sourceColor.alpha) {
  if (targetColor) {
    targetColor.red = sourceColor.red
    targetColor.green = sourceColor.green
    targetColor.blue = sourceColor.blue
    targetColor.alpha = alpha
    return targetColor
  }

  return cloneColor(sourceColor, alpha)
}

function clampSeverity(severity) {
  return Math.max(0, Math.min(100, Math.round(severity)))
}

function getRandomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function getThreatStateForSeverity(severity) {
  if (severity <= 15) {
    return THREAT_STATES.DORMANT
  }

  if (severity < 40) {
    return THREAT_STATES.STABILIZING
  }

  if (severity > 85) {
    return THREAT_STATES.ESCALATING
  }

  return THREAT_STATES.ACTIVE
}

function getThreatTrend(delta, state) {
  if (delta > 0) {
    return "\u2191"
  }

  if (delta < 0) {
    return "\u2193"
  }

  if (state === THREAT_STATES.ESCALATING) {
    return "\u2191"
  }

  if (state === THREAT_STATES.STABILIZING || state === THREAT_STATES.DORMANT) {
    return "\u2193"
  }

  return "\u2192"
}

function getThreatVisualState(state) {
  switch (state) {
    case THREAT_STATES.ESCALATING:
      return {
        pulseSpeed: 1.45,
        ringBoost: 1.22,
        alphaScale: 1.08,
        pulseStrength: 1.1
      }
    case THREAT_STATES.STABILIZING:
      return {
        pulseSpeed: 0.85,
        ringBoost: 0.92,
        alphaScale: 0.82,
        pulseStrength: 0.78
      }
    case THREAT_STATES.DORMANT:
      return {
        pulseSpeed: 0.3,
        ringBoost: 0.72,
        alphaScale: 0.52,
        pulseStrength: 0.28
      }
    case THREAT_STATES.ACTIVE:
    default:
      return {
        pulseSpeed: 1.0,
        ringBoost: 1.0,
        alphaScale: 1.0,
        pulseStrength: 0.95
      }
  }
}

function createThreatMaterial(threatColor, threatState) {
  const visualState = getThreatVisualState(threatState)

  return new Cesium.Material({
    translucent: true,
    fabric: {
      type: "ThreatPulse",
      uniforms: {
        color: cloneColor(threatColor),
        time: 0.0,
        pulseSpeed: visualState.pulseSpeed,
        ringBoost: visualState.ringBoost,
        alphaScale: visualState.alphaScale,
        pulseStrength: visualState.pulseStrength,
        u_scale: 1.0,
        u_alphaMultiplier: 1.0,
        u_pulseIntensity: 1.0
      },
      source: THREAT_PULSE_SHADER
    }
  })
}

function getStrategicImpact(threatData) {
  const severityBand =
    threatData.severity >= 80
      ? "Severe"
      : threatData.severity >= 50
        ? "Elevated"
        : "Managed"

  switch (threatData.type) {
    case "military":
      return `${severityBand} force-posture instability with elevated escalation exposure across the operating region.`
    case "economic":
      return `${severityBand} pressure on trade confidence, capital flows, and strategic supply continuity.`
    case "cyber":
      return `${severityBand} exposure across digital infrastructure, communications, and mission systems.`
    case "political":
      return `${severityBand} governance friction with likely coalition and diplomatic spillover.`
    case "natural":
      return `${severityBand} disruption to logistics, civil resilience, and humanitarian response lanes.`
    default:
      return "Threat impact assessment pending analyst refinement."
  }
}

function getConfidenceLevel(severity) {
  if (severity >= 80) {
    return "HIGH"
  }

  if (severity >= 50) {
    return "MODERATE"
  }

  return "LOW"
}

function formatThreatType(type) {
  return type.toUpperCase()
}

function formatTimestamp(timestamp) {
  if (!timestamp) {
    return "UNKNOWN"
  }

  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return String(timestamp)
  }

  return date.toISOString().replace("T", " ").replace("Z", " UTC")
}

function formatIntelDisplay(threatData) {
  const headline = String(threatData?.intel?.headline ?? "").trim()
  const details = Array.isArray(threatData?.intel?.details)
    ? threatData.intel.details
        .filter((detail) => typeof detail === "string" && detail.trim())
        .map((detail) => `- ${detail.trim()}`)
    : []

  if (headline && details.length > 0) {
    return [headline, ...details].join("\n")
  }

  if (headline) {
    return headline
  }

  return threatData?.description ?? "Operational summary pending."
}

function normalizeMediaUrl(mediaUrl) {
  const normalizedMediaUrl = String(mediaUrl ?? "").trim()
  return /^https?:\/\//i.test(normalizedMediaUrl) ? normalizedMediaUrl : ""
}

function getMediaKind(mediaUrl) {
  const normalizedMediaUrl = normalizeMediaUrl(mediaUrl).split("?")[0].toLowerCase()

  if (
    normalizedMediaUrl.endsWith(".mp4") ||
    normalizedMediaUrl.endsWith(".webm") ||
    normalizedMediaUrl.endsWith(".ogg") ||
    normalizedMediaUrl.endsWith(".mov") ||
    normalizedMediaUrl.endsWith(".m4v") ||
    normalizedMediaUrl.endsWith(".m3u8")
  ) {
    return "video"
  }

  return "image"
}

function toCssColor(color, alpha = color.alpha) {
  const r = Math.round(color.red * 255)
  const g = Math.round(color.green * 255)
  const b = Math.round(color.blue * 255)

  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export class ThreatLayerSystem {
  constructor(viewer) {
    this.viewer = viewer
    this.destroyed = false
    this.enabled = false
    this.activeCategories = {
      military: true,
      economic: true,
      cyber: true,
      political: true,
      natural: true
    }
    this.threats = []
    this.threatById = new Map()
    this.primitives = []
    this.threatMeta = new Map()
    this.primitiveState = new Map()
    this.threatPrimitiveById = new Map()
    this.selectedPrimitive = null
    this.selectedThreat = null
    this.selectedThreatId = null
    this.overviewMode = false
    this.defaultCameraView = {
      destination: this.viewer.camera.position.clone(),
      orientation: {
        heading: this.viewer.camera.heading,
        pitch: this.viewer.camera.pitch,
        roll: this.viewer.camera.roll
      }
    }
    this.cameraDirector = createCameraDirector(this.viewer)
    this.cameraDirector.showThreatPanel = (threat) => {
      this.presentThreatIntel(threat)
    }
    this.collapsedCategories = new Map()
    this.menuSections = new Map()
    this.menuItems = new Map()
    this.alertOverlay = this.createAlertOverlay()
    this.panel = this.createThreatPanel()
    this.menu = this.createThreatMenu()
    this.handleCinematicFocus = null
    this.handleAlertOverlay = null
    this.intelEndpoints = THREAT_INTEL_ENDPOINTS
    this.lastIntelFetchAt = 0
    this.intelFetchPromise = null

    if (typeof window !== "undefined") {
      this.handleCinematicFocus = (event) => {
        const threatId =
          event?.detail?.threatId ??
          event?.detail?.threat?.id ??
          null

        if (!threatId) {
          return
        }

        this.presentThreatIntel(threatId)
      }

      window.addEventListener(
        "meridian:cinematic-focus",
        this.handleCinematicFocus
      )

      this.handleAlertOverlay = (event) => {
        const action = event?.detail?.action ?? "show"

        if (action === "hide") {
          this.hideAlertOverlay()
          return
        }

        this.showAlertOverlay(event?.detail ?? {})
      }

      window.addEventListener(
        "meridian:alert-overlay",
        this.handleAlertOverlay
      )
    }

    this.handleTick = (clock) => {
      this.cameraDirector.update(clock.currentTime.secondsOfDay)

      if (!this.enabled || this.primitives.length === 0) {
        return
      }

      const time = clock.currentTime.secondsOfDay

      for (let i = 0; i < this.primitives.length; i += 1) {
        this.primitives[i].material.uniforms.time = time
      }
    }

    this.viewer.clock.onTick.addEventListener(this.handleTick)

    this.clickHandler = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas)
    this.clickHandler.setInputAction((click) => {
      if (!this.enabled) {
        return
      }

      const picked = this.viewer.scene.pick(click.position)

      if (picked && picked.primitive) {
        const threatData = this.threatMeta.get(picked.primitive)

        if (threatData) {
          this.selectThreat(picked.primitive, threatData)
          return
        }
      }

      this.clearSelection()
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

    this.stateInterval = setInterval(() => {
      this.updateThreatStates()
      this.maybeRefreshIntel()
    }, THREAT_UPDATE_INTERVAL_MS)

    this.updateThreatMenu()
  }

  enable() {
    if (this.enabled) {
      return
    }

    this.enabled = true
    this.showThreatMenu()
    this.renderActiveThreats()
    this.maybeRefreshIntel(true)
  }

  disable() {
    if (!this.enabled && this.primitives.length === 0) {
      return
    }

    this.enabled = false
    this.clearSelection()
    this.removePrimitives()
    this.hideThreatMenu()
  }

  toggleCategory(type) {
    if (!(type in this.activeCategories)) {
      return
    }

    this.activeCategories[type] = !this.activeCategories[type]

    if (this.enabled) {
      this.renderActiveThreats()
    }
  }

  async fetchIntel() {
    for (let i = 0; i < this.intelEndpoints.length; i += 1) {
      const endpoint = this.intelEndpoints[i]

      try {
        const response = await fetch(endpoint, {
          headers: {
            Accept: "application/json"
          }
        })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const payload = await response.json()
        return Array.isArray(payload) ? payload : []
      } catch (error) {
        const isLastEndpoint = i === this.intelEndpoints.length - 1
        if (!isLastEndpoint) {
          continue
        }

        const message = error instanceof Error ? error.message : String(error)
        console.warn(`[ThreatLayerSystem] intel fetch failed: ${message}`)
        return []
      }
    }

    return []
  }

  maybeRefreshIntel(force = false) {
    if (this.destroyed || !this.enabled) {
      return this.intelFetchPromise
    }

    const now = Date.now()
    if (
      !force &&
      now - this.lastIntelFetchAt < THREAT_INTEL_POLL_INTERVAL_MS
    ) {
      return this.intelFetchPromise
    }

    if (this.intelFetchPromise) {
      return this.intelFetchPromise
    }

    this.lastIntelFetchAt = now
    this.intelFetchPromise = (async () => {
      const intelItems = await this.fetchIntel()

      if (this.destroyed || intelItems.length === 0) {
        return 0
      }

      return this.updateThreatsFromIntel(intelItems)
    })().finally(() => {
      this.intelFetchPromise = null
    })

    return this.intelFetchPromise
  }

  updateThreatsFromIntel(intelItems) {
    if (!Array.isArray(intelItems) || intelItems.length === 0) {
      return 0
    }

    const now = new Date().toISOString()
    let changes = 0
    let selectedThreatChanged = false

    for (let i = 0; i < intelItems.length; i += 1) {
      const intelItem = intelItems[i]
      const lat = Number(intelItem?.lat)
      const lon = Number(intelItem?.lon)
      const type = intelItem?.type ?? intelItem?.category
      const severity = clampSeverity(
        Number(intelItem?.severity ?? intelItem?.priorityScore ?? 0)
      )

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        !(type in this.activeCategories)
      ) {
        continue
      }

      const id = String(
        intelItem?.id ??
          `${type}-${intelItem?.region ?? "region"}-${lat}-${lon}`
      )
      const existingThreat = this.threatById.get(id)

      if (!existingThreat) {
        this.addThreat({
          id,
          lat,
          lon,
          type,
          severity,
          region: intelItem?.region,
          description:
            intelItem?.description ??
            intelItem?.title ??
            "Operational summary pending.",
          timestamp: intelItem?.timestamp ?? now,
          lastUpdated: now,
          title: intelItem?.title,
          source: intelItem?.source,
          mediaUrl: intelItem?.mediaUrl,
          intel: intelItem?.intel ?? null,
          priorityScore: Number.isFinite(Number(intelItem?.priorityScore))
            ? Number(intelItem.priorityScore)
            : undefined
        })
        changes += 1
        continue
      }

      const previousSeverity = existingThreat.severity
      const nextSeverity = clampSeverity(Math.max(previousSeverity, severity))
      const nextState = getThreatStateForSeverity(nextSeverity)

      existingThreat.type = type
      existingThreat.severity = nextSeverity
      existingThreat.state = nextState
      existingThreat.confidence = getConfidenceLevel(nextSeverity)
      existingThreat.timestamp = intelItem?.timestamp ?? existingThreat.timestamp
      existingThreat.lastUpdated = now
      existingThreat.title = intelItem?.title ?? existingThreat.title
      existingThreat.source = intelItem?.source ?? existingThreat.source
       existingThreat.mediaUrl =
        normalizeMediaUrl(intelItem?.mediaUrl) || existingThreat.mediaUrl || ""
      existingThreat.region = intelItem?.region ?? existingThreat.region
      existingThreat.intel = intelItem?.intel ?? existingThreat.intel ?? null
      existingThreat.description =
        intelItem?.description ??
        intelItem?.title ??
        existingThreat.description
      existingThreat.priorityScore = Number.isFinite(
        Number(intelItem?.priorityScore)
      )
        ? Number(intelItem.priorityScore)
        : existingThreat.priorityScore
      existingThreat.trend = getThreatTrend(
        nextSeverity - previousSeverity,
        nextState
      )

      if (nextSeverity !== previousSeverity) {
        changes += 1
      }

      const primitive = this.threatPrimitiveById.get(existingThreat.id)
      if (primitive) {
        const primitiveState = this.primitiveState.get(primitive)
        if (primitiveState && THREAT_COLORS[existingThreat.type]) {
          primitiveState.baseColor = THREAT_COLORS[existingThreat.type]
        }

        this.applyThreatVisualState(
          primitive,
          existingThreat,
          primitive === this.selectedPrimitive
        )
      }

      if (this.selectedThreatId === existingThreat.id) {
        selectedThreatChanged = true
      }
    }

    if (changes > 0) {
      this.updateThreatMenu()
    }

    if (selectedThreatChanged && this.selectedThreatId) {
      const selectedThreat = this.threatById.get(this.selectedThreatId)
      if (selectedThreat) {
        this.selectedThreat = selectedThreat
        this.showThreatPanel(selectedThreat)
      }
    }

    return changes
  }

  addThreat(threat) {
    if (!this.isValidThreat(threat)) {
      return
    }

    const id =
      threat.id ?? `THR-${String(this.threats.length + 1).padStart(3, "0")}`

    if (this.threatById.has(id)) {
      return
    }

    const severity = clampSeverity(threat.severity)
    const timestamp = threat.timestamp ?? new Date().toISOString()
    const state = threat.state ?? getThreatStateForSeverity(severity)

    const normalizedThreat = {
      id,
      lat: threat.lat,
      lon: threat.lon,
      type: threat.type,
      severity,
      region: threat.region ?? "UNSPECIFIED REGION",
      description: threat.description ?? "Operational summary pending.",
      timestamp,
      confidence: threat.confidence ?? getConfidenceLevel(severity),
      state,
      lastUpdated: threat.lastUpdated ?? timestamp,
      trend: threat.trend ?? getThreatTrend(0, state),
      title: threat.title ?? threat.region ?? "UNSPECIFIED EVENT",
      source: threat.source ?? "intel-feed",
      mediaUrl: normalizeMediaUrl(threat.mediaUrl),
      intel: threat.intel ?? null,
      priorityScore: Number.isFinite(Number(threat.priorityScore))
        ? Number(threat.priorityScore)
        : severity
    }

    this.threats.push(normalizedThreat)
    this.threatById.set(normalizedThreat.id, normalizedThreat)
    this.updateThreatMenu()

    if (this.enabled && this.activeCategories[normalizedThreat.type]) {
      this.primitives.push(this.createThreatPrimitive(normalizedThreat))
    }
  }

  clear() {
    this.clearSelection()
    this.removePrimitives()
    this.threats = []
    this.threatById.clear()
    this.updateThreatMenu()
  }

  renderActiveThreats() {
    this.clearSelection()
    this.removePrimitives()

    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]

      if (!this.activeCategories[threat.type]) {
        continue
      }

      this.primitives.push(this.createThreatPrimitive(threat))
    }
  }

  updateThreatStates() {
    if (this.threats.length === 0) {
      return
    }

    const now = new Date().toISOString()
    let hasThreatChanges = false
    let selectedThreatChanged = false

    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]
      const previousSeverity = threat.severity

      if (threat.state === THREAT_STATES.ESCALATING) {
        threat.severity = clampSeverity(threat.severity + getRandomInt(1, 3))
      } else if (threat.state === THREAT_STATES.STABILIZING) {
        threat.severity = clampSeverity(threat.severity - getRandomInt(1, 2))
      } else if (threat.state === THREAT_STATES.ACTIVE) {
        threat.severity = clampSeverity(threat.severity + getRandomInt(-1, 1))
      }

      threat.state = getThreatStateForSeverity(threat.severity)
      threat.confidence = getConfidenceLevel(threat.severity)
      threat.timestamp = now
      threat.lastUpdated = now
      threat.trend = getThreatTrend(threat.severity - previousSeverity, threat.state)

      if (threat.severity !== previousSeverity || threat.trend !== "\u2192") {
        hasThreatChanges = true
      }

      const primitive = this.threatPrimitiveById.get(threat.id)
      if (primitive) {
        this.applyThreatVisualState(
          primitive,
          threat,
          primitive === this.selectedPrimitive
        )
      }

      if (this.selectedThreatId === threat.id) {
        selectedThreatChanged = true
      }
    }

    if (hasThreatChanges) {
      this.updateThreatMenu()
    }

    if (selectedThreatChanged && this.selectedThreatId) {
      const selectedThreat = this.threatById.get(this.selectedThreatId)
      if (selectedThreat) {
        this.selectedThreat = selectedThreat
        this.showThreatPanel(selectedThreat)
      }
    }
  }

  createThreatPrimitive(threat) {
    const geometry = new Cesium.CircleGeometry({
      center: Cesium.Cartesian3.fromDegrees(threat.lon, threat.lat),
      radius: 60000 + threat.severity * 1000,
      height: 2000,
      vertexFormat: Cesium.MaterialAppearance.VERTEX_FORMAT
    })

    const baseColor = THREAT_COLORS[threat.type]
    const material = createThreatMaterial(baseColor, threat.state)

    const primitive = new Cesium.Primitive({
      geometryInstances: new Cesium.GeometryInstance({
        geometry
      }),
      appearance: new Cesium.MaterialAppearance({
        material,
        translucent: true,
        faceForward: true,
        closed: false
      }),
      asynchronous: false,
      allowPicking: true
    })

    this.viewer.scene.primitives.add(primitive)

    this.threatMeta.set(primitive, threat)

    this.primitiveState.set(primitive, {
      material,
      baseColor
    })
    this.threatPrimitiveById.set(threat.id, primitive)
    this.applyThreatVisualState(primitive, threat, false)

    return {
      primitive,
      material
    }
  }

  applyThreatVisualState(primitive, threat, isSelected) {
    const primitiveState = this.primitiveState.get(primitive)
    if (!primitiveState) {
      return
    }

    const uniforms = primitiveState.material.uniforms
    const visualState = getThreatVisualState(threat.state)
    const alphaBoost = isSelected ? 0.12 : 0
    const ringBoost = isSelected ? 0.14 : 0
    const alphaScaleBoost = isSelected ? 0.06 : 0

    uniforms.color = syncColor(
      uniforms.color,
      primitiveState.baseColor,
      Math.min(primitiveState.baseColor.alpha + alphaBoost, 0.95)
    )
    uniforms.pulseSpeed = visualState.pulseSpeed
    uniforms.ringBoost = visualState.ringBoost + ringBoost
    uniforms.alphaScale = visualState.alphaScale + alphaScaleBoost
    uniforms.pulseStrength = visualState.pulseStrength
    this.applyOverviewUniforms(uniforms)
  }

  applyOverviewUniforms(uniforms) {
    if (!uniforms) {
      return
    }

    if (this.overviewMode) {
      uniforms.u_scale = 0.45
      uniforms.u_alphaMultiplier = 0.65
      uniforms.u_pulseIntensity = 0.7
      return
    }

    uniforms.u_scale = 1.0
    uniforms.u_alphaMultiplier = 1.0
    uniforms.u_pulseIntensity = 1.0
  }

  setOverviewMode(enabled) {
    this.overviewMode = enabled

    this.primitives.forEach((entry) => {
      const uniforms =
        entry?.material?.uniforms ??
        entry?.primitive?.appearance?.material?.uniforms ??
        entry?.appearance?.material?.uniforms

      this.applyOverviewUniforms(uniforms)
    })
  }

  selectThreat(primitive, threatData) {
    if (this.selectedThreatId === threatData.id) {
      this.clearSelection()
      return
    }

    if (this.selectedPrimitive && this.selectedPrimitive !== primitive) {
      this.resetSelectedHighlight()
    }

    this.selectedPrimitive = primitive
    this.selectedThreat = threatData
    this.selectedThreatId = threatData.id

    this.applyThreatVisualState(primitive, threatData, true)
    this.cameraDirector.requestFocus(threatData, "medium")

    this.highlightThreatMenuItem(threatData.id)
    this.showThreatPanel(threatData)
  }

  presentThreatIntel(threatOrId) {
    const threatId =
      typeof threatOrId === "object" && threatOrId !== null
        ? threatOrId.id
        : threatOrId
    const threatData =
      this.threatById.get(threatId) ??
      (typeof threatOrId === "object" ? threatOrId : null)

    if (!threatData) {
      return
    }

    const primitive = this.threatPrimitiveById.get(threatData.id) ?? null

    if (this.selectedPrimitive && this.selectedPrimitive !== primitive) {
      this.resetSelectedHighlight()
    }

    this.selectedPrimitive = primitive
    this.selectedThreat = threatData
    this.selectedThreatId = threatData.id

    if (primitive) {
      this.applyThreatVisualState(primitive, threatData, true)
    }

    this.highlightThreatMenuItem(threatData.id)
    this.showThreatPanel(threatData)
    this.viewer.scene.requestRender?.()
  }

  clearSelection() {
    this.cameraDirector.clearFocus()
    this.resetSelectedHighlight()
    this.selectedPrimitive = null
    this.selectedThreat = null
    this.selectedThreatId = null
    this.highlightThreatMenuItem(null)
    this.hideThreatPanel()
  }

  resetSelectedHighlight() {
    if (!this.selectedPrimitive || !this.selectedThreat) {
      return
    }

    this.applyThreatVisualState(this.selectedPrimitive, this.selectedThreat, false)
  }

  createThreatPanel() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const panel = document.createElement("div")
    panel.id = "threat-brief-panel"
    panel.style.position = "absolute"
    panel.style.top = "80px"
    panel.style.right = "20px"
    panel.style.width = "360px"
    panel.style.padding = "18px"
    panel.style.background = "rgba(6, 12, 10, 0.86)"
    panel.style.border = "1px solid rgba(88, 176, 122, 0.28)"
    panel.style.borderLeft = "3px solid rgba(118, 229, 158, 0.62)"
    panel.style.boxShadow = "0 20px 40px rgba(0, 0, 0, 0.32)"
    panel.style.backdropFilter = "blur(8px)"
    panel.style.color = "rgba(229, 239, 232, 0.94)"
    panel.style.fontFamily = "Consolas, 'Courier New', monospace"
    panel.style.letterSpacing = "0.04em"
    panel.style.zIndex = "9950"
    panel.style.pointerEvents = "auto"
    panel.style.display = "none"

    const header = document.createElement("div")
    header.textContent = "CLASSIFIED BRIEF"
    header.style.fontSize = "13px"
    header.style.fontWeight = "700"
    header.style.color = "rgba(170, 255, 200, 0.95)"
    header.style.marginBottom = "16px"
    header.style.textTransform = "uppercase"
    panel.appendChild(header)

    const makeField = (label) => {
      const wrapper = document.createElement("div")
      wrapper.style.marginBottom = "12px"

      const title = document.createElement("div")
      title.textContent = label
      title.style.fontSize = "10px"
      title.style.opacity = "0.55"
      title.style.marginBottom = "4px"
      title.style.textTransform = "uppercase"

      const value = document.createElement("div")
      value.style.fontSize = "12px"
      value.style.lineHeight = "1.45"
      value.style.whiteSpace = "pre-wrap"

      wrapper.appendChild(title)
      wrapper.appendChild(value)
      panel.appendChild(wrapper)

      return value
    }

    const fields = {
      type: makeField("Threat Type"),
      state: makeField("Threat State"),
      severity: makeField("Severity Level"),
      riskLevel: makeField("Risk Level"),
      region: makeField("Region"),
      timestamp: makeField("Timestamp"),
      lastUpdated: makeField("Last Updated"),
      trend: makeField("Escalation Trend"),
      summary: makeField("Intel Summary"),
      impact: null,
      confidence: null,
      media: null
    }

    const mediaWrapper = document.createElement("div")
    mediaWrapper.style.marginBottom = "12px"
    mediaWrapper.style.display = "none"

    const mediaLabel = document.createElement("div")
    mediaLabel.textContent = "Media Preview"
    mediaLabel.style.fontSize = "10px"
    mediaLabel.style.opacity = "0.55"
    mediaLabel.style.marginBottom = "6px"
    mediaLabel.style.textTransform = "uppercase"

    const mediaFrame = document.createElement("button")
    mediaFrame.type = "button"
    mediaFrame.style.width = "100%"
    mediaFrame.style.padding = "0"
    mediaFrame.style.border = "1px solid rgba(118, 229, 158, 0.18)"
    mediaFrame.style.borderRadius = "3px"
    mediaFrame.style.background = "rgba(4, 10, 8, 0.7)"
    mediaFrame.style.cursor = "pointer"
    mediaFrame.style.overflow = "hidden"

    const mediaViewport = document.createElement("div")
    mediaViewport.style.position = "relative"
    mediaViewport.style.width = "100%"
    mediaViewport.style.height = "128px"
    mediaViewport.style.background = "rgba(0, 0, 0, 0.24)"

    const mediaImage = document.createElement("img")
    mediaImage.alt = "Threat media preview"
    mediaImage.loading = "lazy"
    mediaImage.style.width = "100%"
    mediaImage.style.height = "100%"
    mediaImage.style.objectFit = "cover"
    mediaImage.style.display = "none"

    const mediaVideo = document.createElement("video")
    mediaVideo.muted = true
    mediaVideo.autoplay = true
    mediaVideo.loop = true
    mediaVideo.playsInline = true
    mediaVideo.preload = "metadata"
    mediaVideo.style.width = "100%"
    mediaVideo.style.height = "100%"
    mediaVideo.style.objectFit = "cover"
    mediaVideo.style.display = "none"

    const mediaFallback = document.createElement("div")
    mediaFallback.textContent = "Preview unavailable"
    mediaFallback.style.display = "none"
    mediaFallback.style.position = "absolute"
    mediaFallback.style.inset = "0"
    mediaFallback.style.alignItems = "center"
    mediaFallback.style.justifyContent = "center"
    mediaFallback.style.fontSize = "11px"
    mediaFallback.style.color = "rgba(214, 232, 220, 0.72)"
    mediaFallback.style.letterSpacing = "0.05em"
    mediaFallback.style.textTransform = "uppercase"

    const mediaHint = document.createElement("div")
    mediaHint.style.marginTop = "6px"
    mediaHint.style.fontSize = "10px"
    mediaHint.style.opacity = "0.52"
    mediaHint.style.textAlign = "center"
    mediaHint.style.lineHeight = "1.35"

    mediaViewport.appendChild(mediaImage)
    mediaViewport.appendChild(mediaVideo)
    mediaViewport.appendChild(mediaFallback)
    mediaFrame.appendChild(mediaViewport)
    mediaWrapper.appendChild(mediaLabel)
    mediaWrapper.appendChild(mediaFrame)
    mediaWrapper.appendChild(mediaHint)
    panel.appendChild(mediaWrapper)

    fields.media = {
      wrapper: mediaWrapper,
      frame: mediaFrame,
      viewport: mediaViewport,
      image: mediaImage,
      video: mediaVideo,
      fallback: mediaFallback,
      hint: mediaHint
    }
    fields.impact = makeField("Strategic Impact")
    fields.confidence = makeField("Confidence")

    const mediaState = {
      url: "",
      kind: "image",
      expanded: false,
      previewFailed: false
    }

    mediaImage.addEventListener("load", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = false
      this.panel.fields.media.fallback.style.display = "none"
      this.applyThreatPanelMediaLayout()
    })

    mediaImage.addEventListener("error", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = true
      this.panel.fields.media.image.style.display = "none"
      this.panel.fields.media.fallback.style.display = "flex"
      this.applyThreatPanelMediaLayout()
    })

    mediaVideo.addEventListener("loadeddata", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = false
      this.panel.fields.media.fallback.style.display = "none"
      this.applyThreatPanelMediaLayout()
      this.panel.fields.media.video.play().catch(() => {})
    })

    mediaVideo.addEventListener("error", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = true
      this.panel.fields.media.video.pause()
      this.panel.fields.media.video.style.display = "none"
      this.panel.fields.media.fallback.style.display = "flex"
      this.applyThreatPanelMediaLayout()
    })

    mediaFrame.addEventListener("click", () => {
      this.toggleThreatPanelMediaExpansion()
    })

    container.appendChild(panel)

    return {
      root: panel,
      fields,
      mediaState
    }
  }

  createThreatMenu() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const menu = document.createElement("div")
    menu.id = "threat-menu"
    menu.style.position = "absolute"
    menu.style.top = "80px"
    menu.style.left = "24px"
    menu.style.width = "320px"
    menu.style.maxHeight = "calc(100vh - 120px)"
    menu.style.overflowY = "auto"
    menu.style.background = "rgba(7, 13, 12, 0.88)"
    menu.style.border = "1px solid rgba(92, 170, 118, 0.26)"
    menu.style.borderLeft = "3px solid rgba(118, 229, 158, 0.48)"
    menu.style.boxShadow = "0 18px 36px rgba(0, 0, 0, 0.28)"
    menu.style.color = "rgba(229, 239, 232, 0.92)"
    menu.style.fontFamily = "Consolas, 'Courier New', monospace"
    menu.style.letterSpacing = "0.04em"
    menu.style.zIndex = "9940"
    menu.style.pointerEvents = "auto"
    menu.style.display = "none"

    const header = document.createElement("div")
    header.textContent = "THREAT COMMAND"
    header.style.padding = "16px 18px 14px"
    header.style.borderBottom = "1px solid rgba(92, 170, 118, 0.16)"
    header.style.fontSize = "13px"
    header.style.fontWeight = "700"
    header.style.color = "rgba(170, 255, 200, 0.95)"
    header.style.textTransform = "uppercase"
    menu.appendChild(header)

    const body = document.createElement("div")
    body.style.padding = "8px 0"
    menu.appendChild(body)

    container.appendChild(menu)

    return {
      root: menu,
      body
    }
  }

  ensureMenuSection(type) {
    if (this.menuSections.has(type)) {
      return this.menuSections.get(type)
    }

    const section = document.createElement("div")
    section.style.borderBottom = "1px solid rgba(92, 170, 118, 0.08)"

    const header = document.createElement("button")
    header.type = "button"
    header.style.width = "100%"
    header.style.padding = "12px 18px"
    header.style.border = "none"
    header.style.background = "transparent"
    header.style.color = "rgba(229, 239, 232, 0.88)"
    header.style.display = "flex"
    header.style.alignItems = "center"
    header.style.justifyContent = "space-between"
    header.style.fontFamily = "inherit"
    header.style.fontSize = "11px"
    header.style.cursor = "pointer"
    header.style.textTransform = "uppercase"
    header.style.letterSpacing = "0.08em"

    const title = document.createElement("span")
    title.textContent = formatThreatType(type)

    const count = document.createElement("span")
    count.style.opacity = "0.55"

    header.appendChild(title)
    header.appendChild(count)
    section.appendChild(header)

    const list = document.createElement("div")
    list.style.display = this.collapsedCategories.get(type) === true ? "none" : "block"
    section.appendChild(list)

    header.addEventListener("click", () => {
      const nextCollapsed = !(this.collapsedCategories.get(type) === true)
      this.collapsedCategories.set(type, nextCollapsed)
      list.style.display = nextCollapsed ? "none" : "block"
    })

    const sectionState = {
      root: section,
      title,
      count,
      list
    }

    this.menuSections.set(type, sectionState)

    return sectionState
  }

  ensureMenuItem(threat) {
    if (this.menuItems.has(threat.id)) {
      return this.menuItems.get(threat.id)
    }

    const item = document.createElement("button")
    item.type = "button"
    item.style.width = "100%"
    item.style.padding = "11px 18px"
    item.style.border = "none"
    item.style.borderLeft = "2px solid transparent"
    item.style.background = "transparent"
    item.style.color = "rgba(229, 239, 232, 0.9)"
    item.style.display = "flex"
    item.style.alignItems = "center"
    item.style.justifyContent = "space-between"
    item.style.gap = "12px"
    item.style.fontFamily = "inherit"
    item.style.cursor = "pointer"
    item.style.textAlign = "left"

    item.addEventListener("mouseenter", () => {
      if (this.selectedThreat?.id !== threat.id) {
        item.style.background = "rgba(118, 229, 158, 0.08)"
      }
    })

    item.addEventListener("mouseleave", () => {
      if (this.selectedThreat?.id !== threat.id) {
        item.style.background = "transparent"
      }
    })

    item.addEventListener("click", () => {
      const primitive = this.threatPrimitiveById.get(threat.id)
      const threatData = this.threatById.get(threat.id)

      if (primitive && threatData) {
        this.selectThreat(primitive, threatData)
      }
    })

    const left = document.createElement("div")
    left.style.display = "flex"
    left.style.alignItems = "center"
    left.style.gap = "10px"
    left.style.minWidth = "0"

    const dot = document.createElement("span")
    dot.style.width = "8px"
    dot.style.height = "8px"
    dot.style.flex = "0 0 auto"

    const name = document.createElement("span")
    name.style.fontSize = "12px"
    name.style.whiteSpace = "nowrap"
    name.style.overflow = "hidden"
    name.style.textOverflow = "ellipsis"

    left.appendChild(dot)
    left.appendChild(name)

    const severity = document.createElement("span")
    severity.style.fontSize = "11px"
    severity.style.opacity = "0.72"
    severity.style.flex = "0 0 auto"

    item.appendChild(left)
    item.appendChild(severity)

    const menuItem = {
      root: item,
      name,
      dot,
      severity
    }

    this.menuItems.set(threat.id, menuItem)

    return menuItem
  }

  updateThreatMenu() {
    if (!this.menu) {
      return
    }

    const groupedThreats = new Map()
    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]

      if (!groupedThreats.has(threat.type)) {
        groupedThreats.set(threat.type, [])
      }

      groupedThreats.get(threat.type).push(threat)
    }

    const orderedCategories = Object.keys(this.activeCategories).filter((type) =>
      groupedThreats.has(type)
    )
    const activeTypes = new Set()
    const activeThreatIds = new Set()

    for (let i = 0; i < orderedCategories.length; i += 1) {
      const type = orderedCategories[i]
      const section = this.ensureMenuSection(type)
      const threats = groupedThreats
        .get(type)
        .slice()
        .sort((a, b) => b.severity - a.severity)

      activeTypes.add(type)
      section.title.textContent = formatThreatType(type)
      section.count.textContent = String(threats.length).padStart(2, "0")
      section.list.style.display =
        this.collapsedCategories.get(type) === true ? "none" : "block"

      this.menu.body.appendChild(section.root)

      for (let j = 0; j < threats.length; j += 1) {
        const threat = threats[j]
        const item = this.ensureMenuItem(threat)

        item.name.textContent = threat.region
        item.dot.style.background = toCssColor(THREAT_COLORS[type], 0.9)
        item.severity.textContent = String(threat.severity)

        section.list.appendChild(item.root)
        activeThreatIds.add(threat.id)
      }
    }

    const staleSectionTypes = []
    this.menuSections.forEach((section, type) => {
      if (!activeTypes.has(type)) {
        section.root.remove()
        staleSectionTypes.push(type)
      }
    })

    for (let i = 0; i < staleSectionTypes.length; i += 1) {
      this.menuSections.delete(staleSectionTypes[i])
    }

    const staleThreatIds = []
    this.menuItems.forEach((item, threatId) => {
      if (!activeThreatIds.has(threatId)) {
        item.root.remove()
        staleThreatIds.push(threatId)
      }
    })

    for (let i = 0; i < staleThreatIds.length; i += 1) {
      this.menuItems.delete(staleThreatIds[i])
    }

    this.highlightThreatMenuItem(this.selectedThreat?.id ?? null)
  }

  showThreatMenu() {
    if (this.menu) {
      this.menu.root.style.display = "block"
    }
  }

  hideThreatMenu() {
    if (this.menu) {
      this.menu.root.style.display = "none"
    }
  }

  highlightThreatMenuItem(threatId) {
    this.menuItems.forEach((item, id) => {
      const isSelected = threatId != null && id === threatId
      item.root.style.background = isSelected
        ? "rgba(118, 229, 158, 0.12)"
        : "transparent"
      item.root.style.borderLeftColor = isSelected
        ? "rgba(118, 229, 158, 0.58)"
        : "transparent"
      item.root.style.color = isSelected
        ? "rgba(240, 248, 243, 0.98)"
        : "rgba(229, 239, 232, 0.9)"
    })
  }

  showThreatPanel(threatData) {
    if (!this.panel) {
      return
    }

    const severityLabel =
      threatData.severity >= 80
        ? "CRITICAL"
        : threatData.severity >= 50
          ? "ELEVATED"
          : "WATCH"

    this.panel.fields.type.textContent = formatThreatType(threatData.type)
    this.panel.fields.state.textContent = threatData.state
    this.panel.fields.severity.textContent = `${severityLabel} / ${threatData.severity}`
    this.panel.fields.riskLevel.textContent =
      threatData.intel?.riskLevel ?? severityLabel
    this.panel.fields.region.textContent = threatData.region
    this.panel.fields.timestamp.textContent = formatTimestamp(threatData.timestamp)
    this.panel.fields.lastUpdated.textContent = formatTimestamp(
      threatData.lastUpdated
    )
    this.panel.fields.trend.textContent = threatData.trend ?? getThreatTrend(0, threatData.state)
    this.panel.fields.summary.textContent =
      formatIntelDisplay(threatData)
    this.updateThreatPanelMedia(threatData)
    this.panel.fields.impact.textContent = getStrategicImpact(threatData)
    this.panel.fields.confidence.textContent =
      typeof threatData.intel?.confidence === "number"
        ? `${Math.round(threatData.intel.confidence * 100)}%`
        : threatData.confidence ?? getConfidenceLevel(threatData.severity)

    this.panel.root.style.display = "block"
  }

  hideThreatPanel() {
    if (!this.panel) {
      return
    }

    this.pauseThreatPanelMedia()
    this.panel.root.style.display = "none"
  }

  toggleThreatPanelMediaExpansion() {
    if (!this.panel?.mediaState?.url) {
      return
    }

    if (this.panel.mediaState.previewFailed) {
      if (typeof window !== "undefined") {
        window.open(this.panel.mediaState.url, "_blank", "noopener,noreferrer")
      }
      return
    }

    this.panel.mediaState.expanded = !this.panel.mediaState.expanded
    this.applyThreatPanelMediaLayout()
    this.viewer.scene.requestRender?.()
  }

  applyThreatPanelMediaLayout() {
    if (!this.panel?.fields?.media) {
      return
    }

    const { fields, mediaState } = this.panel
    const expanded = mediaState.expanded === true
    const isVideo = mediaState.kind === "video"

    fields.media.viewport.style.height = expanded ? "232px" : "128px"
    fields.media.frame.style.borderColor = expanded
      ? "rgba(118, 229, 158, 0.34)"
      : "rgba(118, 229, 158, 0.18)"
    fields.media.image.style.objectFit = expanded ? "contain" : "cover"
    fields.media.video.style.objectFit = expanded ? "contain" : "cover"
    fields.media.video.controls = expanded && isVideo

    if (mediaState.previewFailed) {
      fields.media.hint.textContent = "Click preview to open source media"
      return
    }

    fields.media.hint.textContent = expanded
      ? "Click preview to collapse"
      : "Click preview to expand"
  }

  pauseThreatPanelMedia() {
    if (!this.panel?.fields?.media?.video) {
      return
    }

    this.panel.fields.media.video.pause()
  }

  updateThreatPanelMedia(threatData) {
    if (!this.panel?.fields?.media) {
      return
    }

    const mediaUrl = normalizeMediaUrl(threatData?.mediaUrl)
    const { fields, mediaState } = this.panel

    if (!mediaUrl) {
      this.pauseThreatPanelMedia()
      fields.media.wrapper.style.display = "none"
      fields.media.image.style.display = "none"
      fields.media.video.style.display = "none"
      fields.media.fallback.style.display = "none"
      fields.media.hint.textContent = ""
      fields.media.image.removeAttribute("src")
      fields.media.video.removeAttribute("src")
      fields.media.video.load()
      mediaState.url = ""
      mediaState.kind = "image"
      mediaState.expanded = false
      mediaState.previewFailed = false
      return
    }

    const kind = getMediaKind(mediaUrl)
    const isNewMedia = mediaState.url !== mediaUrl

    fields.media.wrapper.style.display = "block"

    if (isNewMedia) {
      mediaState.url = mediaUrl
      mediaState.kind = kind
      mediaState.expanded = false
      mediaState.previewFailed = false
      fields.media.fallback.style.display = "none"
    }

    if (kind === "video") {
      fields.media.image.style.display = "none"

      if (isNewMedia || fields.media.video.getAttribute("src") !== mediaUrl) {
        fields.media.video.setAttribute("src", mediaUrl)
        fields.media.video.load()
      }

      fields.media.video.style.display = "block"
      fields.media.video.play().catch(() => {})
    } else {
      this.pauseThreatPanelMedia()
      fields.media.video.style.display = "none"

      if (fields.media.video.getAttribute("src")) {
        fields.media.video.removeAttribute("src")
        fields.media.video.load()
      }

      if (isNewMedia || fields.media.image.getAttribute("src") !== mediaUrl) {
        fields.media.image.setAttribute("src", mediaUrl)
      }

      fields.media.image.style.display = "block"
    }

    this.applyThreatPanelMediaLayout()
  }

  removePrimitives() {
    for (let i = 0; i < this.primitives.length; i += 1) {
      const primitive = this.primitives[i].primitive
      const threatData = this.threatMeta.get(primitive)
      if (threatData) {
        this.threatPrimitiveById.delete(threatData.id)
      }
      this.threatMeta.delete(primitive)
      this.primitiveState.delete(primitive)
      this.viewer.scene.primitives.remove(primitive)
    }

    this.primitives = []
  }

  isValidThreat(threat) {
    if (!threat || typeof threat !== "object") {
      return false
    }

    const { lat, lon, type, severity } = threat

    return (
      typeof lat === "number" &&
      typeof lon === "number" &&
      type in this.activeCategories &&
      typeof severity === "number" &&
      severity >= 0 &&
      severity <= 100
    )
  }

  syncAlertOverlayLayout() {
    if (!this.alertOverlay || typeof window === "undefined") {
      return
    }

    const viewportWidth = window.innerWidth
    const centeredLaneWidth = viewportWidth - 772
    const targetWidth =
      centeredLaneWidth >= 280
        ? Math.min(520, centeredLaneWidth)
        : Math.min(520, viewportWidth - 48)

    this.alertOverlay.root.style.width = `${Math.max(260, targetWidth)}px`
  }

  createAlertOverlay() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const overlay = document.createElement("div")
    overlay.id = "threat-alert-overlay"
    overlay.style.position = "absolute"
    overlay.style.top = "32%"
    overlay.style.left = "50%"
    overlay.style.maxWidth = "calc(100vw - 48px)"
    overlay.style.opacity = "0"
    overlay.style.transform = "translate(-50%, -6px)"
    overlay.style.transition = "opacity 300ms ease, transform 300ms ease"
    overlay.style.willChange = "opacity, transform"
    overlay.style.color = "rgba(255, 242, 232, 0.96)"
    overlay.style.fontFamily = "Consolas, 'Courier New', monospace"
    overlay.style.zIndex = "9960"
    overlay.style.pointerEvents = "none"

    const panel = document.createElement("div")
    panel.style.padding = "9px 14px 10px"
    panel.style.background = "rgba(10, 12, 12, 0.22)"
    panel.style.border = "1px solid rgba(255, 140, 92, 0.14)"
    panel.style.boxShadow = "0 8px 18px rgba(0, 0, 0, 0.18)"
    panel.style.backdropFilter = "blur(4px)"
    panel.style.textAlign = "center"
    panel.style.borderRadius = "2px"

    const header = document.createElement("div")
    header.style.display = "flex"
    header.style.alignItems = "baseline"
    header.style.justifyContent = "center"
    header.style.flexWrap = "wrap"
    header.style.columnGap = "9px"
    header.style.rowGap = "2px"
    header.style.marginBottom = "4px"

    const title = document.createElement("span")
    title.style.fontSize = "13px"
    title.style.fontWeight = "700"
    title.style.lineHeight = "1.3"
    title.style.letterSpacing = "0.1em"
    title.style.textTransform = "uppercase"
    title.style.color = "rgba(255, 142, 96, 0.98)"
    title.style.textShadow = "0 0 8px rgba(255, 104, 68, 0.22)"
    title.textContent = "[CRITICAL]"

    const region = document.createElement("span")
    region.style.fontSize = "14px"
    region.style.fontWeight = "700"
    region.style.lineHeight = "1.3"
    region.style.letterSpacing = "0.07em"
    region.style.textTransform = "uppercase"
    region.style.color = "rgba(255, 244, 232, 0.96)"
    region.style.textShadow = "0 0 8px rgba(255, 176, 92, 0.08)"
    region.style.maxWidth = "100%"
    region.style.overflowWrap = "anywhere"

    const headline = document.createElement("div")
    headline.style.fontSize = "12px"
    headline.style.lineHeight = "1.45"
    headline.style.letterSpacing = "0.03em"
    headline.style.color = "rgba(255, 232, 216, 0.9)"
    headline.style.marginBottom = "6px"
    headline.style.whiteSpace = "pre-wrap"
    headline.style.overflowWrap = "anywhere"

    const details = document.createElement("div")
    details.style.display = "grid"
    details.style.gap = "3px"

    const createDetailLine = () => {
      const line = document.createElement("div")
      line.style.fontSize = "11px"
      line.style.lineHeight = "1.35"
      line.style.letterSpacing = "0.025em"
      line.style.color = "rgba(255, 220, 196, 0.72)"
      line.style.whiteSpace = "pre-wrap"
      line.style.overflowWrap = "anywhere"
      line.style.display = "none"

      return line
    }

    const detailLines = [
      createDetailLine(),
      createDetailLine(),
      createDetailLine()
    ]

    for (let i = 0; i < detailLines.length; i += 1) {
      details.appendChild(detailLines[i])
    }

    header.appendChild(title)
    header.appendChild(region)
    panel.appendChild(header)
    panel.appendChild(headline)
    panel.appendChild(details)
    overlay.appendChild(panel)
    container.appendChild(overlay)

    const alertOverlay = {
      root: overlay,
      fields: {
        title,
        region,
        headline,
        details: detailLines
      }
    }

    this.alertOverlay = alertOverlay
    this.syncAlertOverlayLayout()

    return alertOverlay
  }

  showAlertOverlay(detail) {
    if (!this.alertOverlay) {
      return
    }

    this.syncAlertOverlayLayout()
    this.alertOverlay.fields.title.textContent = "[CRITICAL]"
    this.alertOverlay.fields.region.textContent =
      detail?.region ?? "GLOBAL WATCH"
    this.alertOverlay.fields.headline.textContent =
      detail?.headline ??
      detail?.summary ??
      "Operational summary pending."
    const detailLines = Array.isArray(detail?.details)
      ? detail.details
          .filter((entry) => typeof entry === "string" && entry.trim())
          .slice(0, this.alertOverlay.fields.details.length)
      : []

    for (let i = 0; i < this.alertOverlay.fields.details.length; i += 1) {
      const line = this.alertOverlay.fields.details[i]
      const content = detailLines[i]

      if (content) {
        line.textContent = `• ${content}`
        line.style.display = "block"
      } else {
        line.textContent = ""
        line.style.display = "none"
      }
    }
    this.alertOverlay.root.style.transition =
      "opacity 200ms ease, transform 200ms ease"
    this.alertOverlay.root.style.opacity = "1"
    this.alertOverlay.root.style.transform = "translate(-50%, 0)"
    this.viewer.scene.requestRender?.()
  }

  hideAlertOverlay() {
    if (!this.alertOverlay) {
      return
    }

    this.alertOverlay.root.style.transition =
      "opacity 300ms ease, transform 300ms ease"
    this.alertOverlay.root.style.opacity = "0"
    this.alertOverlay.root.style.transform = "translate(-50%, -6px)"
    this.viewer.scene.requestRender?.()
  }

  destroy() {
    this.destroyed = true

    if (this.stateInterval) {
      clearInterval(this.stateInterval)
      this.stateInterval = null
    }

    if (this.handleTick) {
      this.viewer.clock.onTick.removeEventListener(this.handleTick)
    }

    if (this.clickHandler) {
      this.clickHandler.destroy()
      this.clickHandler = null
    }

    if (this.handleCinematicFocus && typeof window !== "undefined") {
      window.removeEventListener(
        "meridian:cinematic-focus",
        this.handleCinematicFocus
      )
      this.handleCinematicFocus = null
    }

    if (this.handleAlertOverlay && typeof window !== "undefined") {
      window.removeEventListener(
        "meridian:alert-overlay",
        this.handleAlertOverlay
      )
      this.handleAlertOverlay = null
    }

    this.disable()
    this.intelFetchPromise = null
    this.alertOverlay?.root?.remove?.()
    this.panel?.root?.remove?.()
    this.menu?.root?.remove?.()
    this.alertOverlay = null
    this.panel = null
    this.menu = null
  }
}

export default ThreatLayerSystem
