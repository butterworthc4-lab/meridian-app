import React from "react"
import "./hudSystem.css"
import { HUD_THEME_VARS, joinClassNames } from "./hudTheme"

/*
Example usage:

<HUDDivider label="Intel Summary" />
*/

export default function HUDDivider({
  label,
  className = "",
  style,
  tone = "default",
  vertical = false
}) {
  if (vertical) {
    return (
      <div
        className={joinClassNames(
          "hud-divider",
          "hud-divider--vertical",
          `hud-tone-${tone}`,
          className
        )}
        style={{
          ...HUD_THEME_VARS,
          ...style
        }}
      />
    )
  }

  return (
    <div
      className={joinClassNames("hud-divider", `hud-tone-${tone}`, className)}
      style={{
        ...HUD_THEME_VARS,
        ...style
      }}
    >
      {label ? <span className="hud-divider__label">{label}</span> : null}
    </div>
  )
}
