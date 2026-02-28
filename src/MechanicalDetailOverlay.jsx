import React from "react"

const screwAngles = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5]
const engravedTicks = Array.from({ length: 48 }, (_, index) => ({
  angle: index * 7.5,
  isMajor: index % 6 === 0,
  key: `engraved-tick-${index}`
}))

const polarPosition = (angle, radius) => {
  const radians = ((angle - 90) * Math.PI) / 180

  return {
    left: `${50 + Math.cos(radians) * radius}%`,
    top: `${50 + Math.sin(radians) * radius}%`
  }
}

const MechanicalDetailOverlay = React.memo(function MechanicalDetailOverlay({
  housingDiameter
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: "50%",
        pointerEvents: "none",
        zIndex: 5,
        "--housing-diameter": `${housingDiameter}vh`
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "3%",
          borderRadius: "50%",
          background: `
            repeating-linear-gradient(
              0deg,
              rgba(255,255,255,0.02) 0px,
              rgba(255,255,255,0.02) 1px,
              transparent 1px,
              transparent 4px
            ),
            repeating-linear-gradient(
              90deg,
              rgba(0,0,0,0.045) 0px,
              rgba(0,0,0,0.045) 1px,
              transparent 1px,
              transparent 5px
            )
          `,
          opacity: 0.18,
          mixBlendMode: "overlay"
        }}
      />

      {screwAngles.map((angle) => (
        <div
          key={`screw-${angle}`}
          style={{
            position: "absolute",
            ...polarPosition(angle, 41.5),
            width: "6.2%",
            height: "6.2%",
            transform: "translate(-50%, -50%)",
            borderRadius: "50%",
            background:
              "radial-gradient(circle at 35% 35%, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.08) 18%, rgba(67,71,74,0.84) 45%, rgba(11,13,15,0.98) 100%)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.18), inset 0 -1px 0 rgba(0,0,0,0.8)"
          }}
        >
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: "58%",
              height: 1,
              background: "rgba(20,22,24,0.85)",
              boxShadow: "0 0 0 1px rgba(255,255,255,0.05)",
              transform: `translate(-50%, -50%) rotate(${angle}deg)`
            }}
          />
        </div>
      ))}

      {engravedTicks.map(({ angle, isMajor, key }) => (
        <div
          key={key}
          style={{
            position: "absolute",
            ...polarPosition(angle, 34.5),
            width: isMajor ? "6.5%" : "3.6%",
            height: 1,
            transform: `translate(-50%, -50%) rotate(${angle}deg)`,
            background: isMajor
              ? "rgba(255,255,255,0.16)"
              : "rgba(255,255,255,0.09)",
            boxShadow: "0 1px 0 rgba(0,0,0,0.38)"
          }}
        />
      ))}

      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: "14%",
          transform: "translateX(-50%)",
          color: "rgba(255,255,255,0.22)",
          fontFamily: "monospace",
          fontSize: "clamp(8px, 0.55vw, 10px)",
          letterSpacing: "0.28em",
          whiteSpace: "nowrap",
          textShadow: "0 1px 0 rgba(0,0,0,0.6)"
        }}
      >
        MX-ISR 07-24A
      </div>
    </div>
  )
})

export default MechanicalDetailOverlay
