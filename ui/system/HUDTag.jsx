import React from "react"
import "./hudSystem.css"
import { HUD_THEME_VARS, joinClassNames } from "./hudTheme"

/*
Example usage:

<HUDTag tone="danger" active>
  Escalating
</HUDTag>
*/

export default function HUDTag({
  children,
  className = "",
  style,
  tone = "default",
  active = false,
  as = "span"
}) {
  return React.createElement(
    as,
    {
      className: joinClassNames(
        "hud-tag",
        `hud-tone-${tone}`,
        active && "hud-tag--active",
        className
      ),
      style: {
        ...HUD_THEME_VARS,
        ...style
      }
    },
    children
  )
}
