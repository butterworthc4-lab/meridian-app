import React, { useEffect, useRef, useState } from "react"

const DEFAULT_REFRESH_INTERVAL_MS = 7000

const MOCK_MARKET_FRAMES = [
  [
    { symbol: "GOLD", changePercent: 0.8 },
    { symbol: "OIL", changePercent: 1.2 },
    { symbol: "NQ", changePercent: -0.6 }
  ],
  [
    { symbol: "GOLD", changePercent: 0.9 },
    { symbol: "OIL", changePercent: 1.1 },
    { symbol: "NQ", changePercent: -0.5 }
  ],
  [
    { symbol: "GOLD", changePercent: 0.7 },
    { symbol: "OIL", changePercent: 1.3 },
    { symbol: "NQ", changePercent: -0.7 }
  ]
]

function formatChange(changePercent) {
  const numericChange = Number(changePercent)

  if (!Number.isFinite(numericChange)) {
    return "0.0%"
  }

  const prefix = numericChange > 0 ? "+" : ""
  return `${prefix}${numericChange.toFixed(1)}%`
}

function getDirection(changePercent) {
  const numericChange = Number(changePercent)

  if (numericChange > 0) {
    return "up"
  }

  if (numericChange < 0) {
    return "down"
  }

  return "flat"
}

function getDirectionArrow(direction) {
  if (direction === "up") {
    return "↑"
  }

  if (direction === "down") {
    return "↓"
  }

  return "•"
}

async function defaultMarketStripSource(frameIndex) {
  return MOCK_MARKET_FRAMES[frameIndex % MOCK_MARKET_FRAMES.length]
}

const DEBUG_MARKET_STRIP = false

export default function MarketStrip({
  getSnapshot = defaultMarketStripSource,
  refreshIntervalMs = DEFAULT_REFRESH_INTERVAL_MS
}) {
  const frameRef = useRef(0)
  const [marketSnapshot, setMarketSnapshot] = useState(MOCK_MARKET_FRAMES[0])

  useEffect(() => {
    let cancelled = false

    const loadSnapshot = async () => {
      try {
        const nextSnapshot = await getSnapshot(frameRef.current)

        if (!cancelled && Array.isArray(nextSnapshot) && nextSnapshot.length > 0) {
          setMarketSnapshot(nextSnapshot)
        }
      } catch (error) {
        if (DEBUG_MARKET_STRIP) {
          console.log(
            `[MarketStrip] snapshot update failed: ${error instanceof Error ? error.message : "Unknown error"}`
          )
        }
      } finally {
        frameRef.current += 1
      }
    }

    loadSnapshot()
    const intervalId = window.setInterval(loadSnapshot, refreshIntervalMs)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [getSnapshot, refreshIntervalMs])

  return (
    <div
      style={{
        position: "fixed",
        left: "50%",
        bottom: 20,
        transform: "translateX(-50%)",
        zIndex: 9860,
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "8px 14px",
        border: "1px solid rgba(92, 170, 118, 0.2)",
        borderLeft: "3px solid rgba(118, 229, 158, 0.38)",
        background: "rgba(7, 13, 12, 0.78)",
        boxShadow: "0 14px 28px rgba(0, 0, 0, 0.24)",
        backdropFilter: "blur(6px)",
        color: "rgba(226, 235, 230, 0.92)",
        fontFamily: "Consolas, 'Courier New', monospace",
        letterSpacing: "0.06em",
        textTransform: "uppercase"
      }}
    >
      {marketSnapshot.map((asset) => {
        const direction = getDirection(asset.changePercent)
        const arrow = getDirectionArrow(direction)
        const color =
          direction === "up"
            ? "rgba(132, 196, 142, 0.96)"
            : direction === "down"
              ? "rgba(221, 114, 102, 0.96)"
              : "rgba(202, 209, 205, 0.8)"

        return (
          <div
            key={asset.symbol}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "7px",
              minWidth: "84px",
              justifyContent: "center"
            }}
          >
            <span
              style={{
                color: "rgba(205, 216, 210, 0.8)",
                fontSize: "11px"
              }}
            >
              {asset.symbol}
            </span>
            <span
              style={{
                color,
                fontSize: "13px",
                fontWeight: "700",
                textShadow:
                  direction === "flat" ? "none" : `0 0 10px ${color.replace("0.96", "0.18")}`
              }}
            >
              {arrow}
            </span>
            <span
              style={{
                color,
                fontSize: "12px",
                fontWeight: "600"
              }}
            >
              {formatChange(asset.changePercent)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
