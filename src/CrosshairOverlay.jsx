import React, { useEffect, useRef } from "react"
import * as Cesium from "cesium"

const getCrosshairColor = (mode) => {
  if (mode?.flir) return "rgba(255,170,60,0.95)"
  if (mode?.nvg) return "rgba(120,255,100,0.95)"
  if (mode?.crt) return "rgba(160,255,140,0.6)"
  return "rgba(140,255,120,0.85)"
}

const getCrosshairGlow = (mode) => {
  if (mode?.flir) return 8
  if (mode?.nvg) return 6
  if (mode?.crt) return 3
  return 4
}

export default function CrosshairOverlay({ viewer, mode }) {
  const crosshairRef = useRef(null)
  const crosshairContainerRef = useRef(null)
  const labelRef = useRef(null)
  const scratchPositionRef = useRef(null)
  const pointerPositionRef = useRef({ x: -9999, y: -9999 })
  const visibleRef = useRef(false)
  const color = getCrosshairColor(mode)
  const glow = getCrosshairGlow(mode)

  useEffect(() => {
    const crosshair = crosshairRef.current
    const crosshairContainer = crosshairContainerRef.current
    const label = labelRef.current

    if (!crosshair || !crosshairContainer || !label || !viewer) {
      return undefined
    }

    const ellipsoid = viewer.scene?.globe?.ellipsoid ?? Cesium.Ellipsoid.WGS84
    scratchPositionRef.current = new Cesium.Cartesian2()
    let frameId = 0

    const animate = (time) => {
      const { x, y } = pointerPositionRef.current
      const isFlir = crosshairContainer.dataset.flir === "true"
      const isNvg = crosshairContainer.dataset.nvg === "true"

      let scale = 1
      if (isFlir) {
        scale = 1 + Math.sin(time * 0.005) * 0.003
      }

      let opacity = 1
      if (isNvg) {
        opacity = 0.95 + Math.random() * 0.05
      }

      crosshair.style.transform = `translate3d(${x}px, ${y}px, 0)`
      crosshairContainer.style.transform = `translate(-50%, -50%) scale(${scale})`
      crosshairContainer.style.opacity = visibleRef.current ? `${opacity}` : "0"

      frameId = window.requestAnimationFrame(animate)
    }

    const handleMouseMove = (event) => {
      pointerPositionRef.current.x = event.clientX
      pointerPositionRef.current.y = event.clientY
      visibleRef.current = true

      const windowPosition = scratchPositionRef.current
      windowPosition.x = event.clientX
      windowPosition.y = event.clientY

      const cartesian = viewer.camera.pickEllipsoid(windowPosition, ellipsoid)

      if (!cartesian) {
        label.style.opacity = "0"
        return
      }

      const cartographic = Cesium.Cartographic.fromCartesian(cartesian)

      if (!cartographic) {
        label.style.opacity = "0"
        return
      }

      const latitude = Cesium.Math.toDegrees(cartographic.latitude).toFixed(4)
      const longitude = Cesium.Math.toDegrees(cartographic.longitude).toFixed(4)

      label.textContent = `LAT ${latitude}  LON ${longitude}`
      label.style.opacity = "1"
    }

    const handleMouseLeave = () => {
      visibleRef.current = false
      label.style.opacity = "0"
    }

    const handleMouseOut = (event) => {
      if (event.relatedTarget) {
        return
      }

      handleMouseLeave()
    }

    window.addEventListener("mousemove", handleMouseMove, { passive: true })
    window.addEventListener("mouseout", handleMouseOut)
    window.addEventListener("blur", handleMouseLeave)
    frameId = window.requestAnimationFrame(animate)

    return () => {
      window.cancelAnimationFrame(frameId)
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseout", handleMouseOut)
      window.removeEventListener("blur", handleMouseLeave)
    }
  }, [viewer])

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 40,
        cursor: "none"
      }}
    >
      <div
        ref={crosshairRef}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          transform: "translate3d(-9999px, -9999px, 0)",
          pointerEvents: "none"
        }}
      >
        <div
          ref={crosshairContainerRef}
          data-flir={mode?.flir ? "true" : "false"}
          data-nvg={mode?.nvg ? "true" : "false"}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 0,
            height: 0,
            opacity: 0,
            pointerEvents: "none",
            transform: "translate(-50%, -50%) scale(1)",
            transformOrigin: "center",
            willChange: "transform, opacity"
          }}
        >
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: 1,
              height: 38,
              transform: "translate(-50%, -50%)",
              background: color,
              boxShadow: `0 0 ${glow}px ${color}`
            }}
          />

          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: 38,
              height: 1,
              transform: "translate(-50%, -50%)",
              background: color,
              boxShadow: `0 0 ${glow}px ${color}`
            }}
          />

          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: 18,
              height: 18,
              transform: "translate(-50%, -50%)",
              border: `1px solid ${color}`,
              borderRadius: "50%",
              boxShadow: `0 0 ${glow}px ${color}`
            }}
          />

          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: 4,
              height: 4,
              transform: "translate(-50%, -50%)",
              borderRadius: "50%",
              background: color,
              boxShadow: `0 0 ${glow}px ${color}`
            }}
          />

          <div
            ref={labelRef}
            style={{
              position: "absolute",
              top: "calc(50% + 18px)",
              left: "50%",
              transform: "translateX(-50%)",
              opacity: 0,
              color,
              fontFamily: "monospace",
              fontSize: 11,
              letterSpacing: "0.14em",
              whiteSpace: "nowrap",
              textShadow: `0 0 ${glow}px ${color}`,
              pointerEvents: "none"
            }}
          />
        </div>
      </div>
    </div>
  )
}
