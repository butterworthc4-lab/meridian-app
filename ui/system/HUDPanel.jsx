import React from "react"
import "./hudSystem.css"
import { HUD_THEME_VARS, joinClassNames } from "./hudTheme"

/*
Example usage:

<HUDPanel title="Threat Brief" eyebrow="Priority Feed" footer="Updated 12:42Z">
  <HUDLabel label="Severity" value="Critical / 78" />
  <HUDDivider label="Summary" />
  <HUDLabel
    label="Assessment"
    value="Coordinated air-defense chatter detected across the sector."
  />
</HUDPanel>
*/

export default function HUDPanel({
  children,
  className = "",
  style,
  bodyStyle,
  title,
  eyebrow,
  footer,
  tone = "default",
  compact = false,
  pointerEvents = "auto",
  as = "section"
}) {
  return React.createElement(
    as,
    {
      className: joinClassNames(
        "hud-panel",
        `hud-tone-${tone}`,
        compact && "hud-panel--compact",
        className
      ),
      style: {
        ...HUD_THEME_VARS,
        pointerEvents,
        ...style
      }
    },
    <>
      {(eyebrow || title) && (
        <header className="hud-panel__header">
          <div>
            {eyebrow ? <div className="hud-panel__eyebrow">{eyebrow}</div> : null}
            {title ? <div className="hud-panel__title">{title}</div> : null}
          </div>
        </header>
      )}

      <div className="hud-panel__body" style={bodyStyle}>
        {children}
      </div>

      {footer ? <footer className="hud-panel__footer">{footer}</footer> : null}
    </>
  )
}
