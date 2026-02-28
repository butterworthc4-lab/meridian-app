import React from "react"

const MechanicalBezel = React.memo(function MechanicalBezel({ housingDiameter }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: "50%",
        pointerEvents: "none",
        zIndex: 3,
        "--housing-diameter": `${housingDiameter}vh`
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: `
            conic-gradient(
              from 225deg,
              rgba(255,255,255,0.16) 0deg,
              rgba(255,255,255,0.1) 18deg,
              rgba(255,255,255,0.03) 44deg,
              rgba(0,0,0,0.2) 98deg,
              rgba(255,255,255,0.04) 154deg,
              rgba(255,255,255,0.18) 174deg,
              rgba(255,255,255,0.08) 188deg,
              rgba(0,0,0,0.18) 360deg
            ),
            radial-gradient(
              circle at 50% 50%,
              transparent 57%,
              rgba(18,20,22,0.06) 61%,
              rgba(38,42,45,0.48) 66%,
              rgba(82,88,92,0.56) 72%,
              rgba(21,24,27,0.95) 79%,
              rgba(5,7,8,0.98) 100%
            )
          `,
          boxShadow:
            "inset 0 0 24px rgba(0,0,0,0.78), inset 0 0 2px rgba(255,255,255,0.08)"
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: "0.8%",
          borderRadius: "50%",
          background:
            "repeating-linear-gradient(115deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.02) 2px, rgba(0,0,0,0.12) 4px, rgba(255,255,255,0.01) 7px)",
          mixBlendMode: "soft-light",
          opacity: 0.45
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: "8.5%",
          borderRadius: "50%",
          background:
            "radial-gradient(circle at 50% 50%, transparent 70%, rgba(0,0,0,0.88) 76%, rgba(0,0,0,0.28) 82%, transparent 88%)",
          opacity: 0.92
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: "11.5%",
          borderRadius: "50%",
          background: `
            conic-gradient(
              from 205deg,
              rgba(255,255,255,0.14) 0deg,
              rgba(255,255,255,0.04) 28deg,
              rgba(0,0,0,0.2) 110deg,
              rgba(255,255,255,0.06) 164deg,
              rgba(255,255,255,0.14) 194deg,
              rgba(0,0,0,0.18) 360deg
            ),
            radial-gradient(
              circle at 50% 50%,
              transparent 69%,
              rgba(92,98,102,0.38) 73%,
              rgba(42,46,49,0.82) 78%,
              rgba(10,12,14,0.98) 84%,
              transparent 89%
            )
          `,
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -1px 0 rgba(0,0,0,0.75)"
        }}
      />
    </div>
  )
})

export default MechanicalBezel
