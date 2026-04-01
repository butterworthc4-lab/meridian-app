import React from "react"
import "./hudSystem.css"
import { HUD_THEME_VARS, joinClassNames } from "./hudTheme"

/*
Example usage:

<HUDLabel
  label="Priority Score"
  value="82.40"
  meta="Weighted by freshness and category"
/>
*/

export default function HUDLabel({
  label,
  value,
  meta,
  children,
  className = "",
  style,
  tone = "default",
  inline = false
}) {
  return (
    <div
      className={joinClassNames(
        "hud-label",
        `hud-tone-${tone}`,
        inline ? "hud-label--inline" : "hud-label--stacked",
        className
      )}
      style={{
        ...HUD_THEME_VARS,
        ...style
      }}
    >
      {label ? <div className="hud-label__key">{label}</div> : null}
      <div className="hud-label__value">{value ?? children}</div>
      {meta ? <div className="hud-label__meta">{meta}</div> : null}
    </div>
  )
}
