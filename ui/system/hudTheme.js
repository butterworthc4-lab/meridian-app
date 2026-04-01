export const HUD_PALETTE = {
  background: "rgba(6, 13, 15, 0.9)",
  surface: "rgba(10, 18, 20, 0.88)",
  surfaceRaised: "rgba(14, 24, 27, 0.94)",
  border: "rgba(113, 144, 139, 0.34)",
  borderStrong: "rgba(152, 198, 190, 0.62)",
  accent: "#9cc9bf",
  accentSoft: "rgba(156, 201, 191, 0.32)",
  textPrimary: "#e1f1ec",
  textSecondary: "rgba(214, 232, 226, 0.76)",
  textMuted: "rgba(150, 170, 165, 0.78)",
  warning: "#caa762",
  danger: "#d96b61",
  shadow: "rgba(0, 0, 0, 0.52)"
}

export const HUD_SPACING = {
  xxs: 4,
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24
}

export const HUD_TYPOGRAPHY = {
  fontFamily:
    '"IBM Plex Mono", "Roboto Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
  labelSize: "10px",
  valueSize: "13px",
  titleSize: "12px",
  letterSpacing: "0.18em"
}

export const HUD_THEME_VARS = {
  "--hud-background": HUD_PALETTE.background,
  "--hud-surface": HUD_PALETTE.surface,
  "--hud-surface-raised": HUD_PALETTE.surfaceRaised,
  "--hud-border": HUD_PALETTE.border,
  "--hud-border-strong": HUD_PALETTE.borderStrong,
  "--hud-accent": HUD_PALETTE.accent,
  "--hud-accent-soft": HUD_PALETTE.accentSoft,
  "--hud-text-primary": HUD_PALETTE.textPrimary,
  "--hud-text-secondary": HUD_PALETTE.textSecondary,
  "--hud-text-muted": HUD_PALETTE.textMuted,
  "--hud-warning": HUD_PALETTE.warning,
  "--hud-danger": HUD_PALETTE.danger,
  "--hud-shadow": HUD_PALETTE.shadow,
  "--hud-font-family": HUD_TYPOGRAPHY.fontFamily,
  "--hud-label-size": HUD_TYPOGRAPHY.labelSize,
  "--hud-value-size": HUD_TYPOGRAPHY.valueSize,
  "--hud-title-size": HUD_TYPOGRAPHY.titleSize,
  "--hud-letter-spacing": HUD_TYPOGRAPHY.letterSpacing
}

export function toCssUnit(value) {
  if (value == null) {
    return undefined
  }

  return typeof value === "number" ? `${value}px` : value
}

export function joinClassNames(...values) {
  return values.filter(Boolean).join(" ")
}
