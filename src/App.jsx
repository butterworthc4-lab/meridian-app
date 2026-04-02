import React, { useEffect, useRef, useState } from "react"
import * as Cesium from "cesium"
import "cesium/Build/Cesium/Widgets/widgets.css"
import CrosshairOverlay from "./CrosshairOverlay"
import {
  createCinematicDirector,
  getAutoMode,
  toggleAutoMode
} from "./camera/CinematicDirector"
import ThreatLayerSystem from "./dataLayers/ThreatLayerSystem"
import StrategicOverviewSystem from "./dataLayers/StrategicOverviewSystem"
import { createCursorController } from "./ui/system/CursorController"

Cesium.Ion.defaultAccessToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiI0ODY1ODc0OC1lMGFlLTRkNGYtOTNjMy01ZDM4NzIyMmRmYjciLCJpZCI6Mzk1MzYzLCJpYXQiOjE3NzIxOTQ0OTZ9.Cfusp6uLS3I7Lw4gft9uZivnRDrmVj7m10QChylyw2w"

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
  const strategicOverviewRef = useRef(null)
  const cursorControllerRef = useRef(null)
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
    crt: false
  })
  const [viewerInstance, setViewerInstance] = useState(null)
  const [housingEnabled, setHousingEnabled] = useState(false)
  const [housingSize, setHousingSize] = useState(55)
  const [threatLayerEnabled, setThreatLayerEnabled] = useState(false)
  const [strategicOverviewEnabled, setStrategicOverviewEnabled] = useState(false)

  const handleStrategicOverviewToggle = () => {
    if (!threatLayerRef.current || !strategicOverviewRef.current) {
      return
    }

    if (!threatLayerRef.current.enabled) {
      threatLayerRef.current.enable()
      setThreatLayerEnabled(true)
    }

    strategicOverviewRef.current.toggle()
    setStrategicOverviewEnabled(strategicOverviewRef.current.enabled)
  }

  useEffect(() => {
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
      threatLayerRef.current.enable()
      setThreatLayerEnabled(true)
    }

    if (!strategicOverviewRef.current && threatLayerRef.current) {
      strategicOverviewRef.current = new StrategicOverviewSystem(
        viewer,
        threatLayerRef.current
      )
    }

    if (!cinematicDirectorRef.current && threatLayerRef.current) {
      cinematicDirectorRef.current = createCinematicDirector(
        threatLayerRef.current.cameraDirector
      )
    }

    const autoModeIndicator = createAutoModeIndicator(
      viewer.container.parentElement ?? viewer.container
    )

    const onPostRender = () => {
      const carto = Cesium.Cartographic.fromCartesian(viewer.camera.position)
      const lat = Cesium.Math.toDegrees(carto.latitude).toFixed(2)
      const lon = Cesium.Math.toDegrees(carto.longitude).toFixed(2)
      const alt = (carto.height / 1000).toFixed(0)
      const utc = new Date().toISOString().replace("T", " ").substring(0, 19)

      telemetryRef.current.lat = lat
      telemetryRef.current.lon = lon
      telemetryRef.current.alt = alt
      telemetryRef.current.time = utc
    }

    viewer.scene.postRender.addEventListener(onPostRender)

    const telemetrySyncInterval = window.setInterval(() => {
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
    }, 200)

    const onCinematicTick = (clock) => {
      if (
        !cinematicDirectorRef.current ||
        !threatLayerRef.current?.enabled ||
        strategicOverviewRef.current?.enabled
      ) {
        return
      }

      cinematicDirectorRef.current.update(
        threatLayerRef.current.threats,
        clock.currentTime.secondsOfDay
      )
    }

    viewer.clock.onTick.addEventListener(onCinematicTick)

    const nightVisionStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        uniform float time;
        in vec2 v_textureCoordinates;

        float random(vec2 co){
          return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
        }

        void main() {
          vec2 uv = v_textureCoordinates;
          vec4 color = texture(colorTexture, uv);

          float luminance = dot(color.rgb, vec3(0.299, 0.587, 0.114));
          vec3 nightColor = vec3(0.0, luminance * 1.4, 0.0);

          float grain = random(uv * time) * 0.08;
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

        float random(vec2 co){
          return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
        }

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

          float grain = random(uv * (time * 0.6)) * 0.03;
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

    const crtStage = new Cesium.PostProcessStage({
      fragmentShader: `
        uniform sampler2D colorTexture;
        uniform float time;
        in vec2 v_textureCoordinates;

        void main() {

          vec2 uv = v_textureCoordinates;

          // --- Subtle barrel distortion ---
          vec2 centered = uv - 0.5;
          float dist = dot(centered, centered);
          uv += centered * dist * 0.08;

          vec4 color = texture(colorTexture, uv);

          // --- Scanlines ---
          float scanline = sin(uv.y * 900.0) * 0.04;
          color.rgb -= scanline;

          // --- Chromatic aberration ---
          float shift = 0.0015;
          float r = texture(colorTexture, uv + vec2(shift, 0.0)).r;
          float g = color.g;
          float b = texture(colorTexture, uv - vec2(shift, 0.0)).b;
          color = vec4(r, g, b, 1.0);

          // --- Vignette ---
          float vignette = smoothstep(0.8, 0.3, distance(v_textureCoordinates, vec2(0.5)));
          color.rgb *= vignette;

          // --- Subtle noise ---
          float noise = fract(sin(dot(uv * time, vec2(12.9898,78.233))) * 43758.5453);
          color.rgb += (noise - 0.5) * 0.03;

          out_FragColor = color;
        }
      `,
      uniforms: {
        time: () => performance.now() / 1000
      }
    })

    viewer.scene.postProcessStages.add(crtStage)
    crtStage.enabled = false

    const handleKey = (e) => {
      const key = e.key.toLowerCase()

      if (key === "1") {
        setHousingEnabled((prev) => !prev)
      }

      if (key === "arrowleft") {
        setHousingSize((prev) => Math.min(prev + 2, 85))
      }

      if (key === "arrowright") {
        setHousingSize((prev) => Math.max(prev - 2, 40))
      }

      if (key === "n") {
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
        const newState = !crtStage.enabled
        crtStage.enabled = newState
        setModeState((prev) => ({
          ...prev,
          crt: newState
        }))
      }

      if (key === "s") {
        handleStrategicOverviewToggle()
      }

      if (key === "i") {
        toggleAutoMode()
        autoModeIndicator?.sync?.()
      }
    }

    window.addEventListener("keydown", handleKey)

    return () => {
      window.removeEventListener("keydown", handleKey)
      viewer.scene.postRender.removeEventListener(onPostRender)
      viewer.clock.onTick.removeEventListener(onCinematicTick)
      window.clearInterval(telemetrySyncInterval)
      autoModeIndicator?.element?.remove?.()
      if (strategicOverviewRef.current) {
        strategicOverviewRef.current.disable()
        strategicOverviewRef.current = null
      }
      cinematicDirectorRef.current = null
      if (threatLayerRef.current) {
        threatLayerRef.current.destroy()
        threatLayerRef.current = null
      }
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

    if (threatLayerRef.current.enabled) {
      if (strategicOverviewRef.current?.enabled) {
        strategicOverviewRef.current.disable()
        setStrategicOverviewEnabled(false)
      }
      threatLayerRef.current.disable()
      setThreatLayerEnabled(false)
      return
    }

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
        style={{ width: "100%", height: "100%" }}
      />

      <CrosshairOverlay viewer={viewerInstance} mode={modeState} />

      <div
        style={{
          position: "fixed",
          bottom: 20,
          left: 20,
          zIndex: 9900,
          pointerEvents: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }}
      >
        <button
          type="button"
          onClick={handleThreatLayerToggle}
          style={getControlButtonStyle(threatLayerEnabled)}
        >
          Toggle Threat Layer
        </button>
        <button
          type="button"
          onClick={handleStrategicOverviewToggle}
          style={getControlButtonStyle(strategicOverviewEnabled)}
        >
          Strategic Overview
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
              placeItems: "center"
            }}
          >
            <div
              style={{
                width: `${housingSize}vh`,
                height: `${housingSize}vh`,
                borderRadius: "50%",
                pointerEvents: "none",
                transform: "scale(1.002)",
                background: `
                  radial-gradient(
                    circle at center,
                    rgba(0,0,0,0) 70%,
                    rgba(255,255,255,0.02) 85%,
                    rgba(0,0,0,0.06) 100%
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
                  circle ${housingSize}vh at center,
                  transparent 0%,
                  transparent 75%,
                  rgba(0,0,0,0.85) 90%,
                  black 100%
                )
              `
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
          letterSpacing: "1px"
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

      <style>
        {`
          @keyframes blink {
            0% { opacity: 1; }
            50% { opacity: 0.2; }
            100% { opacity: 1; }
          }
        `}
      </style>
    </div>
  )
}
