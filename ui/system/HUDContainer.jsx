import React from "react"
import "./hudSystem.css"
import { HUD_SPACING, HUD_THEME_VARS, joinClassNames, toCssUnit } from "./hudTheme"

/*
Example usage:

<HUDContainer top={24} left={24} width={320}>
  <HUDPanel title="Sector Watch" eyebrow="Northern AO">
    <HUDLabel label="Region" value="Kyiv Axis" />
  </HUDPanel>
</HUDContainer>
*/

export default function HUDContainer({
  children,
  className = "",
  style,
  position = "absolute",
  inset,
  top,
  right,
  bottom,
  left,
  width,
  height,
  minWidth,
  maxWidth,
  gap = HUD_SPACING.md,
  direction = "column",
  align = "stretch",
  justify = "flex-start",
  zIndex = 8400,
  pointerEvents = "none"
}) {
  return (
    <div
      className={joinClassNames("hud-container", className)}
      style={{
        ...HUD_THEME_VARS,
        position,
        ...(inset != null ? { inset: toCssUnit(inset) } : {}),
        ...(top != null ? { top: toCssUnit(top) } : {}),
        ...(right != null ? { right: toCssUnit(right) } : {}),
        ...(bottom != null ? { bottom: toCssUnit(bottom) } : {}),
        ...(left != null ? { left: toCssUnit(left) } : {}),
        ...(width != null ? { width: toCssUnit(width) } : {}),
        ...(height != null ? { height: toCssUnit(height) } : {}),
        ...(minWidth != null ? { minWidth: toCssUnit(minWidth) } : {}),
        ...(maxWidth != null ? { maxWidth: toCssUnit(maxWidth) } : {}),
        display: "flex",
        flexDirection: direction,
        gap: toCssUnit(gap),
        alignItems: align,
        justifyContent: justify,
        zIndex,
        pointerEvents,
        ...style
      }}
    >
      {children}
    </div>
  )
}
