import React, { useEffect, useRef } from "react";
import * as Cesium from "cesium";

export default function CrosshairOverlay({ viewer, mode }) {
  const verticalRef = useRef(null);
  const horizontalRef = useRef(null);
  const reticleRef = useRef(null);
  const ringRef = useRef(null);
  const dotRef = useRef(null);
  const verticalCenterRef = useRef(null);
  const horizontalCenterRef = useRef(null);
  const coordRef = useRef(null);
  const scratchPositionRef = useRef(null);

  const getColor = (nextMode) => {
    if (nextMode?.flir) return "rgba(255,170,60,0.95)";
    if (nextMode?.nvg) return "rgba(120,255,100,0.95)";
    if (nextMode?.crt) return "rgba(160,255,140,0.6)";
    return "rgba(140,255,120,0.85)";
  };

  const color = getColor(mode);

  useEffect(() => {
    scratchPositionRef.current = new Cesium.Cartesian2();
    let lineX = 0;
    let lineY = 0;
    let targetX = 0;
    let targetY = 0;
    let reticleX = 0;
    let reticleY = 0;
    let parallaxX = 0;
    let parallaxY = 0;
    let reticleScale = 1;
    let focusLockStartedAt = null;
    let animationFrameId = 0;

    const startX = window.innerWidth / 2;
    const startY = window.innerHeight / 2;
    lineX = startX;
    lineY = startY;
    targetX = startX;
    targetY = startY;
    reticleX = startX;
    reticleY = startY;

    const applyReticleTransform = () => {
      if (!reticleRef.current) {
        return;
      }

      reticleRef.current.style.left = `${reticleX}px`;
      reticleRef.current.style.top = `${reticleY}px`;
      reticleRef.current.style.transform =
        `translate(-50%, -50%) translate(${parallaxX}px, ${parallaxY}px) scale(${reticleScale})`;
    };

    const handleMove = (e) => {
      const x = e.clientX;
      const y = e.clientY;
      const centerX = window.innerWidth / 2;
      const centerY = window.innerHeight / 2;
      const deltaX = x - centerX;
      const deltaY = y - centerY;
      parallaxX = deltaX * 0.012;
      parallaxY = deltaY * 0.012;

      targetX = x;
      targetY = y;
      reticleX = x;
      reticleY = y;
      applyReticleTransform();

      if (viewer && coordRef.current) {
        const windowPosition = scratchPositionRef.current;
        windowPosition.x = x;
        windowPosition.y = y;

        const cartesian = viewer.camera.pickEllipsoid(
          windowPosition,
          viewer.scene.globe.ellipsoid
        );

        if (cartesian) {
          const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
          const lat = Cesium.Math.toDegrees(cartographic.latitude).toFixed(4);
          const lon = Cesium.Math.toDegrees(cartographic.longitude).toFixed(4);

          coordRef.current.style.display = "block";
          coordRef.current.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
          coordRef.current.innerText = `LAT: ${lat}\u00B0\nLON: ${lon}\u00B0`;
        } else {
          coordRef.current.style.display = "none";
        }
      }
    };

    const handleFocusLock = () => {
      focusLockStartedAt = performance.now();
    };

    const animate = (timestamp) => {
      lineX += (targetX - lineX) * 0.06;
      lineY += (targetY - lineY) * 0.06;

      if (focusLockStartedAt !== null) {
        const elapsed = timestamp - focusLockStartedAt;

        if (elapsed <= 120) {
          reticleScale = 1 + (elapsed / 120) * 0.1;
        } else if (elapsed <= 260) {
          reticleScale = 1.1 - ((elapsed - 120) / 140) * 0.1;
        } else {
          reticleScale = 1;
          focusLockStartedAt = null;
        }
      } else {
        reticleScale += (1 - reticleScale) * 0.22;
      }

      if (verticalRef.current) {
        verticalRef.current.style.left = `${lineX}px`;
      }

      if (horizontalRef.current) {
        horizontalRef.current.style.top = `${lineY}px`;
      }

      applyReticleTransform();
      animationFrameId = requestAnimationFrame(animate);
    };

    animationFrameId = requestAnimationFrame(animate);
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("meridian:focus-lock", handleFocusLock);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("meridian:focus-lock", handleFocusLock);
      window.cancelAnimationFrame(animationFrameId);
    };
  }, [viewer]);

  useEffect(() => {
    const glowStrength = mode?.nvg ? 14 : 8

    if (verticalRef.current) {
      verticalRef.current.style.backgroundImage = `repeating-linear-gradient(
        to bottom,
        ${color},
        ${color} 4px,
        transparent 4px,
        transparent 8px
      )`;
      verticalRef.current.style.boxShadow = `0 0 4px ${color}`;
    }

    if (horizontalRef.current) {
      horizontalRef.current.style.backgroundImage = `repeating-linear-gradient(
        to right,
        ${color},
        ${color} 4px,
        transparent 4px,
        transparent 8px
      )`;
      horizontalRef.current.style.boxShadow = `0 0 4px ${color}`;
    }

    if (ringRef.current) {
      ringRef.current.style.borderColor = color;
      ringRef.current.style.boxShadow = `
        0 0 ${glowStrength}px ${color},
        0 0 ${glowStrength * 0.5}px ${color}
      `;
    }

    if (dotRef.current) {
      dotRef.current.style.background = color;
      dotRef.current.style.boxShadow = `0 0 6px ${color}`;
    }

    if (verticalCenterRef.current) {
      verticalCenterRef.current.style.background = color;
      verticalCenterRef.current.style.boxShadow = `0 0 4px ${color}`;
    }

    if (horizontalCenterRef.current) {
      horizontalCenterRef.current.style.background = color;
      horizontalCenterRef.current.style.boxShadow = `0 0 4px ${color}`;
    }

    if (coordRef.current) {
      coordRef.current.style.color = color;
      coordRef.current.style.borderColor = color;
      coordRef.current.style.boxShadow = `0 0 6px ${color}`;
    }

    if (reticleRef.current) {
      reticleRef.current.style.filter = mode?.nvg ? "brightness(1.15)" : "none";
    }
  }, [mode, color]);

  return (
    <div
      id="meridian-crosshair-overlay"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        overflow: "visible",
      }}
    >
      <div
        ref={verticalRef}
        style={{
          position: "fixed",
          top: 0,
          bottom: 0,
          width: "1px",
          left: "0px",
          pointerEvents: "none",
          zIndex: 9000,
          backgroundImage: `repeating-linear-gradient(
            to bottom,
            ${color},
            ${color} 4px,
            transparent 4px,
            transparent 8px
          )`,
          boxShadow: `0 0 4px ${color}`,
        }}
      />

      <div
        ref={horizontalRef}
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          height: "1px",
          top: "0px",
          pointerEvents: "none",
          zIndex: 9000,
          backgroundImage: `repeating-linear-gradient(
            to right,
            ${color},
            ${color} 4px,
            transparent 4px,
            transparent 8px
          )`,
          boxShadow: `0 0 4px ${color}`,
        }}
      />

      <div
        ref={reticleRef}
        style={{
          position: "fixed",
          left: "50vw",
          top: "50vh",
          width: "28px",
          height: "28px",
          pointerEvents: "none",
          zIndex: 9600,
          willChange: "transform",
        }}
      >
        <div
          ref={ringRef}
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            border: `1px solid ${color}`,
            borderRadius: "50%",
            boxShadow: `0 0 8px ${color}`,
          }}
        />
        <div
          ref={verticalCenterRef}
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: "1px",
            background: color,
            transform: "translateX(-50%)",
            boxShadow: `0 0 4px ${color}`,
          }}
        />
        <div
          ref={horizontalCenterRef}
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            right: 0,
            height: "1px",
            background: color,
            transform: "translateY(-50%)",
            boxShadow: `0 0 4px ${color}`,
          }}
        />
        <div
          ref={dotRef}
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: "4px",
            height: "4px",
            background: color,
            borderRadius: "50%",
            transform: "translate(-50%, -50%)",
            boxShadow: `0 0 6px ${color}`,
          }}
        />
      </div>

      <div
        ref={coordRef}
        style={{
          position: "fixed",
          fontFamily: "monospace",
          fontSize: "11px",
          padding: "4px 6px",
          background: "rgba(0,0,0,0.6)",
          border: `1px solid ${color}`,
          color,
          boxShadow: `0 0 6px ${color}`,
          whiteSpace: "pre",
          pointerEvents: "none",
          display: "none",
          zIndex: 9700,
        }}
      />
    </div>
  );
}
