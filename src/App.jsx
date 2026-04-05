import React, { useEffect, useRef, useState } from "react"
import * as Cesium from "cesium"
import "cesium/Build/Cesium/Widgets/widgets.css"
import CrosshairOverlay from "./CrosshairOverlay"
import MarketStrip from "./MarketStrip"
import {
  createCinematicDirector,
  getAutoMode,
  toggleAutoMode
} from "./camera/CinematicDirector"
import ThreatLayerSystem from "./dataLayers/ThreatLayerSystem"
import { createCursorController } from "./ui/system/CursorController"
import soundManager from "./ui/system/SoundManager"
import {
  computeVisualIntensity,
  getVisualIntensity,
  setVisualIntensity
} from "./ui/system/VisualIntensity"

Cesium.Ion.defaultAccessToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiI0ODY1ODc0OC1lMGFlLTRkNGYtOTNjMy01ZDM4NzIyMmRmYjciLCJpZCI6Mzk1MzYzLCJpYXQiOjE3NzIxOTQ0OTZ9.Cfusp6uLS3I7Lw4gft9uZivnRDrmVj7m10QChylyw2w"

const BOOT_SEQUENCE_DURATION_MS = 1700
const BOOT_BEZEL_FADE_DURATION_MS = 800
const BOOT_NOISE_RAMP_DURATION_MS = 1000
const BOOT_UI_ENTRY_DURATION_MS = 680
const BOOT_UI_ENTRY_OFFSET_PX = 10
const BOOT_STATUS_MESSAGE_INTERVAL_MS = 400
const TELEMETRY_SYNC_INTERVAL_MS = 500
const VISUAL_INTENSITY_UPDATE_INTERVAL_MS = 2000
const CINEMATIC_UPDATE_INTERVAL_MS = 3000
const VISUAL_INTENSITY_CHANGE_THRESHOLD = 0.02
const VISUAL_EFFECT_UPDATE_INTERVAL_MS = 1000 / 15
const THREAT_SNAPSHOT_LIMIT = 6
const SAFE_MARGIN = {
  left: 120,
  bottom: 80
}
const SAFE_MARGIN_CORNER = 120
const DEFAULT_BEZEL = {
  radius: 520,
  softness: 120,
  opacity: 0.9
}
const DEFAULT_BEZEL_LAYOUT = {
  frameDiameter: 600,
  frameClearStop: 384,
  frameGlowStop: 474,
  frameOuterStop: 600,
  clearRadius: 360,
  transitionRadius: DEFAULT_BEZEL.radius - Math.round(DEFAULT_BEZEL.softness / 2),
  blackoutRadius: DEFAULT_BEZEL.radius,
  fullBlackRadius: DEFAULT_BEZEL.radius + DEFAULT_BEZEL.softness
}
const OPTIC_GLASS_DIAMETER = 760
const BOOT_STATUS_MESSAGES = [
  "Power bus online",
  "Sensor mesh calibrating",
  "Threat channels syncing",
  "Overlay stack ready"
]

function toFiniteNumber(value, fallback = 0) {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : fallback
}

function buildThreatPerformanceSnapshot(threats) {
  if (!Array.isArray(threats) || threats.length === 0) {
    return {
      signature: "0|0|0",
      threatCount: 0
    }
  }

  let highestSeverity = 0
  let highestVelocity = 0
  const topThreats = []

  for (let i = 0; i < threats.length; i += 1) {
    const threat = threats[i]
    highestSeverity = Math.max(
      highestSeverity,
      toFiniteNumber(threat?.severity, toFiniteNumber(threat?.priorityScore, 0))
    )
    highestVelocity = Math.max(highestVelocity, toFiniteNumber(threat?.meta?.velocity, 0))

    if (i < THREAT_SNAPSHOT_LIMIT) {
      topThreats.push(
        [
          threat?.id ?? `threat-${i}`,
          toFiniteNumber(threat?.priorityScore, toFiniteNumber(threat?.severity, 0)),
          String(threat?.intel?.riskLevel ?? "").trim().toUpperCase(),
          String(threat?.state ?? "").trim().toUpperCase()
        ].join(":")
      )
    }
  }

  return {
    signature: [
      threats.length,
      highestSeverity.toFixed(2),
      highestVelocity.toFixed(2),
      topThreats.join("|")
    ].join("|"),
    threatCount: threats.length
  }
}

function createPerformanceState() {
  return {
    lastThreatSnapshotSignature: "",
    lastVisualIntensity: 0,
    lastVisualIntensityUpdateAt: 0,
    lastCinematicUpdateAt: 0,
    lastCinematicSnapshotSignature: "",
    lastCinematicIntensity: 0
  }
}

function createAutoModeIndicator(container) {
  if (!container || typeof document === "undefined") {
    return null
  }

  const indicator = document.createElement("div")
  indicator.id = "auto-mode-indicator"
  indicator.style.position = "absolute"
  indicator.style.top = "54px"
  indicator.style.right = "20px"
  indicator.style.padding = "4px 8px"
  indicator.style.background = "rgba(6, 10, 10, 0.28)"
  indicator.style.border = "1px solid rgba(255, 255, 255, 0.08)"
  indicator.style.color = "rgba(220, 232, 226, 0.74)"
  indicator.style.fontFamily = "Consolas, 'Courier New', monospace"
  indicator.style.fontSize = "11px"
  indicator.style.letterSpacing = "0.08em"
  indicator.style.textTransform = "uppercase"
  indicator.style.pointerEvents = "none"
  indicator.style.zIndex = "9850"
  indicator.style.backdropFilter = "blur(4px)"

  const syncIndicator = () => {
    indicator.textContent = `AUTO MODE: ${getAutoMode() ? "ON" : "OFF"}`
  }

  syncIndicator()
  container.appendChild(indicator)

  return {
    element: indicator,
    sync: syncIndicator
  }
}

export default function App() {
  const viewerContainerRef = useRef(null)
  const viewerRef = useRef(null)
  const threatLayerRef = useRef(null)
  const cinematicDirectorRef = useRef(null)
  const opticStageRef = useRef(null)
  const cursorControllerRef = useRef(null)
  const performanceStateRef = useRef(createPerformanceState())
  const bootVisualStateRef = useRef({
    isBooting: true,
    revealStartedAt: 0
  })
  const telemetryRef = useRef({
    lat: "0.00",
    lon: "0.00",
    alt: "0",
    time: ""
  })

  const [telemetry, setTelemetry] = useState({
    lat: "0.00",
    lon: "0.00",
    alt: "0",
    time: ""
  })
  const [modeState, setModeState] = useState({
    nvg: false,
    flir: false,
    crt: true
  })
  const [viewerInstance, setViewerInstance] = useState(null)
  const [housingEnabled, setHousingEnabled] = useState(true)
  const [threatLayerEnabled, setThreatLayerEnabled] = useState(false)
  const [isBooting, setIsBooting] = useState(true)
  const [visibleBootMessageCount, setVisibleBootMessageCount] = useState(1)
  const bezel = DEFAULT_BEZEL

  const resetPerformanceState = () => {
    performanceStateRef.current = createPerformanceState()
  }

  const getBootRevealProgress = () => {
    const { isBooting: booting, revealStartedAt } = bootVisualStateRef.current
    if (booting) {
      return 0
    }

    if (!revealStartedAt) {
      return 1
    }

    return Math.max(
      0,
      Math.min(1, (performance.now() - revealStartedAt) / BOOT_NOISE_RAMP_DURATION_MS)
    )
  }

  const getBootFadeStyle = (
    delayMs = 0,
    durationMs = BOOT_UI_ENTRY_DURATION_MS,
    targetOpacity = 1
  ) => ({
    opacity: isBooting ? 0 : targetOpacity,
    transition: `opacity ${durationMs}ms ease ${delayMs}ms`,
    willChange: "opacity"
  })

  const getBootMotionStyle = (
    delayMs = 0,
    durationMs = BOOT_UI_ENTRY_DURATION_MS,
    offsetPx = BOOT_UI_ENTRY_OFFSET_PX,
    targetOpacity = 1
  ) => ({
    opacity: isBooting ? 0 : targetOpacity,
    transform: isBooting ? `translateY(${offsetPx}px)` : "translateY(0)",
    transition: `opacity ${durationMs}ms ease ${delayMs}ms, transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`,
    willChange: "opacity, transform"
  })

  useEffect(() => {
    const bootTimeoutId = window.setTimeout(() => {
      bootVisualStateRef.current.isBooting = false
      bootVisualStateRef.current.revealStartedAt = performance.now()
      setIsBooting(false)
    }, BOOT_SEQUENCE_DURATION_MS)

    return () => {
      window.clearTimeout(bootTimeoutId)
    }
  }, [])

  useEffect(() => {
    if (!isBooting) {
      setVisibleBootMessageCount(BOOT_STATUS_MESSAGES.length)
      return undefined
    }

    setVisibleBootMessageCount(1)

    const messageIntervalId = window.setInterval(() => {
      setVisibleBootMessageCount((currentCount) =>
        Math.min(currentCount + 1, BOOT_STATUS_MESSAGES.length)
      )
    }, BOOT_STATUS_MESSAGE_INTERVAL_MS)

    return () => {
      window.clearInterval(messageIntervalId)
    }
  }, [isBooting])

  useEffect(() => {
    if (!opticStageRef.current) {
      return
    }

    opticStageRef.current.enabled = housingEnabled
    viewerRef.current?.scene?.requestRender?.()
  }, [housingEnabled])

  useEffect(() => {
    soundManager.initialize()
    soundManager.requestBootSequence()

    const viewer = new Cesium.Viewer(viewerContainerRef.current, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      shadows: true,
      terrain: Cesium.Terrain.fromWorldTerrain(),
      baseLayer: Cesium.ImageryLayer.fromProviderAsync(
        Cesium.IonImageryProvider.fromAssetId(2)
      )
    })

    viewerRef.current = viewer
    setViewerInstance(viewer)

    if (!cursorControllerRef.current) {
      cursorControllerRef.current = createCursorController()
    }

    viewer.scene.globe.enableLighting = true
    viewer.scene.globe.atmosphereBrightnessShift = -0.25
    viewer.scene.globe.atmosphereHueShift = 0.0
    viewer.scene.globe.atmosphereSaturationShift = -0.15
    viewer.scene.sun.show = false
    viewer.scene.moon.show = false
    viewer.scene.highDynamicRange = false
    viewer.clock.shouldAnimate = true
    viewer.scene.postProcessStages.bloom.enabled = false

    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(-20, 30, 20000000)
    })

    if (!threatLayerRef.current) {
      threatLayerRef.current = new ThreatLayerSystem(viewer)
    }

    if (!cinematicDirectorRef.current && threatLayerRef.current) {
      cinematicDirectorRef.current = createCinematicDirector(
        threatLayerRef.current.cameraDirector
      )
    }

    const autoModeIndicator = createAutoModeIndicator(
      viewer.container.parentElement ?? viewer.container
    )

    const syncTelemetry = () => {
      const carto = Cesium.Cartographic.fromCartesian(viewer.camera.position)
      const lat = Cesium.Math.toDegrees(carto.latitude).toFixed(2)
      const lon = Cesium.Math.toDegrees(carto.longitude).toFixed(2)
      const alt = (carto.height / 1000).toFixed(0)
      const utc = new Date().toISOString().replace("T", " ").substring(0, 19)

      telemetryRef.current.lat = lat
      telemetryRef.current.lon = lon
      telemetryRef.current.alt = alt
      telemetryRef.current.time = utc

      const nextTelemetry = telemetryRef.current
      setTelemetry((prev) => {
        if (
          prev.lat === nextTelemetry.lat &&
          prev.lon === nextTelemetry.lon &&
          prev.alt === nextTelemetry.alt &&
          prev.time === nextTelemetry.time
        ) {
          return prev
        }

        return { ...nextTelemetry }
      })
    }

    syncTelemetry()
    const telemetrySyncInterval = window.setInterval(
      syncTelemetry,
      TELEMETRY_SYNC_INTERVAL_MS
    )

    const onCinematicTick = (clock) => {
      const activeThreats = threatLayerRef.current?.enabled
        ? threatLayerRef.current.threats
        : []
      const performanceState = performanceStateRef.current
      const nowMs = Date.now()
      const threatSnapshot = buildThreatPerformanceSnapshot(activeThreats)
      const threatDataChanged =
        threatSnapshot.signature !== performanceState.lastThreatSnapshotSignature
      const shouldRefreshIntensity =
        threatDataChanged ||
        nowMs - performanceState.lastVisualIntensityUpdateAt >=
          VISUAL_INTENSITY_UPDATE_INTERVAL_MS

      let currentVisualIntensity = performanceState.lastVisualIntensity
      let intensityChanged = false

      if (shouldRefreshIntensity) {
        currentVisualIntensity = computeVisualIntensity(activeThreats)
        intensityChanged =
          Math.abs(currentVisualIntensity - performanceState.lastVisualIntensity) >=
          VISUAL_INTENSITY_CHANGE_THRESHOLD
        performanceState.lastThreatSnapshotSignature = threatSnapshot.signature
        performanceState.lastVisualIntensity = currentVisualIntensity
        performanceState.lastVisualIntensityUpdateAt = nowMs
      } else {
        currentVisualIntensity = getVisualIntensity()
      }

      if (
        !cinematicDirectorRef.current ||
        !threatLayerRef.current?.enabled
      ) {
        return
      }

      const shouldRunCinematicUpdate =
        cinematicDirectorRef.current.needsImmediateUpdate?.() === true ||
        threatDataChanged ||
        Math.abs(currentVisualIntensity - performanceState.lastCinematicIntensity) >=
          VISUAL_INTENSITY_CHANGE_THRESHOLD ||
        nowMs - performanceState.lastCinematicUpdateAt >= CINEMATIC_UPDATE_INTERVAL_MS

      if (!shouldRunCinematicUpdate) {
        return
      }

      cinematicDirectorRef.current.update(
        threatLayerRef.current.threats,
        clock.currentTime.secondsOfDay,
        {
          nowMs,
          snapshotSignature: threatSnapshot.signature,
          visualIntensity: currentVisualIntensity
        }
      )
      performanceState.lastCinematicUpdateAt = nowMs
      performanceState.lastCinematicSnapshotSignature = threatSnapshot.signature
      performanceState.lastCinematicIntensity = currentVisualIntensity
    }

    viewer.clock.onTick.addEventListener(onCinematicTick)

    const opticStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        in vec2 v_textureCoordinates;

        void main() {
          vec2 uv = v_textureCoordinates;
          vec2 centered = uv - vec2(0.5);
          float distanceFromCenter = length(centered);
          float distortion = 1.0 + distanceFromCenter * 0.03;
          vec2 distortedUv = vec2(0.5) + centered / distortion;

          vec4 baseColor = texture(colorTexture, distortedUv);

          vec2 radialDirection =
            distanceFromCenter > 0.0001
              ? centered / distanceFromCenter
              : vec2(0.0);
          vec2 tangentialDirection = vec2(-radialDirection.y, radialDirection.x);
          float blurAmount = distanceFromCenter * 0.02;
          vec2 blurOffset =
            radialDirection * blurAmount * 0.16 +
            tangentialDirection * blurAmount * 0.08;

          vec3 softened =
            baseColor.rgb * 0.5 +
            texture(colorTexture, distortedUv + blurOffset).rgb * 0.25 +
            texture(colorTexture, distortedUv - blurOffset).rgb * 0.25;

          float edgeSoftness = smoothstep(0.28, 0.82, distanceFromCenter) * 0.38;
          float edgeShade = smoothstep(0.42, 0.95, distanceFromCenter) * 0.04;
          vec3 opticColor = mix(baseColor.rgb, softened, edgeSoftness);
          opticColor *= 1.0 - edgeShade;

          out_FragColor = vec4(opticColor, baseColor.a);
        }
      `
    })

    viewer.scene.postProcessStages.add(opticStage)
    opticStage.enabled = housingEnabled
    opticStageRef.current = opticStage

    const nightVisionStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        uniform float time;
        in vec2 v_textureCoordinates;
 
        void main() {
          vec2 uv = v_textureCoordinates;
          vec4 color = texture(colorTexture, uv);

          float luminance = dot(color.rgb, vec3(0.299, 0.587, 0.114));
          vec3 nightColor = vec3(0.0, luminance * 1.4, 0.0);
 
          float grain =
            sin((uv.x + time * 0.12) * 1500.0) *
            sin((uv.y - time * 0.09) * 1040.0) *
            0.038;
          nightColor += grain;

          float scan = sin(uv.y * 800.0) * 0.03;
          nightColor -= scan;

          float vignette = smoothstep(0.8, 0.4, distance(uv, vec2(0.5)));
          nightColor *= vignette;

          float flicker = 1.0 + sin(time * 10.0) * 0.03;
          nightColor *= flicker;

          out_FragColor = vec4(nightColor, 1.0);
        }
      `,
      uniforms: {
        time: () => performance.now() / 1000
      }
    })

    viewer.scene.postProcessStages.add(nightVisionStage)
    nightVisionStage.enabled = false

    const thermalStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        uniform float time;
        in vec2 v_textureCoordinates;
 
        void main() {
          vec2 uv = v_textureCoordinates;
 
          vec2 centered = uv - 0.5;
          float distFactor = dot(centered, centered);
          uv += centered * distFactor * 0.15;

          float offset = 1.0 / 1400.0;

          vec3 center = texture(colorTexture, uv).rgb;
          vec3 right  = texture(colorTexture, uv + vec2(offset, 0.0)).rgb;
          vec3 left   = texture(colorTexture, uv - vec2(offset, 0.0)).rgb;
          vec3 up     = texture(colorTexture, uv + vec2(0.0, offset)).rgb;
          vec3 down   = texture(colorTexture, uv - vec2(0.0, offset)).rgb;

          float luminance = dot(center, vec3(0.299, 0.587, 0.114));
          luminance = pow(luminance, 1.05);

          float base = luminance * 0.75 + 0.15;
          vec3 heat = vec3(base);

          float edge = length(center - right)
                     + length(center - left)
                     + length(center - up)
                     + length(center - down);

          edge = smoothstep(0.08, 0.22, edge);
          heat += vec3(edge * 0.18);

          float bloom = smoothstep(0.7, 1.0, luminance);
          heat += vec3(bloom * 0.12);
 
          float grain =
            sin((uv.x + time * 0.08) * 860.0) *
            sin((uv.y - time * 0.06) * 620.0) *
            0.016;
          heat += grain;

          float scan = sin(uv.y * 1100.0) * 0.006;
          heat -= scan;

          heat.rgb *= vec3(0.95, 0.97, 1.02);

          float flicker = 1.0 + sin(time * 2.0) * 0.005;
          heat *= flicker;

          float lensMask = smoothstep(0.9, 0.5, distance(v_textureCoordinates, vec2(0.5)));
          heat *= lensMask;

          out_FragColor = vec4(heat, 1.0);
        }
      `,
      uniforms: {
        time: () => performance.now() / 1000
      }
    })

    viewer.scene.postProcessStages.add(thermalStage)
    thermalStage.enabled = false
 
    const crtEffectState = {
      noiseSeed: 0,
      flickerOffset: 0,
      spikeBoost: 0,
      nextUpdateAt: 0,
      lastIntensity: -1
    }
 
    const resetCrtEffectState = () => {
      crtEffectState.noiseSeed = 0
      crtEffectState.flickerOffset = 0
      crtEffectState.spikeBoost = 0
      crtEffectState.nextUpdateAt = 0
      crtEffectState.lastIntensity = -1
    }
 
    const syncCrtEffectState = () => {
      const intensity = getVisualIntensity()
 
      if (!crtStage?.enabled) {
        resetCrtEffectState()
        return
      }
 
      const nowMs = performance.now()
      const intensityChanged =
        Math.abs(intensity - crtEffectState.lastIntensity) >=
        VISUAL_INTENSITY_CHANGE_THRESHOLD

      if (!intensityChanged && nowMs < crtEffectState.nextUpdateAt) {
        return
      }

      const timeSeconds = nowMs / 1000
      const updateFrame = Math.floor(nowMs / VISUAL_EFFECT_UPDATE_INTERVAL_MS)
      const noiseCycle =
        Math.sin(updateFrame * 0.73 + intensity * 4.1) * 0.5 + 0.5
      const flickerCycle = Math.sin(timeSeconds * (0.85 + intensity * 1.05))
      const pulseWave = Math.max(
        0,
        Math.sin(timeSeconds * (0.6 + intensity * 1.2) + intensity * 2.5)
      )
      const pulseThreshold = 0.95 - intensity * 0.1

      crtEffectState.noiseSeed = noiseCycle
      crtEffectState.flickerOffset = flickerCycle * (0.002 + intensity * 0.006)
      crtEffectState.spikeBoost =
        Math.max(0, (pulseWave - pulseThreshold) / 0.08) * 0.022 * intensity
      crtEffectState.nextUpdateAt = nowMs + VISUAL_EFFECT_UPDATE_INTERVAL_MS
      crtEffectState.lastIntensity = intensity
    }

    const getCrtNoiseSeed = () => {
      syncCrtEffectState()
      return crtEffectState.noiseSeed
    }

    const getCrtFlickerOffset = () => {
      syncCrtEffectState()
      return crtEffectState.flickerOffset
    }

    const getCrtSpikeBoost = () => {
      syncCrtEffectState()
      return crtEffectState.spikeBoost
    }
 
    const crtStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        uniform float time;
        uniform float visualIntensity;
        uniform float spikeBoost;
        uniform float noiseSeed;
        uniform float flickerOffset;
        uniform float bootRevealProgress;
        in vec2 v_textureCoordinates;

        void main() {

          vec2 uv = v_textureCoordinates;

          vec2 centered = uv - 0.5;
          float dist = dot(centered, centered);

          vec4 color = texture(colorTexture, uv);

          // --- Scanlines ---
          float scanline = sin(uv.y * 900.0) * 0.028;
          color.rgb -= scanline;

          // --- Lens-style chromatic aberration ---
          vec2 aberrationOffset = centered * (0.0008 + dist * 0.0035);
          float r = texture(colorTexture, uv + aberrationOffset).r;
          float g = color.g;
          float b = texture(colorTexture, uv - aberrationOffset).b;
          color = vec4(r, g, b, 1.0);

          float noiseOpacity =
            (0.03 + (visualIntensity * 0.1)) * bootRevealProgress;
          float flickerSpeed = 6.0 + (visualIntensity * 10.0);

          // --- Vignette ---
          float vignette = smoothstep(0.8, 0.3, distance(v_textureCoordinates, vec2(0.5)));
          color.rgb *= vignette;
 
          // --- Cached low-frequency noise ---
          vec2 noiseCell = floor(uv * vec2(168.0, 236.0) + noiseSeed * 19.0);
          float noise = sin(noiseCell.x * 0.13 + noiseCell.y * 0.19 + noiseSeed * 6.28318);
          color.rgb += noise * noiseOpacity * 0.5;
 
          float brightness =
            1.0 +
            sin(time * flickerSpeed) *
              (0.01 + visualIntensity * 0.03) *
              bootRevealProgress;
          brightness += flickerOffset * bootRevealProgress;
          brightness += spikeBoost * bootRevealProgress;
          brightness += (1.0 - bootRevealProgress) * sin(time * 18.0) * 0.006;
          brightness = clamp(brightness, 0.96, 1.08);
          color.rgb *= brightness * (0.97 + bootRevealProgress * 0.03);

          out_FragColor = color;
        }
      `,
      uniforms: {
        time: () => performance.now() / 1000,
        visualIntensity: () => getVisualIntensity(),
        spikeBoost: () => getCrtSpikeBoost(),
        noiseSeed: () => getCrtNoiseSeed(),
        flickerOffset: () => getCrtFlickerOffset(),
        bootRevealProgress: () => getBootRevealProgress()
      }
    })

    viewer.scene.postProcessStages.add(crtStage)
    crtStage.enabled = true

    const handleKey = (e) => {
      const key = e.key.toLowerCase()

      if (key === "1") {
        setHousingEnabled((prev) => !prev)
      }

      if (key === "n") {
        soundManager.unlock()
        soundManager.playModeToggle()
        const newState = !nightVisionStage.enabled
        nightVisionStage.enabled = newState
        thermalStage.enabled = false
        setModeState((prev) => ({
          ...prev,
          nvg: newState,
          flir: false
        }))
      }

      if (key === "t") {
        soundManager.unlock()
        soundManager.playModeToggle()
        const newState = !thermalStage.enabled
        thermalStage.enabled = newState
        nightVisionStage.enabled = false
        setModeState((prev) => ({
          ...prev,
          nvg: false,
          flir: newState
        }))
      }

      if (key === "r") {
        soundManager.unlock()
        soundManager.playModeToggle()
        const newState = !crtStage.enabled
        crtStage.enabled = newState
        if (!newState) {
          resetCrtEffectState()
        }
        setModeState((prev) => ({
          ...prev,
          crt: newState
        }))
      }

      if (key === "i") {
        soundManager.unlock()
        soundManager.playModeToggle()
        toggleAutoMode()
        autoModeIndicator?.sync?.()
      }
    }

    window.addEventListener("keydown", handleKey)

    return () => {
      window.removeEventListener("keydown", handleKey)
      viewer.clock.onTick.removeEventListener(onCinematicTick)
      window.clearInterval(telemetrySyncInterval)
      resetPerformanceState()
      setVisualIntensity(0)
      autoModeIndicator?.element?.remove?.()
      opticStageRef.current = null
      cinematicDirectorRef.current = null
      if (threatLayerRef.current) {
        threatLayerRef.current.destroy()
        threatLayerRef.current = null
      }
      soundManager.destroy()
      cursorControllerRef.current?.destroy?.()
      cursorControllerRef.current = null
      viewerRef.current = null
      setViewerInstance(null)
      viewer.destroy()
    }
  }, [])

  const handleThreatLayerToggle = () => {
    if (!threatLayerRef.current) {
      return
    }

    soundManager.unlock()
    soundManager.playModeToggle()

    if (threatLayerRef.current.enabled) {
      threatLayerRef.current.disable()
      resetPerformanceState()
      setVisualIntensity(0)
      setThreatLayerEnabled(false)
      return
    }

    resetPerformanceState()
    threatLayerRef.current.enable()
    setThreatLayerEnabled(true)
  }

  const getControlButtonStyle = (isActive = false) => ({
    padding: "10px 14px",
    border: isActive
      ? "1px solid rgba(120,255,190,0.55)"
      : "1px solid rgba(255,255,255,0.35)",
    background: isActive
      ? "rgba(14,34,24,0.82)"
      : "rgba(0,0,0,0.65)",
    color: isActive ? "rgba(214,255,232,0.96)" : "rgba(255,255,255,0.9)",
    fontFamily: "monospace",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    cursor: "pointer"
  })

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        position: "relative"
      }}
    >
      <div
        ref={viewerContainerRef}
        style={{
          width: "100%",
          height: "100%",
          opacity: isBooting ? 0 : 1,
          filter: isBooting ? "brightness(0.9)" : "brightness(1)",
          transition: "opacity 520ms ease 80ms, filter 900ms ease 80ms"
        }}
      />

      <>
        <div
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            zIndex: 8920,
            display: housingEnabled ? "grid" : "none",
            placeItems: "center",
            ...getBootFadeStyle(150, 900, 1)
          }}
        >
          <div
            style={{
              position: "relative",
              width: `${OPTIC_GLASS_DIAMETER}px`,
              height: `${OPTIC_GLASS_DIAMETER}px`,
              borderRadius: "50%",
              overflow: "hidden",
              opacity: 0.96
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                background: `
                  radial-gradient(
                    circle at 50% 52%,
                    rgba(255,255,255,0.012) 0px,
                    rgba(150,186,208,0.012) 210px,
                    rgba(20,28,36,0.05) 306px,
                    rgba(0,0,0,0.14) 100%
                  ),
                  radial-gradient(
                    circle at 26% 24%,
                    rgba(255,255,255,0.028) 0px,
                    rgba(255,255,255,0.012) 88px,
                    transparent 210px
                  )
                `,
                boxShadow:
                  "inset 0 0 28px rgba(0,0,0,0.18), inset 0 0 4px rgba(255,255,255,0.05)"
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: "8%",
                borderRadius: "50%",
                background:
                  "linear-gradient(132deg, transparent 24%, rgba(255,255,255,0.05) 38%, rgba(255,255,255,0.018) 47%, transparent 61%)",
                mixBlendMode: "screen",
                opacity: 0.92,
                transform: "rotate(-7deg)",
                animation: "opticGlassSweep 18s ease-in-out infinite alternate"
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: "5%",
                borderRadius: "50%",
                background:
                  "linear-gradient(118deg, transparent 0%, rgba(148, 214, 255, 0.018) 45%, transparent 63%)",
                opacity: 0.72
              }}
            />
          </div>
        </div>

        <div
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            zIndex: 8970,
            ...getBootFadeStyle(240, 520, 1)
          }}
        >
          <CrosshairOverlay viewer={viewerInstance} mode={modeState} />
        </div>

        <div
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            zIndex: 9895,
            ...getBootFadeStyle(300, 620, 1)
          }}
        >
          <MarketStrip />
        </div>

        <div
          style={{
            position: "fixed",
            bottom: 20,
            left: 20,
            zIndex: 9900,
            pointerEvents: isBooting ? "none" : "auto",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            ...getBootMotionStyle(360)
          }}
        >
          <button
            type="button"
            onClick={handleThreatLayerToggle}
            style={getControlButtonStyle(threatLayerEnabled)}
          >
            Toggle Threat Layer
          </button>
        </div>

        {housingEnabled && (
          <>
            <div
              style={{
                position: "fixed",
                inset: 0,
                pointerEvents: "none",
                zIndex: 9200,
                display: "grid",
                placeItems: "center",
                ...getBootFadeStyle(0, BOOT_BEZEL_FADE_DURATION_MS, 1)
              }}
            >
              <div
                style={{
                  width: `${DEFAULT_BEZEL_LAYOUT.frameDiameter}px`,
                  height: `${DEFAULT_BEZEL_LAYOUT.frameDiameter}px`,
                  borderRadius: "50%",
                  pointerEvents: "none",
                  transform: "scale(1.002)",
                  background: `
                    radial-gradient(
                      circle at center,
                      rgba(0,0,0,0) ${DEFAULT_BEZEL_LAYOUT.frameClearStop}px,
                      rgba(255,255,255,0.018) ${DEFAULT_BEZEL_LAYOUT.frameGlowStop}px,
                      rgba(0,0,0,0.12) ${DEFAULT_BEZEL_LAYOUT.frameOuterStop - 66}px,
                      rgba(0,0,0,0.06) ${DEFAULT_BEZEL_LAYOUT.frameOuterStop}px
                    )
                  `
                }}
              />
            </div>
            <div
              style={{
                position: "fixed",
                inset: 0,
                pointerEvents: "none",
                zIndex: 9300,
                background: `
                  radial-gradient(
                    circle ${bezel.radius}px at center,
                    transparent 0px,
                    transparent ${DEFAULT_BEZEL_LAYOUT.clearRadius}px,
                    rgba(0,0,0,0.62) ${DEFAULT_BEZEL_LAYOUT.transitionRadius}px,
                    rgba(0,0,0,${bezel.opacity}) ${DEFAULT_BEZEL_LAYOUT.blackoutRadius}px,
                    black ${DEFAULT_BEZEL_LAYOUT.fullBlackRadius}px
                  )
                `,
                ...getBootFadeStyle(0, BOOT_BEZEL_FADE_DURATION_MS, 1)
              }}
            />
            <div
              style={{
                position: "fixed",
                inset: 0,
                pointerEvents: "none",
                zIndex: 9301,
                background: `
                  linear-gradient(
                    to right,
                    rgba(0,0,0,0.92) 0px,
                    rgba(0,0,0,0.82) ${SAFE_MARGIN.left}px,
                    rgba(0,0,0,0.36) ${SAFE_MARGIN.left + 70}px,
                    transparent ${SAFE_MARGIN.left + 190}px
                  ),
                  linear-gradient(
                    to top,
                    rgba(0,0,0,0.94) 0px,
                    rgba(0,0,0,0.8) ${SAFE_MARGIN.bottom}px,
                    rgba(0,0,0,0.34) ${SAFE_MARGIN.bottom + 56}px,
                    transparent ${SAFE_MARGIN.bottom + 180}px
                  ),
                  linear-gradient(
                    to bottom,
                    rgba(0,0,0,0.56) 0px,
                    rgba(0,0,0,0.28) 48px,
                    transparent 170px
                  ),
                  linear-gradient(
                    to left,
                    rgba(0,0,0,0.68) 0px,
                    rgba(0,0,0,0.32) 68px,
                    transparent 190px
                  )
                `,
                ...getBootFadeStyle(0, BOOT_BEZEL_FADE_DURATION_MS, 1)
              }}
            />
            <div
              style={{
                position: "fixed",
                inset: 0,
                pointerEvents: "none",
                zIndex: 9302,
                background: `
                  radial-gradient(
                    circle at bottom left,
                    rgba(0,0,0,0.98) 0px,
                    rgba(0,0,0,0.94) ${SAFE_MARGIN_CORNER}px,
                    rgba(0,0,0,0.72) ${SAFE_MARGIN.left + 68}px,
                    rgba(0,0,0,0.26) ${SAFE_MARGIN.left + 172}px,
                    transparent ${SAFE_MARGIN.left + 310}px
                  ),
                  radial-gradient(
                    circle at 18% 82%,
                    rgba(0,0,0,0.42) 0px,
                    rgba(0,0,0,0.18) 190px,
                    transparent 340px
                  )
                `,
                ...getBootFadeStyle(40, BOOT_BEZEL_FADE_DURATION_MS, 1)
              }}
            />
          </>
        )}

        <div
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            zIndex: 9800,
            color: "rgba(255,255,255,0.8)",
            fontFamily: "monospace",
            letterSpacing: "1px",
            ...getBootMotionStyle(420, 720, 12)
          }}
        >
          <div style={{
            position: "fixed",
            top: 20,
            left: "50%",
            transform: "translateX(-50%)",
            opacity: 0.62,
            letterSpacing: "2px",
            zIndex: 9800
          }}>
            SAT-ISR-093 | ORBITAL NODE 7
          </div>

          <div style={{ position: "fixed", top: 20, left: 20, zIndex: 9800 }}>
            <div>LAT: {telemetry.lat} deg</div>
            <div>LON: {telemetry.lon} deg</div>
            <div>ALT: {telemetry.alt} KM</div>
            <div>UTC: {telemetry.time}</div>
          </div>

          <div style={{
            position: "fixed",
            top: 20,
            right: 20,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            zIndex: 9800
          }}>
            <div style={{
              width: "10px",
              height: "10px",
              borderRadius: "50%",
              background: "red",
              animation: "blink 1s infinite"
            }} />
            <div>REC</div>
          </div>
        </div>
      </>

      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 11000,
          display: "grid",
          placeItems: "center",
          pointerEvents: isBooting ? "auto" : "none",
          background:
            "radial-gradient(circle at center, rgba(10,16,14,0.92) 0%, rgba(2,4,4,0.98) 72%, rgba(0,0,0,1) 100%)",
          color: "rgba(182, 232, 204, 0.92)",
          fontFamily: "Consolas, 'Courier New', monospace",
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          opacity: isBooting ? 1 : 0,
          transition: "opacity 420ms ease, transform 420ms ease",
          transform: isBooting ? "translateY(0)" : "translateY(-6px)"
        }}
      >
        <div style={{ textAlign: "center", minWidth: "320px" }}>
          <div style={{ fontSize: "11px", opacity: 0.58, marginBottom: "12px" }}>
            Meridian ISR
          </div>
          <div style={{ fontSize: "18px", fontWeight: "700", marginBottom: "8px" }}>
            System Booting
          </div>
          <div style={{ fontSize: "11px", opacity: 0.64 }}>
            Initializing sensor and overlay systems
          </div>
          <div
            style={{
              marginTop: "22px",
              paddingTop: "12px",
              borderTop: "1px solid rgba(142, 205, 167, 0.14)",
              display: "grid",
              gap: "6px",
              textAlign: "left"
            }}
          >
            {BOOT_STATUS_MESSAGES.map((message, index) => {
              const isVisible = index < visibleBootMessageCount
              const isLatestVisible = index === visibleBootMessageCount - 1

              return (
                <div
                  key={message}
                  style={{
                    fontSize: "10px",
                    opacity: isVisible ? (isLatestVisible ? 0.9 : 0.56) : 0,
                    transform: isVisible ? "translateY(0)" : "translateY(5px)",
                    transition:
                      "opacity 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                    textShadow: isVisible
                      ? "0 0 8px rgba(120, 255, 156, 0.16)"
                      : "none",
                    color: isLatestVisible
                      ? "rgba(186, 236, 202, 0.94)"
                      : "rgba(164, 212, 182, 0.82)"
                  }}
                >
                  {`> ${message}`}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <style>
        {`
          @keyframes blink {
            0% { opacity: 1; }
            50% { opacity: 0.2; }
            100% { opacity: 1; }
          }

          @keyframes opticGlassSweep {
            0% { transform: translateX(-10px) rotate(-8deg); opacity: 0.88; }
            50% { transform: translateX(4px) rotate(-6deg); opacity: 0.94; }
            100% { transform: translateX(12px) rotate(-4deg); opacity: 0.82; }
          }
        `}
      </style>
    </div>
  )
}
