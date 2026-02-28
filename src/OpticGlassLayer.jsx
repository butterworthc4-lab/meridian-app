import React from "react"

const OpticGlassLayer = React.memo(function OpticGlassLayer({ housingDiameter }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: "14.5%",
        borderRadius: "50%",
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 2,
        "--housing-diameter": `${housingDiameter}vh`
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
              rgba(255,255,255,0.035) 0%,
              rgba(96,118,136,0.022) 42%,
              rgba(12,18,24,0.18) 68%,
              rgba(4,6,8,0.44) 86%,
              rgba(0,0,0,0.72) 100%
            ),
            radial-gradient(
              circle at 18% 20%,
              rgba(255,255,255,0.05) 0%,
              rgba(255,255,255,0.018) 14%,
              transparent 28%
            ),
            radial-gradient(
              circle at 78% 76%,
              rgba(80,122,160,0.05) 0%,
              rgba(80,122,160,0.012) 18%,
              transparent 34%
            )
          `,
          boxShadow:
            "inset 0 0 28px rgba(0,0,0,0.34), inset 0 0 4px rgba(255,255,255,0.06)"
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: "8%",
          borderRadius: "50%",
          background:
            "linear-gradient(132deg, transparent 26%, rgba(255,255,255,0.07) 38%, rgba(255,255,255,0.02) 47%, transparent 59%)",
          mixBlendMode: "screen",
          opacity: 0.65,
          transform: "rotate(-6deg)"
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background:
            "radial-gradient(circle at 50% 50%, transparent 74%, rgba(173,195,214,0.028) 82%, rgba(71,111,150,0.034) 86%, rgba(171,86,60,0.024) 90%, transparent 95%)",
          opacity: 0.9
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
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
  )
})

export default OpticGlassLayer
