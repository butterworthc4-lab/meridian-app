import * as Cesium from "cesium"

import { createCameraDirector } from "../camera/CameraDirector"
import soundManager from "../ui/system/SoundManager"

const THREAT_COLORS = {
  military: new Cesium.Color(0.65, 0.07, 0.07, 0.55),
  economic: new Cesium.Color(0.85, 0.45, 0.05, 0.55),
  cyber: new Cesium.Color(0.45, 0.1, 0.6, 0.55),
  political: new Cesium.Color(0.85, 0.85, 0.85, 0.45),
  natural: new Cesium.Color(0.75, 0.4, 0.15, 0.55)
}

const THREAT_STATES = {
  ACTIVE: "ACTIVE",
  ESCALATING: "ESCALATING",
  STABILIZING: "STABILIZING",
  DORMANT: "DORMANT"
}

const PANEL_SUBDUED_TITLE_COLOR = "rgba(186, 202, 193, 0.5)"
const PANEL_SUBDUED_VALUE_COLOR = "rgba(210, 221, 215, 0.74)"
const PANEL_SUBDUED_META_COLOR = "rgba(182, 195, 188, 0.6)"
const PANEL_STRONG_VALUE_COLOR = "rgba(238, 245, 241, 0.96)"
const PANEL_RISK_RED = "rgba(221, 114, 102, 0.96)"
const PANEL_RISK_RED_BORDER = "rgba(221, 114, 102, 0.34)"
const PANEL_RISK_RED_BG = "rgba(52, 15, 15, 0.22)"
const PANEL_RISK_GREEN = "rgba(132, 196, 142, 0.96)"
const PANEL_RISK_GREEN_BORDER = "rgba(132, 196, 142, 0.34)"
const PANEL_RISK_GREEN_BG = "rgba(17, 37, 24, 0.2)"
const PANEL_RISK_AMBER = "rgba(206, 168, 94, 0.94)"
const PANEL_RISK_AMBER_BORDER = "rgba(206, 168, 94, 0.32)"
const PANEL_RISK_AMBER_BG = "rgba(46, 34, 13, 0.2)"
const PANEL_MUTED_BORDER = "rgba(160, 174, 168, 0.18)"
const PANEL_MUTED_BG = "rgba(14, 20, 18, 0.16)"
const PANEL_MARKET_TITLE = "rgba(171, 220, 190, 0.78)"
const PANEL_MARKET_BORDER = "rgba(118, 229, 158, 0.34)"
const PANEL_MARKET_BG = "rgba(13, 24, 18, 0.42)"
const PANEL_ACTION_TITLE = "rgba(222, 205, 161, 0.8)"
const PANEL_ACTION_BORDER = "rgba(206, 168, 94, 0.34)"
const PANEL_ACTION_BG = "rgba(28, 23, 14, 0.42)"

const THREAT_UPDATE_INTERVAL_MS = 10000
const THREAT_INTEL_POLL_INTERVAL_MS = 20000
const ENTRY_ANIMATION_DURATION_MS = 800
const HIGH_PRIORITY_ENTRY_THRESHOLD = 70
const THREAT_PANEL_REVEAL_DURATION_MS = 100
const THREAT_PANEL_REVEAL_OFFSET_PX = 8
const THREAT_SURFACE_ENTRY_DURATION_MS = 320
const THREAT_SURFACE_ENTRY_OFFSET_PX = 10
const THREAT_PANEL_REVEAL_DELAYS_MS = {
  marketImpact: 300,
  survivalImpact: 600,
  action: 900
}
const THREAT_INTEL_ENDPOINTS = [
  "http://localhost:3000/intel",
  "http://localhost:4000/intel"
]

const THREAT_PULSE_SHADER = `
  uniform vec4 color;
  uniform float time;
  uniform float pulseSpeed;
  uniform float ringBoost;
  uniform float alphaScale;
  uniform float pulseStrength;
  uniform float u_scale;
  uniform float u_alphaMultiplier;
  uniform float u_pulseIntensity;

  czm_material czm_getMaterial(czm_materialInput materialInput)
  {
      czm_material material = czm_getDefaultMaterial(materialInput);

      vec2 st = (materialInput.st - vec2(0.5)) / max(u_scale, 0.0001);
      float dist = length(st) * 2.0;

      float baseGlow = smoothstep(1.0, 0.18, dist);
      float ring = smoothstep(0.46, 0.48, dist) - smoothstep(0.48, 0.50, dist);

      float pulse = sin(time * pulseSpeed) * 0.5 + 0.5;
      float waveRadius = 0.28 + pulse * 0.42;
      float pulseWave =
        (smoothstep(waveRadius - 0.035, waveRadius, dist) -
        smoothstep(waveRadius, waveRadius + 0.035, dist)) *
        pulseStrength *
        u_pulseIntensity;
      float softEdge = 1.0 - smoothstep(0.90, 1.02, dist);

      float alpha =
        (baseGlow * 0.34 + ring * (0.92 * ringBoost) + pulseWave * 0.52) *
        alphaScale *
        u_alphaMultiplier *
        softEdge;

      material.diffuse = color.rgb;
      material.alpha = clamp(alpha, 0.0, 1.0) * color.a;

      return material;
  }
`

function cloneColor(color, alpha = color.alpha) {
  return new Cesium.Color(color.red, color.green, color.blue, alpha)
}

function syncColor(targetColor, sourceColor, alpha = sourceColor.alpha) {
  if (targetColor) {
    targetColor.red = sourceColor.red
    targetColor.green = sourceColor.green
    targetColor.blue = sourceColor.blue
    targetColor.alpha = alpha
    return targetColor
  }

  return cloneColor(sourceColor, alpha)
}

function clampSeverity(severity) {
  return Math.max(0, Math.min(100, Math.round(severity)))
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function lerp(start, end, progress) {
  return start + (end - start) * progress
}

function easeOutCubic(value) {
  const clampedValue = clamp(value, 0, 1)
  return 1 - Math.pow(1 - clampedValue, 3)
}

function easeInOutQuad(value) {
  const clampedValue = clamp(value, 0, 1)
  return clampedValue < 0.5
    ? 2 * clampedValue * clampedValue
    : 1 - Math.pow(-2 * clampedValue + 2, 2) / 2
}

function isHighPriorityThreat(threat) {
  const priorityScore = Number(threat?.priorityScore ?? threat?.severity ?? 0)
  const normalizedRiskLevel = String(threat?.intel?.riskLevel ?? "")
    .trim()
    .toUpperCase()

  return (
    normalizedRiskLevel === "HIGH" ||
    normalizedRiskLevel === "CRITICAL" ||
    priorityScore >= HIGH_PRIORITY_ENTRY_THRESHOLD
  )
}

function getThreatTrend(delta, state) {
  if (delta > 0) {
    return "\u2191"
  }

  if (delta < 0) {
    return "\u2193"
  }

  if (state === THREAT_STATES.ESCALATING) {
    return "\u2191"
  }

  if (state === THREAT_STATES.STABILIZING || state === THREAT_STATES.DORMANT) {
    return "\u2193"
  }

  return "\u2192"
}

function getThreatVisualState(state) {
  switch (state) {
    case THREAT_STATES.ESCALATING:
      return {
        pulseSpeed: 1.45,
        ringBoost: 1.22,
        alphaScale: 1.08,
        pulseStrength: 1.1
      }
    case THREAT_STATES.STABILIZING:
      return {
        pulseSpeed: 0.85,
        ringBoost: 0.92,
        alphaScale: 0.82,
        pulseStrength: 0.78
      }
    case THREAT_STATES.DORMANT:
      return {
        pulseSpeed: 0.3,
        ringBoost: 0.72,
        alphaScale: 0.52,
        pulseStrength: 0.28
      }
    case THREAT_STATES.ACTIVE:
    default:
      return {
        pulseSpeed: 1.0,
        ringBoost: 1.0,
        alphaScale: 1.0,
        pulseStrength: 0.95
      }
  }
}

function createThreatMaterial(threatColor, threatState) {
  const visualState = getThreatVisualState(threatState)

  return new Cesium.Material({
    translucent: true,
    fabric: {
      type: "ThreatPulse",
      uniforms: {
        color: cloneColor(threatColor),
        time: 0.0,
        pulseSpeed: visualState.pulseSpeed,
        ringBoost: visualState.ringBoost,
        alphaScale: visualState.alphaScale,
        pulseStrength: visualState.pulseStrength,
        u_scale: 1.0,
        u_alphaMultiplier: 1.0,
        u_pulseIntensity: 1.0
      },
      source: THREAT_PULSE_SHADER
    }
  })
}

function getStrategicImpact(threatData) {
  if (typeof threatData?.intel?.userImpact === "string" && threatData.intel.userImpact.trim()) {
    return threatData.intel.userImpact.trim()
  }

  if (
    typeof threatData?.survivalImpact?.implication === "string" &&
    threatData.survivalImpact.implication.trim()
  ) {
    return threatData.survivalImpact.implication.trim()
  }

  const severityBand =
    threatData.severity >= 80
      ? "Severe"
      : threatData.severity >= 50
        ? "Elevated"
        : "Managed"

  switch (threatData.type) {
    case "military":
      return `${severityBand} risk of travel disruption and supply strain in the affected area.`
    case "economic":
      return `${severityBand} pressure on prices, liquidity, and access to goods.`
    case "cyber":
      return `${severityBand} risk of digital service disruption and communications issues.`
    case "political":
      return `${severityBand} risk of local protest activity or transport disruption.`
    case "natural":
      return `${severityBand} disruption risk for roads, utilities, and nearby communities.`
    default:
      return "Threat impact assessment pending analyst refinement."
  }
}

function getConfidenceLevel(severity) {
  if (severity >= 80) {
    return "HIGH"
  }

  if (severity >= 50) {
    return "MODERATE"
  }

  return "LOW"
}

function formatThreatType(type) {
  return type.toUpperCase()
}

function formatTimestamp(timestamp) {
  if (!timestamp) {
    return "UNKNOWN"
  }

  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return String(timestamp)
  }

  return date.toISOString().replace("T", " ").replace("Z", " UTC")
}

function formatIntelDisplay(threatData) {
  const headline = String(threatData?.intel?.headline ?? "").trim()
  const details = Array.isArray(threatData?.intel?.details)
    ? threatData.intel.details
        .filter((detail) => typeof detail === "string" && detail.trim())
        .map((detail) => `- ${detail.trim()}`)
    : []

  if (headline && details.length > 0) {
    return [headline, ...details].join("\n")
  }

  if (headline) {
    return headline
  }

  return "Intelligence summary unavailable."
}

function getTradeBias(threatData) {
  const riskSentiment = String(threatData?.marketImpact?.riskSentiment ?? "")
    .trim()
    .toLowerCase()
  const bias = String(threatData?.marketImpact?.bias ?? "")
    .trim()
    .toLowerCase()

  if (riskSentiment === "bearish") {
    return "RISK-OFF"
  }

  if (riskSentiment === "bullish") {
    return "RISK-ON"
  }

  if (bias === "bullish") {
    return "RISK-ON"
  }

  if (bias === "bearish") {
    return "RISK-OFF"
  }

  return "NEUTRAL"
}

function getTimeframeLabel(threatData) {
  const explicitTimeframe = String(threatData?.intel?.timeframe ?? "").trim()

  if (explicitTimeframe) {
    return explicitTimeframe
  }

  switch (String(threatData?.type ?? "").trim().toLowerCase()) {
    case "economic":
      return "Macro"
    case "military":
    case "cyber":
      return "Intraday"
    default:
      return "Short-term"
  }
}

function formatConfidenceDisplay(threatData) {
  const confidenceScore = Number(threatData?.intel?.confidence)

  if (Number.isFinite(confidenceScore)) {
    const percentage = Math.round(confidenceScore * 100)
    const label =
      confidenceScore >= 0.78
        ? "High"
        : confidenceScore >= 0.55
          ? "Moderate"
          : "Low"

    return `${label} confidence (${percentage}%)`
  }

  const fallbackLabel = capitalizeWord(getConfidenceLevel(threatData?.severity ?? 0).toLowerCase())
  return `${fallbackLabel} confidence`
}

function capitalizeWord(value) {
  const text = String(value ?? "").trim()
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : ""
}

function formatAssetLabel(asset) {
  const normalized = String(asset ?? "").trim()

  if (normalized.toUpperCase() === normalized && normalized.length <= 5) {
    return normalized
  }

  return capitalizeWord(normalized)
}

function formatTypeLabel(type) {
  const normalized = String(type ?? "").trim()
  return normalized ? normalized.replace(/-/g, " ") : ""
}

function formatMarketImpactDisplay(threatData) {
  const impact = threatData?.marketImpact ?? null
  const assets = Array.isArray(impact?.assets)
    ? impact.assets
        .filter((asset) => typeof asset === "string" && asset.trim())
        .slice(0, 3)
    : []
  const insights = normalizeStringList(impact?.insights, 3)
  const reasoning = String(impact?.reasoning ?? "").trim()
  const lines = []

  if (insights.length > 0) {
    for (let i = 0; i < insights.length; i += 1) {
      lines.push(`- ${insights[i]}`)
    }

    return lines.join("\n")
  }

  if (assets.length > 0) {
    for (let i = 0; i < assets.length; i += 1) {
      lines.push(`- ${formatAssetLabel(assets[i])}`)
    }
  }

  if (lines.length === 0 && reasoning) {
    lines.push(`- ${reasoning}`)
  }

  return lines.join("\n")
}

function formatSurvivalImpactDisplay(threatData) {
  const impact = threatData?.survivalImpact ?? null
  const level =
    impact?.level === "LOW" || impact?.level === "MEDIUM" || impact?.level === "HIGH"
      ? impact.level
      : "LOW"
  const implication = String(impact?.implication ?? "").trim()
  const advice = String(impact?.advice ?? "").trim()
  const lines = [`- ${capitalizeWord(level.toLowerCase())} risk`]

  if (implication) {
    lines.push(`- ${implication}`)
  }

  if (advice && advice !== implication) {
    lines.push(`- ${advice}`)
  }

  return lines.slice(0, 3).join("\n")
}

function formatActionDisplay(threatData) {
  const actionLines = normalizeStringList(threatData?.intel?.action, 3)

  if (actionLines.length === 0) {
    return "No immediate action."
  }

  return actionLines.map((entry) => `- ${entry}`).join("\n")
}

function formatOutlookDisplay(threatData) {
  const outlookLines = normalizeStringList(threatData?.intel?.outlook, 3)

  if (outlookLines.length === 0) {
    return "No outlook available."
  }

  return outlookLines.map((entry) => `- ${entry}`).join("\n")
}

function formatThreatMetaDisplay(threatData) {
  const marketRelevance = Number(threatData?.meta?.marketRelevance ?? 0)
  const relevanceLabel =
    marketRelevance >= 8
      ? "High"
      : marketRelevance >= 5
        ? "Moderate"
        : "Limited"
  const lines = [`- Market relevance ${relevanceLabel}`]

  if (threatData?.intel?.suggestedFocus) {
    lines.push("- Watchlist focus")
  }

  return lines.join("\n")
}

function setPanelFieldTone(field, options = {}) {
  if (!field) {
    return
  }

  const wrapper = field._fieldWrapper
  const title = field._fieldTitle

  if (wrapper) {
    wrapper.style.padding = options.padding ?? "0"
    wrapper.style.paddingLeft = options.paddingLeft ?? "0"
    wrapper.style.borderLeft = `2px solid ${options.borderColor ?? "transparent"}`
    wrapper.style.borderRadius = options.borderRadius ?? "3px"
    wrapper.style.background = options.background ?? "transparent"
    wrapper.style.boxShadow = options.boxShadow ?? "none"
  }

  if (title) {
    title.style.color = options.titleColor ?? PANEL_SUBDUED_TITLE_COLOR
    title.style.opacity = options.titleOpacity ?? "1"
  }

  field.style.color = options.valueColor ?? PANEL_SUBDUED_VALUE_COLOR
  field.style.fontWeight = options.valueWeight ?? "500"
  field.style.fontSize = options.valueSize ?? "12px"
  field.style.letterSpacing = options.letterSpacing ?? "0.04em"
  field.style.textShadow = options.textShadow ?? "none"
}

function applySubduedPanelFieldTone(field) {
  setPanelFieldTone(field, {
    titleColor: PANEL_SUBDUED_TITLE_COLOR,
    valueColor: PANEL_SUBDUED_VALUE_COLOR,
    valueWeight: "500"
  })
}

function getTradeBiasTone(tradeBias) {
  switch (String(tradeBias ?? "").trim().toUpperCase()) {
    case "RISK-OFF":
      return {
        titleColor: PANEL_RISK_RED,
        valueColor: PANEL_RISK_RED,
        borderColor: PANEL_RISK_RED_BORDER,
        background: PANEL_RISK_RED_BG,
        padding: "8px 10px",
        valueWeight: "700",
        valueSize: "13px"
      }
    case "RISK-ON":
      return {
        titleColor: PANEL_RISK_GREEN,
        valueColor: PANEL_RISK_GREEN,
        borderColor: PANEL_RISK_GREEN_BORDER,
        background: PANEL_RISK_GREEN_BG,
        padding: "8px 10px",
        valueWeight: "700",
        valueSize: "13px"
      }
    default:
      return {
        titleColor: PANEL_SUBDUED_TITLE_COLOR,
        valueColor: PANEL_SUBDUED_VALUE_COLOR,
        borderColor: PANEL_MUTED_BORDER,
        background: PANEL_MUTED_BG,
        padding: "8px 10px",
        valueWeight: "700",
        valueSize: "13px"
      }
  }
}

function getRiskLevelTone(riskLevel) {
  const normalizedRiskLevel = String(riskLevel ?? "").trim().toUpperCase()

  if (normalizedRiskLevel === "CRITICAL" || normalizedRiskLevel === "HIGH") {
    return {
      titleColor: PANEL_RISK_RED,
      valueColor: PANEL_RISK_RED,
      borderColor: PANEL_RISK_RED_BORDER,
      background: PANEL_RISK_RED_BG,
      padding: "8px 10px",
      valueWeight: "700",
      valueSize: "13px"
    }
  }

  if (normalizedRiskLevel === "MEDIUM") {
    return {
      titleColor: PANEL_RISK_AMBER,
      valueColor: PANEL_RISK_AMBER,
      borderColor: PANEL_RISK_AMBER_BORDER,
      background: PANEL_RISK_AMBER_BG,
      padding: "8px 10px",
      valueWeight: "700",
      valueSize: "13px"
    }
  }

  return {
    titleColor: PANEL_SUBDUED_TITLE_COLOR,
    valueColor: PANEL_SUBDUED_VALUE_COLOR,
    borderColor: PANEL_MUTED_BORDER,
    background: PANEL_MUTED_BG,
    padding: "8px 10px",
    valueWeight: "700",
    valueSize: "13px"
  }
}

function emphasizeMarketField(field) {
  setPanelFieldTone(field, {
    titleColor: PANEL_MARKET_TITLE,
    valueColor: PANEL_STRONG_VALUE_COLOR,
    borderColor: PANEL_MARKET_BORDER,
    background: PANEL_MARKET_BG,
    padding: "10px 12px",
    valueWeight: "600",
    boxShadow: "inset 0 0 0 1px rgba(118, 229, 158, 0.06)"
  })
}

function emphasizeActionField(field) {
  setPanelFieldTone(field, {
    titleColor: PANEL_ACTION_TITLE,
    valueColor: PANEL_STRONG_VALUE_COLOR,
    borderColor: PANEL_ACTION_BORDER,
    background: PANEL_ACTION_BG,
    padding: "10px 12px",
    valueWeight: "600",
    boxShadow: "inset 0 0 0 1px rgba(206, 168, 94, 0.06)"
  })
}

function applyThreatPanelHierarchy(fields, threatData) {
  const panelFields = [
    fields?.type,
    fields?.state,
    fields?.severity,
    fields?.riskLevel,
    fields?.tradeBias,
    fields?.timeframe,
    fields?.region,
    fields?.timestamp,
    fields?.lastUpdated,
    fields?.trend,
    fields?.summary,
    fields?.meta,
    fields?.marketImpact,
    fields?.survivalImpact,
    fields?.outlook,
    fields?.action,
    fields?.impact,
    fields?.confidence
  ].filter(Boolean)

  for (let i = 0; i < panelFields.length; i += 1) {
    applySubduedPanelFieldTone(panelFields[i])
  }

  setPanelFieldTone(fields?.meta, {
    titleColor: PANEL_SUBDUED_TITLE_COLOR,
    valueColor: PANEL_SUBDUED_META_COLOR,
    valueWeight: "400"
  })

  setPanelFieldTone(fields?.tradeBias, getTradeBiasTone(getTradeBias(threatData)))
  setPanelFieldTone(
    fields?.riskLevel,
    getRiskLevelTone(threatData?.intel?.riskLevel ?? "LOW")
  )
  emphasizeMarketField(fields?.marketImpact)
  emphasizeActionField(fields?.action)
}

function normalizeMediaUrl(mediaUrl) {
  const normalizedMediaUrl = String(mediaUrl ?? "").trim()
  return /^https?:\/\//i.test(normalizedMediaUrl) ? normalizedMediaUrl : ""
}

function getMediaKind(mediaUrl) {
  const normalizedMediaUrl = normalizeMediaUrl(mediaUrl).split("?")[0].toLowerCase()

  if (
    normalizedMediaUrl.endsWith(".mp4") ||
    normalizedMediaUrl.endsWith(".webm") ||
    normalizedMediaUrl.endsWith(".ogg") ||
    normalizedMediaUrl.endsWith(".mov") ||
    normalizedMediaUrl.endsWith(".m4v") ||
    normalizedMediaUrl.endsWith(".m3u8")
  ) {
    return "video"
  }

  return "image"
}

function toCssColor(color, alpha = color.alpha) {
  const r = Math.round(color.red * 255)
  const g = Math.round(color.green * 255)
  const b = Math.round(color.blue * 255)

  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const MIN_PRIORITY_SCORE = 28
const MIN_SEVERITY_SCORE = 22
const MIN_MARKET_RELEVANCE = 4
const MIN_VELOCITY_WINDOW_HOURS = 0.5

const CONFIDENCE_BANDS = {
  LOW: 0.38,
  MODERATE: 0.58,
  HIGH: 0.82
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function toFiniteNumber(value, fallback = 0) {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : fallback
}

function normalizeStringList(value, limit = 4) {
  return Array.isArray(value)
    ? value
        .filter((entry) => typeof entry === "string" && entry.trim())
        .map((entry) => entry.trim())
        .slice(0, limit)
    : []
}

function normalizeTimestampValue(value, fallback = new Date().toISOString()) {
  const candidate = new Date(value ?? fallback)
  return Number.isNaN(candidate.getTime())
    ? new Date(fallback).toISOString()
    : candidate.toISOString()
}

function getTimestampMs(value, fallback = Date.now()) {
  const timestampMs = new Date(value ?? fallback).getTime()
  return Number.isFinite(timestampMs) ? timestampMs : fallback
}

function normalizeBias(value) {
  const normalized = String(value ?? "").trim().toLowerCase()

  if (normalized === "bullish" || normalized === "bearish" || normalized === "neutral") {
    return normalized
  }

  return "neutral"
}

function toLabelCase(value) {
  const normalized = String(value ?? "").trim()

  if (!normalized) {
    return ""
  }

  return normalized
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ")
}

function getConfidenceScore(source, fallbackSeverity = 0) {
  const numericConfidence = Number(source?.confidence)

  if (Number.isFinite(numericConfidence)) {
    return clampNumber(numericConfidence, 0, 1)
  }

  const confidenceLabel = String(source?.confidence ?? "").trim().toUpperCase()
  if (confidenceLabel === "HIGH") {
    return CONFIDENCE_BANDS.HIGH
  }

  if (confidenceLabel === "MODERATE") {
    return CONFIDENCE_BANDS.MODERATE
  }

  if (confidenceLabel === "LOW") {
    return CONFIDENCE_BANDS.LOW
  }

  if (fallbackSeverity >= 80) {
    return CONFIDENCE_BANDS.HIGH
  }

  if (fallbackSeverity >= 50) {
    return CONFIDENCE_BANDS.MODERATE
  }

  return CONFIDENCE_BANDS.LOW
}

function buildMarketInsight(asset, bias, type) {
  const normalizedAsset = String(asset ?? "").trim().toLowerCase()

  switch (normalizedAsset) {
    case "gold":
      return bias === "bullish" ? "Gold up (safe-haven demand)" : "Gold down (safe-haven demand fades)"
    case "oil":
      return bias === "bullish" ? "Oil up (supply risk)" : "Oil down (risk premium fades)"
    case "indices":
      return bias === "bearish" ? "Indices down (risk repricing)" : "Indices up (risk easing)"
    case "usd":
      return bias === "bearish" ? "USD down (policy stress)" : "USD up (risk hedge)"
    default:
      return normalizedAsset
        ? `${toLabelCase(normalizedAsset)} ${bias === "bullish" ? "up" : bias === "bearish" ? "down" : "flat"} (${toLabelCase(type)} signal)`
        : `Broad market ${bias === "bullish" ? "up" : bias === "bearish" ? "down" : "flat"} (${toLabelCase(type)} signal)`
  }
}

function computeMarketRelevance(marketImpact, type) {
  let relevanceScore = 0

  if (Array.isArray(marketImpact?.assets) && marketImpact.assets.length > 0) {
    relevanceScore += Math.min(4, marketImpact.assets.length * 2)
  }

  if (marketImpact?.bias && marketImpact.bias !== "neutral") {
    relevanceScore += 2
  }

  if (type === "military" || type === "economic") {
    relevanceScore += 2
  }

  if (typeof marketImpact?.reasoning === "string" && marketImpact.reasoning.trim()) {
    relevanceScore += 1
  }

  if (Array.isArray(marketImpact?.insights) && marketImpact.insights.length > 0) {
    relevanceScore += 1
  }

  return clampNumber(relevanceScore, 0, 10)
}

function normalizeMarketImpact(rawImpact, type) {
  const assets = normalizeStringList(rawImpact?.assets)
  const bias = normalizeBias(rawImpact?.bias)
  const riskSentiment = normalizeBias(rawImpact?.riskSentiment)
  const reasoning = String(rawImpact?.reasoning ?? "").trim()
  const insights = normalizeStringList(rawImpact?.insights, 3)

  if (insights.length === 0) {
    for (let i = 0; i < assets.length && i < 3; i += 1) {
      insights.push(buildMarketInsight(assets[i], bias, type))
    }

    if (insights.length < 3 && reasoning) {
      insights.push(reasoning)
    }
  }

  return {
    assets,
    bias,
    riskSentiment,
    reasoning,
    insights: Array.from(new Set(insights)).slice(0, 3)
  }
}

function buildSurvivalImplication(level, impactTypes, advice, type) {
  if (typeof advice === "string" && advice.trim()) {
    return advice.trim()
  }

  if (impactTypes.includes("supply chain")) {
    return "Fuel or delivery delays likely."
  }

  if (impactTypes.includes("financial")) {
    return "Price swings and cash stress likely."
  }

  if (impactTypes.includes("infrastructure")) {
    return "Outages and road closures likely."
  }

  if (impactTypes.includes("digital")) {
    return "Payment or telecom outages likely."
  }

  if (level === "HIGH") {
    return `${toLabelCase(type)} disruption likely.`
  }

  if (level === "MEDIUM") {
    return `${toLabelCase(type)} disruption possible.`
  }

  return "Localized disruption only."
}

function normalizeSurvivalImpact(rawImpact, type, severity) {
  const impactTypes = normalizeStringList(rawImpact?.type)
  const normalizedLevel = String(rawImpact?.level ?? "").trim().toUpperCase()
  const level =
    normalizedLevel === "LOW" ||
    normalizedLevel === "MEDIUM" ||
    normalizedLevel === "HIGH"
      ? normalizedLevel
      : severity >= 80
        ? "HIGH"
        : severity >= 45
          ? "MEDIUM"
          : "LOW"
  const advice = String(rawImpact?.advice ?? "").trim()
  const implication = String(rawImpact?.implication ?? "").trim()

  return {
    level,
    type: impactTypes,
    advice,
    implication: implication || buildSurvivalImplication(level, impactTypes, advice, type)
  }
}

function buildThreatSignature(threatLike) {
  const region = String(threatLike?.region ?? "UNSPECIFIED REGION")
    .trim()
    .toLowerCase()
  const type = String(threatLike?.type ?? threatLike?.category ?? "unknown")
    .trim()
    .toLowerCase()
  const headline = String(
    threatLike?.intel?.headline ??
      threatLike?.title ??
      ""
  )
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)

  return `${type}|${region}|${headline || "untitled"}`
}

function buildThreatMenuRenderSignature(threats, selectedThreatId) {
  const parts = [`selected:${selectedThreatId ?? ""}`]

  if (!Array.isArray(threats) || threats.length === 0) {
    parts.push("count:0")
    return parts.join("|")
  }

  for (let i = 0; i < threats.length; i += 1) {
    const threat = threats[i]
    parts.push(
      [
        threat?.id ?? `threat-${i}`,
        threat?.type ?? "",
        threat?.region ?? "",
        Number(threat?.priorityScore ?? threat?.severity ?? 0),
        threat?.state ?? ""
      ].join(":")
    )
  }

  return parts.join("|")
}

function resolveFirstSeenAt(existingFirstSeenAt, eventTimestamp, observedAt) {
  const fallback = normalizeTimestampValue(observedAt)
  const candidates = [existingFirstSeenAt, eventTimestamp, observedAt]
    .map((value) => normalizeTimestampValue(value, fallback))
    .sort((left, right) => getTimestampMs(left) - getTimestampMs(right))

  return candidates[0] ?? fallback
}

function getHoursSinceTimestamp(timestamp, observedAt) {
  const deltaHours =
    (getTimestampMs(observedAt) - getTimestampMs(timestamp, getTimestampMs(observedAt))) /
    3600000

  return Math.max(deltaHours, MIN_VELOCITY_WINDOW_HOURS)
}

function computeVelocity(reinforcementCount, firstSeenAt, observedAt) {
  return Number(
    (
      Math.max(1, Math.round(toFiniteNumber(reinforcementCount, 1))) /
      getHoursSinceTimestamp(firstSeenAt, observedAt)
    ).toFixed(2)
  )
}

function computePriorityScore(severity, confidenceScore, velocity, marketRelevance) {
  return clampSeverity(
    Math.round(
      severity * 0.5 +
        confidenceScore * 20 +
        Math.min(15, velocity * 5) +
        marketRelevance * 1.5
    )
  )
}

function deriveThreatState(severity, priorityScore, velocity) {
  if (priorityScore >= 78 || velocity >= 3) {
    return THREAT_STATES.ESCALATING
  }

  if (priorityScore <= 22 && severity < 30) {
    return THREAT_STATES.DORMANT
  }

  if (velocity < 1 && priorityScore < 55) {
    return THREAT_STATES.STABILIZING
  }

  return THREAT_STATES.ACTIVE
}

function normalizeIntelPayload(rawIntel, marketImpact, survivalImpact, confidenceScore) {
  return {
    headline: String(rawIntel?.headline ?? "").trim(),
    details: normalizeStringList(rawIntel?.details, 3),
    riskLevel: String(rawIntel?.riskLevel ?? "").trim().toUpperCase(),
    confidence: confidenceScore,
    suggestedFocus: Boolean(rawIntel?.suggestedFocus),
    action: normalizeStringList(rawIntel?.action, 3),
    outlook: normalizeStringList(rawIntel?.outlook, 3),
    timeframe: String(rawIntel?.timeframe ?? "").trim(),
    userImpact: String(rawIntel?.userImpact ?? "").trim(),
    shouldDisplay: rawIntel?.shouldDisplay !== false,
    marketImpact,
    survivalImpact
  }
}

function compareStructuredThreatPriority(left, right) {
  if (right.priorityScore !== left.priorityScore) {
    return right.priorityScore - left.priorityScore
  }

  const rightMarketRelevance = Number(right?.meta?.marketRelevance ?? 0)
  const leftMarketRelevance = Number(left?.meta?.marketRelevance ?? 0)
  if (rightMarketRelevance !== leftMarketRelevance) {
    return rightMarketRelevance - leftMarketRelevance
  }

  if (right.severity !== left.severity) {
    return right.severity - left.severity
  }

  const rightVelocity = Number(right?.meta?.velocity ?? 0)
  const leftVelocity = Number(left?.meta?.velocity ?? 0)
  if (rightVelocity !== leftVelocity) {
    return rightVelocity - leftVelocity
  }

  return String(left?.id ?? "").localeCompare(String(right?.id ?? ""))
}

function shouldFilterThreat(threat) {
  const survivalLevel = String(threat?.survivalImpact?.level ?? "LOW").toUpperCase()
  const marketRelevance = Number(threat?.meta?.marketRelevance ?? 0)

  if (threat?.intel?.shouldDisplay === false) {
    return true
  }

  if (
    threat?.severity < MIN_SEVERITY_SCORE &&
    threat?.priorityScore < MIN_PRIORITY_SCORE &&
    marketRelevance < MIN_MARKET_RELEVANCE &&
    survivalLevel === "LOW"
  ) {
    return true
  }

  return threat?.priorityScore < MIN_PRIORITY_SCORE && survivalLevel === "LOW"
}

export class ThreatLayerSystem {
  constructor(viewer) {
    this.viewer = viewer
    this.destroyed = false
    this.enabled = false
    this.activeCategories = {
      military: true,
      economic: true,
      cyber: true,
      political: true,
      natural: true
    }
    this.threats = []
    this.threatById = new Map()
    this.primitives = []
    this.threatMeta = new Map()
    this.primitiveState = new Map()
    this.threatPrimitiveById = new Map()
    this.selectedPrimitive = null
    this.selectedThreat = null
    this.selectedThreatId = null
    this.overviewMode = false
    this.defaultCameraView = {
      destination: this.viewer.camera.position.clone(),
      orientation: {
        heading: this.viewer.camera.heading,
        pitch: this.viewer.camera.pitch,
        roll: this.viewer.camera.roll
      }
    }
    this.cameraDirector = createCameraDirector(this.viewer)
    this.cameraDirector.showThreatPanel = (threat) => {
      this.presentThreatIntel(threat)
    }
    this.collapsedCategories = new Map()
    this.menuSections = new Map()
    this.menuItems = new Map()
    this.alertOverlay = this.createAlertOverlay()
    this.panel = this.createThreatPanel()
    this.menu = this.createThreatMenu()
    this.handleCinematicFocus = null
    this.handleAlertOverlay = null
    this.intelEndpoints = THREAT_INTEL_ENDPOINTS
    this.lastIntelFetchAt = 0
    this.intelFetchPromise = null
    this.lastThreatMenuSignature = ""
    this.lastThreatPanelSignature = ""

    if (typeof window !== "undefined") {
      this.handleCinematicFocus = (event) => {
        const threatId =
          event?.detail?.threatId ??
          event?.detail?.threat?.id ??
          null

        if (!threatId) {
          return
        }

        this.presentThreatIntel(threatId)
      }

      window.addEventListener(
        "meridian:cinematic-focus",
        this.handleCinematicFocus
      )

      this.handleAlertOverlay = (event) => {
        const action = event?.detail?.action ?? "show"

        if (action === "hide") {
          this.hideAlertOverlay()
          return
        }

        this.showAlertOverlay(event?.detail ?? {})
      }

      window.addEventListener(
        "meridian:alert-overlay",
        this.handleAlertOverlay
      )
    }

    this.handleTick = (clock) => {
      if (this.cameraDirector.needsTick?.() === true) {
        this.cameraDirector.update(clock.currentTime.secondsOfDay)
      }

      if (!this.enabled || this.primitives.length === 0) {
        return
      }

      const time = clock.currentTime.secondsOfDay
      const nowMs = Date.now()

      for (let i = 0; i < this.primitives.length; i += 1) {
        const entry = this.primitives[i]
        entry.material.uniforms.time = time
        this.updateThreatEntryAnimation(entry.primitive, nowMs)
      }

      this.viewer.scene.requestRender?.()
    }

    this.viewer.clock.onTick.addEventListener(this.handleTick)

    this.clickHandler = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas)
    this.clickHandler.setInputAction((click) => {
      if (!this.enabled) {
        return
      }

      const picked = this.viewer.scene.pick(click.position)

      if (picked && picked.primitive) {
        const threatData = this.threatMeta.get(picked.primitive)

        if (threatData) {
          this.selectThreat(picked.primitive, threatData)
          return
        }
      }

      this.clearSelection()
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK)

    this.stateInterval = setInterval(() => {
      this.updateThreatStates()
      this.maybeRefreshIntel()
    }, THREAT_UPDATE_INTERVAL_MS)

    this.updateThreatMenu()
  }

  enable() {
    if (this.enabled) {
      return
    }

    this.enabled = true
    this.showThreatMenu()
    this.renderActiveThreats()
    this.maybeRefreshIntel(true)
  }

  disable() {
    if (!this.enabled && this.primitives.length === 0) {
      return
    }

    this.enabled = false
    this.clearSelection()
    this.removePrimitives()
    this.hideThreatMenu()
  }

  toggleCategory(type) {
    if (!(type in this.activeCategories)) {
      return
    }

    this.activeCategories[type] = !this.activeCategories[type]

    if (this.enabled) {
      this.renderActiveThreats()
    }
  }

  async fetchIntel() {
    for (let i = 0; i < this.intelEndpoints.length; i += 1) {
      const endpoint = this.intelEndpoints[i]

      try {
        const response = await fetch(endpoint, {
          headers: {
            Accept: "application/json"
          }
        })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const payload = await response.json()
        return Array.isArray(payload) ? payload : []
      } catch (error) {
        const isLastEndpoint = i === this.intelEndpoints.length - 1
        if (!isLastEndpoint) {
          continue
        }

        const message = error instanceof Error ? error.message : String(error)
        console.warn(`[ThreatLayerSystem] intel fetch failed: ${message}`)
        return []
      }
    }

    return []
  }

  maybeRefreshIntel(force = false) {
    if (this.destroyed || !this.enabled) {
      return this.intelFetchPromise
    }

    const now = Date.now()
    if (
      !force &&
      now - this.lastIntelFetchAt < THREAT_INTEL_POLL_INTERVAL_MS
    ) {
      return this.intelFetchPromise
    }

    if (this.intelFetchPromise) {
      return this.intelFetchPromise
    }

    this.lastIntelFetchAt = now
    this.intelFetchPromise = (async () => {
      const intelItems = await this.fetchIntel()

      if (this.destroyed || intelItems.length === 0) {
        return 0
      }

      return this.updateThreatsFromIntel(intelItems)
    })().finally(() => {
      this.intelFetchPromise = null
    })

    return this.intelFetchPromise
  }

  buildThreatRecord(sourceThreat, existingThreat = null, observedAt, options = {}) {
    const observedAtIso = normalizeTimestampValue(observedAt)
    const type = String(
      sourceThreat?.type ??
        sourceThreat?.category ??
        existingThreat?.type ??
        existingThreat?.category ??
        ""
    )
      .trim()
      .toLowerCase()

    if (!(type in this.activeCategories)) {
      return null
    }

    const lat = toFiniteNumber(sourceThreat?.lat ?? existingThreat?.lat, Number.NaN)
    const lon = toFiniteNumber(sourceThreat?.lon ?? existingThreat?.lon, Number.NaN)

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null
    }

    const id = String(
      sourceThreat?.id ??
        existingThreat?.id ??
        `${type}-${sourceThreat?.region ?? "region"}-${lat}-${lon}`
    )
    const severity = clampSeverity(
      toFiniteNumber(
        sourceThreat?.severity ??
          existingThreat?.severity ??
          sourceThreat?.priorityScore,
        0
      )
    )
    const timestamp = normalizeTimestampValue(
      sourceThreat?.timestamp ?? existingThreat?.timestamp ?? observedAtIso,
      observedAtIso
    )
    const title = String(
      sourceThreat?.title ??
        existingThreat?.title ??
        sourceThreat?.region ??
        existingThreat?.region ??
        "UNSPECIFIED EVENT"
    ).trim()
    const region = String(
      sourceThreat?.region ?? existingThreat?.region ?? "UNSPECIFIED REGION"
    ).trim()
    const rawIntel =
      sourceThreat?.intel && typeof sourceThreat.intel === "object"
        ? sourceThreat.intel
        : existingThreat?.intel ?? {}
    const confidenceScore = getConfidenceScore(rawIntel, severity)
    const marketImpact = normalizeMarketImpact(
      sourceThreat?.marketImpact ??
        existingThreat?.marketImpact,
      type
    )
    const survivalImpact = normalizeSurvivalImpact(
      sourceThreat?.survivalImpact ??
        existingThreat?.survivalImpact,
      type,
      severity
    )
    const reinforcementCount = Math.max(
      1,
      Math.round(
        toFiniteNumber(
          sourceThreat?.meta?.reinforcementCount ??
            sourceThreat?.reinforcementCount ??
            existingThreat?.meta?.reinforcementCount ??
            existingThreat?.reinforcementCount,
          1
        )
      )
    )
    const firstSeenAt = resolveFirstSeenAt(
      existingThreat?.meta?.firstSeenAt,
      timestamp,
      observedAtIso
    )
    const timeSinceFirstSeenHours = Number(
      getHoursSinceTimestamp(firstSeenAt, observedAtIso).toFixed(2)
    )
    const velocity = computeVelocity(reinforcementCount, firstSeenAt, observedAtIso)
    const marketRelevance = computeMarketRelevance(marketImpact, type)
    const priorityScore = computePriorityScore(
      severity,
      confidenceScore,
      velocity,
      marketRelevance
    )
    const state = deriveThreatState(severity, priorityScore, velocity)
    const intel = normalizeIntelPayload(
      rawIntel,
      marketImpact,
      survivalImpact,
      confidenceScore
    )
    const fallbackRiskLevel =
      priorityScore >= 80
        ? "CRITICAL"
        : priorityScore >= 60
          ? "HIGH"
          : priorityScore >= 35
            ? "MEDIUM"
            : "LOW"
    const previousPriority = toFiniteNumber(existingThreat?.priorityScore, severity)
    const lastUpdated = options.preserveLastUpdated
      ? normalizeTimestampValue(existingThreat?.lastUpdated ?? observedAtIso, observedAtIso)
      : observedAtIso
    const lastSeenAt = options.preserveLastUpdated
      ? normalizeTimestampValue(
          existingThreat?.meta?.lastSeenAt ?? existingThreat?.lastUpdated ?? timestamp,
          observedAtIso
        )
      : observedAtIso

    if (!intel.headline) {
      intel.headline = title
    }

    if (!intel.riskLevel) {
      intel.riskLevel = fallbackRiskLevel
    }

    return {
      id,
      lat,
      lon,
      type,
      category: String(sourceThreat?.category ?? existingThreat?.category ?? type)
        .trim()
        .toLowerCase(),
      severity,
      region,
      timestamp,
      confidenceScore,
      state,
      lastUpdated,
      trend: getThreatTrend(priorityScore - previousPriority, state),
      title,
      source: String(sourceThreat?.source ?? existingThreat?.source ?? "intel-feed").trim(),
      mediaUrl: normalizeMediaUrl(sourceThreat?.mediaUrl ?? existingThreat?.mediaUrl),
      intel,
      marketImpact,
      survivalImpact,
      reinforcementCount,
      meta: {
        firstSeenAt,
        lastSeenAt,
        reinforcementCount,
        velocity,
        timeSinceFirstSeenHours,
        marketRelevance,
        signature: buildThreatSignature({
          type,
          region,
          title,
          intel
        })
      },
      priorityScore
    }
  }

  refreshThreatRecord(threat, observedAt) {
    const refreshedThreat = this.buildThreatRecord(
      {
        ...threat,
        marketImpact: threat?.marketImpact,
        survivalImpact: threat?.survivalImpact,
        reinforcementCount: threat?.meta?.reinforcementCount ?? threat?.reinforcementCount,
        intel: threat?.intel
      },
      threat,
      observedAt,
      {
        preserveLastUpdated: true
      }
    )

    if (!refreshedThreat) {
      return null
    }

    Object.assign(threat, refreshedThreat)
    return threat
  }

  removeThreatById(threatId, shouldUpdateMenu = true) {
    const normalizedThreatId = String(threatId ?? "").trim()
    if (!normalizedThreatId || !this.threatById.has(normalizedThreatId)) {
      return false
    }

    const primitive = this.threatPrimitiveById.get(normalizedThreatId)
    const isSelected = this.selectedThreatId === normalizedThreatId

    if (primitive) {
      const primitiveIndex = this.primitives.findIndex(
        (entry) => entry?.primitive === primitive
      )

      if (primitiveIndex >= 0) {
        this.primitives.splice(primitiveIndex, 1)
      }

      this.threatMeta.delete(primitive)
      this.primitiveState.delete(primitive)
      this.threatPrimitiveById.delete(normalizedThreatId)
      this.viewer.scene.primitives.remove(primitive)

      if (this.selectedPrimitive === primitive) {
        this.selectedPrimitive = null
      }
    }

    this.threatById.delete(normalizedThreatId)
    this.threats = this.threats.filter((threat) => threat.id !== normalizedThreatId)

    if (isSelected) {
      this.cameraDirector.clearFocus()
      this.selectedThreat = null
      this.selectedThreatId = null
      this.hideThreatPanel()
      this.highlightThreatMenuItem(null)
    }

    if (shouldUpdateMenu) {
      this.updateThreatMenu()
    }

    return true
  }

  pruneThreatCollection(refreshThreats = true) {
    const observedAt = new Date().toISOString()
    const bestThreatBySignature = new Map()

    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]

      if (refreshThreats) {
        this.refreshThreatRecord(threat, observedAt)
      }

      if (shouldFilterThreat(threat)) {
        continue
      }

      const signature = threat?.meta?.signature ?? buildThreatSignature(threat)
      const currentBest = bestThreatBySignature.get(signature)

      if (
        !currentBest ||
        compareStructuredThreatPriority(threat, currentBest) < 0
      ) {
        bestThreatBySignature.set(signature, threat)
      }
    }

    const keepIds = new Set(
      Array.from(bestThreatBySignature.values()).map((threat) => threat.id)
    )
    const removedThreatIds = this.threats
      .filter((threat) => !keepIds.has(threat.id))
      .map((threat) => threat.id)

    for (let i = 0; i < removedThreatIds.length; i += 1) {
      this.removeThreatById(removedThreatIds[i], false)
    }

    this.threats = Array.from(this.threatById.values()).sort(compareStructuredThreatPriority)

    if (removedThreatIds.length > 0) {
      this.updateThreatMenu()
    }

    return removedThreatIds.length
  }

  updateThreatsFromIntel(intelItems) {
    if (!Array.isArray(intelItems) || intelItems.length === 0) {
      return 0
    }

    const observedAt = new Date().toISOString()
    let changes = 0
    let selectedThreatChanged = false
    let alertSoundThreat = null
    let shouldUseCriticalAlert = false

    const queueAlertSound = (threat, forceCritical = false) => {
      if (!threat) {
        return
      }

      const nextPriority = Number(threat.priorityScore ?? threat.severity ?? 0)
      const currentPriority = Number(
        alertSoundThreat?.priorityScore ?? alertSoundThreat?.severity ?? 0
      )

      if (
        forceCritical &&
        shouldUseCriticalAlert !== true
      ) {
        shouldUseCriticalAlert = true
        alertSoundThreat = threat
        return
      }

      if (forceCritical && shouldUseCriticalAlert === true && nextPriority > currentPriority) {
        alertSoundThreat = threat
        return
      }

      if (shouldUseCriticalAlert) {
        return
      }

      if (!alertSoundThreat || nextPriority > currentPriority) {
        alertSoundThreat = threat
      }
    }

    for (let i = 0; i < intelItems.length; i += 1) {
      const intelItem = intelItems[i]
      const id = String(
        intelItem?.id ??
          `${intelItem?.type ?? intelItem?.category ?? "threat"}-${intelItem?.region ?? "region"}-${intelItem?.lat}-${intelItem?.lon}`
      )
      const existingThreat = this.threatById.get(id)
      const nextThreat = this.buildThreatRecord(
        {
          ...intelItem,
          id
        },
        existingThreat,
        observedAt
      )

      if (!nextThreat || !this.isValidThreat(nextThreat) || shouldFilterThreat(nextThreat)) {
        if (existingThreat && this.removeThreatById(id, false)) {
          changes += 1
        }

        continue
      }

      if (!existingThreat) {
        if (this.addThreat(nextThreat)) {
          changes += 1
          const isHighPriorityEntry = isHighPriorityThreat(nextThreat)
          const riskLevel = String(nextThreat.intel?.riskLevel ?? "")
            .trim()
            .toUpperCase()

          if (isHighPriorityEntry) {
            soundManager.playThreatEntry(nextThreat)
            this.triggerThreatEntry(nextThreat.id)
          } else if (riskLevel === "CRITICAL") {
            queueAlertSound(nextThreat, true)
          } else {
            queueAlertSound(nextThreat)
          }
        }

        continue
      }

      const previousSeverity = existingThreat.severity
      const previousPriorityScore = existingThreat.priorityScore
      const previousState = existingThreat.state
      const previousRiskLevel = String(existingThreat.intel?.riskLevel ?? "")
        .trim()
        .toUpperCase()

      Object.assign(existingThreat, nextThreat)

      const nextRiskLevel = String(existingThreat.intel?.riskLevel ?? "")
        .trim()
        .toUpperCase()

      if (
        existingThreat.severity !== previousSeverity ||
        existingThreat.priorityScore !== previousPriorityScore ||
        existingThreat.state !== previousState
      ) {
        changes += 1
      }

      const primitive = this.threatPrimitiveById.get(existingThreat.id)
      if (primitive) {
        const primitiveState = this.primitiveState.get(primitive)
        if (primitiveState && THREAT_COLORS[existingThreat.type]) {
          primitiveState.baseColor = THREAT_COLORS[existingThreat.type]
        }

        this.applyThreatVisualState(
          primitive,
          existingThreat,
          primitive === this.selectedPrimitive
        )
      }

      if (this.selectedThreatId === existingThreat.id) {
        selectedThreatChanged = true
      }

      if (previousRiskLevel !== "CRITICAL" && nextRiskLevel === "CRITICAL") {
        queueAlertSound(existingThreat, true)
      }
    }

    const removedThreatCount = this.pruneThreatCollection(false)

    if (changes > 0 || removedThreatCount > 0) {
      this.updateThreatMenu()
    }

    if (selectedThreatChanged && this.selectedThreatId) {
      const selectedThreat = this.threatById.get(this.selectedThreatId)
      if (selectedThreat) {
        this.selectedThreat = selectedThreat
        this.showThreatPanel(selectedThreat)
      }
    }

    if (alertSoundThreat) {
      if (shouldUseCriticalAlert) {
        soundManager.playCriticalAlert(alertSoundThreat)
      } else {
        soundManager.playThreatAlert(alertSoundThreat)
      }
    }

    return changes + removedThreatCount
  }

  addThreat(threat) {
    const normalizedThreat =
      threat?.meta && threat?.marketImpact && threat?.survivalImpact
        ? threat
        : this.buildThreatRecord(
            threat,
            null,
            threat?.lastUpdated ?? threat?.timestamp ?? new Date().toISOString()
          )

    if (!normalizedThreat || !this.isValidThreat(normalizedThreat) || shouldFilterThreat(normalizedThreat)) {
      return false
    }

    if (this.threatById.has(normalizedThreat.id)) {
      return false
    }

    this.threats.push(normalizedThreat)
    this.threats.sort(compareStructuredThreatPriority)
    this.threatById.set(normalizedThreat.id, normalizedThreat)
    this.updateThreatMenu()

    if (this.enabled && this.activeCategories[normalizedThreat.type] === true) {
      this.primitives.push(this.createThreatPrimitive(normalizedThreat))
    }

    return true
  }

  clear() {
    this.clearSelection()
    this.removePrimitives()
    this.threats = []
    this.threatById.clear()
    this.updateThreatMenu()
  }

  renderActiveThreats() {
    this.clearSelection()
    this.removePrimitives()

    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]

      if (!this.activeCategories[threat.type]) {
        continue
      }

      this.primitives.push(this.createThreatPrimitive(threat))
    }
  }

  updateThreatStates() {
    if (this.threats.length === 0) {
      return
    }

    const observedAt = new Date().toISOString()
    let hasThreatChanges = false
    let selectedThreatChanged = false

    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]
      const previousPriorityScore = threat.priorityScore
      const previousState = threat.state

      this.refreshThreatRecord(threat, observedAt)

      if (
        threat.priorityScore !== previousPriorityScore ||
        threat.state !== previousState
      ) {
        hasThreatChanges = true
      }

      const primitive = this.threatPrimitiveById.get(threat.id)
      if (primitive) {
        this.applyThreatVisualState(
          primitive,
          threat,
          primitive === this.selectedPrimitive
        )
      }

      if (this.selectedThreatId === threat.id) {
        selectedThreatChanged = true
      }
    }

    const removedThreatCount = this.pruneThreatCollection(false)

    if (hasThreatChanges || removedThreatCount > 0) {
      this.updateThreatMenu()
    }

    if (selectedThreatChanged && this.selectedThreatId) {
      const selectedThreat = this.threatById.get(this.selectedThreatId)
      if (selectedThreat) {
        this.selectedThreat = selectedThreat
        this.showThreatPanel(selectedThreat)
      }
    }
  }

  createThreatPrimitive(threat) {
    const geometry = new Cesium.CircleGeometry({
      center: Cesium.Cartesian3.fromDegrees(threat.lon, threat.lat),
      radius: 60000 + threat.severity * 1000,
      height: 2000,
      vertexFormat: Cesium.MaterialAppearance.VERTEX_FORMAT
    })

    const baseColor = THREAT_COLORS[threat.type]
    const material = createThreatMaterial(baseColor, threat.state)

    const primitive = new Cesium.Primitive({
      geometryInstances: new Cesium.GeometryInstance({
        geometry
      }),
      appearance: new Cesium.MaterialAppearance({
        material,
        translucent: true,
        faceForward: true,
        closed: false
      }),
      asynchronous: false,
      allowPicking: true
    })

    this.viewer.scene.primitives.add(primitive)

    this.threatMeta.set(primitive, threat)

    this.primitiveState.set(primitive, {
      material,
      baseColor,
      entryAnimation: null
    })
    this.threatPrimitiveById.set(threat.id, primitive)
    this.applyThreatVisualState(primitive, threat, false)

    return {
      primitive,
      material
    }
  }

  applyThreatVisualState(primitive, threat, isSelected) {
    const primitiveState = this.primitiveState.get(primitive)
    if (!primitiveState) {
      return
    }

    const uniforms = primitiveState.material.uniforms
    const visualState = getThreatVisualState(threat.state)
    const alphaBoost = isSelected ? 0.12 : 0
    const ringBoost = isSelected ? 0.14 : 0
    const alphaScaleBoost = isSelected ? 0.06 : 0

    uniforms.color = syncColor(
      uniforms.color,
      primitiveState.baseColor,
      Math.min(primitiveState.baseColor.alpha + alphaBoost, 0.95)
    )
    uniforms.pulseSpeed = visualState.pulseSpeed
    uniforms.ringBoost = visualState.ringBoost + ringBoost
    uniforms.alphaScale = visualState.alphaScale + alphaScaleBoost
    uniforms.pulseStrength = visualState.pulseStrength
    this.applyOverviewUniforms(uniforms, primitiveState)
  }

  applyOverviewUniforms(uniforms, primitiveState = null) {
    if (!uniforms) {
      return
    }

    const entryModifiers = primitiveState
      ? this.getEntryAnimationModifiers(primitiveState.entryAnimation, Date.now())
      : null

    if (this.overviewMode) {
      uniforms.u_scale = 0.45 * (entryModifiers?.scale ?? 1)
      uniforms.u_alphaMultiplier = 0.65 * (entryModifiers?.alpha ?? 1)
      uniforms.u_pulseIntensity = 0.7 * (entryModifiers?.pulse ?? 1)
      return
    }

    uniforms.u_scale = 1.0 * (entryModifiers?.scale ?? 1)
    uniforms.u_alphaMultiplier = 1.0 * (entryModifiers?.alpha ?? 1)
    uniforms.u_pulseIntensity = 1.0 * (entryModifiers?.pulse ?? 1)
  }

  getEntryAnimationModifiers(entryAnimation, nowMs) {
    if (!entryAnimation || typeof nowMs !== "number") {
      return {
        active: false,
        scale: 1,
        alpha: 1,
        pulse: 1
      }
    }

    const durationMs = Math.max(1, Number(entryAnimation.durationMs) || ENTRY_ANIMATION_DURATION_MS)
    const progress = clamp((nowMs - entryAnimation.startedAt) / durationMs, 0, 1)

    if (progress >= 1) {
      return {
        active: false,
        scale: 1,
        alpha: 1,
        pulse: 1
      }
    }

    if (progress < 0.52) {
      const phaseProgress = easeOutCubic(progress / 0.52)
      return {
        active: true,
        scale: lerp(0.6, 1.2, phaseProgress),
        alpha: lerp(0.82, 1.18, phaseProgress),
        pulse: lerp(0.92, 1.18, phaseProgress)
      }
    }

    const settleProgress = easeInOutQuad((progress - 0.52) / 0.48)
    return {
      active: true,
      scale: lerp(1.2, 1.0, settleProgress),
      alpha: lerp(1.18, 1.0, settleProgress),
      pulse: lerp(1.18, 1.0, settleProgress)
    }
  }

  updateThreatEntryAnimation(primitive, nowMs) {
    const primitiveState = this.primitiveState.get(primitive)
    if (!primitiveState) {
      return
    }

    const entryModifiers = this.getEntryAnimationModifiers(
      primitiveState.entryAnimation,
      nowMs
    )

    if (primitiveState.entryAnimation && !entryModifiers.active) {
      primitiveState.entryAnimation = null
    }

    this.applyOverviewUniforms(primitiveState.material.uniforms, primitiveState)
  }

  triggerThreatEntry(threatId) {
    const primitive = this.threatPrimitiveById.get(threatId)
    if (!primitive) {
      return false
    }

    const primitiveState = this.primitiveState.get(primitive)
    if (!primitiveState) {
      return false
    }

    primitiveState.entryAnimation = {
      startedAt: Date.now(),
      durationMs: ENTRY_ANIMATION_DURATION_MS
    }
    this.applyOverviewUniforms(primitiveState.material.uniforms, primitiveState)
    this.viewer.scene.requestRender?.()
    return true
  }

  setOverviewMode(enabled) {
    this.overviewMode = enabled

    this.primitives.forEach((entry) => {
      const uniforms =
        entry?.material?.uniforms ??
        entry?.primitive?.appearance?.material?.uniforms ??
        entry?.appearance?.material?.uniforms

      this.applyOverviewUniforms(uniforms)
    })
  }

  selectThreat(primitive, threatData) {
    if (this.selectedThreatId === threatData.id) {
      this.clearSelection()
      return
    }

    soundManager.unlock()
    soundManager.playUIClick()

    if (this.selectedPrimitive && this.selectedPrimitive !== primitive) {
      this.resetSelectedHighlight()
    }

    this.selectedPrimitive = primitive
    this.selectedThreat = threatData
    this.selectedThreatId = threatData.id

    this.applyThreatVisualState(primitive, threatData, true)
    this.cameraDirector.requestFocus(threatData, "medium")

    this.highlightThreatMenuItem(threatData.id)
    this.showThreatPanel(threatData)
  }

  presentThreatIntel(threatOrId) {
    const threatId =
      typeof threatOrId === "object" && threatOrId !== null
        ? threatOrId.id
        : threatOrId
    const threatData =
      this.threatById.get(threatId) ??
      (typeof threatOrId === "object" ? threatOrId : null)

    if (!threatData) {
      return
    }

    const primitive = this.threatPrimitiveById.get(threatData.id) ?? null

    if (this.selectedPrimitive && this.selectedPrimitive !== primitive) {
      this.resetSelectedHighlight()
    }

    this.selectedPrimitive = primitive
    this.selectedThreat = threatData
    this.selectedThreatId = threatData.id

    if (primitive) {
      this.applyThreatVisualState(primitive, threatData, true)
    }

    this.highlightThreatMenuItem(threatData.id)
    this.showThreatPanel(threatData)
    this.viewer.scene.requestRender?.()
  }

  clearSelection() {
    this.cameraDirector.clearFocus()
    this.resetSelectedHighlight()
    this.selectedPrimitive = null
    this.selectedThreat = null
    this.selectedThreatId = null
    this.highlightThreatMenuItem(null)
    this.hideThreatPanel()
  }

  resetSelectedHighlight() {
    if (!this.selectedPrimitive || !this.selectedThreat) {
      return
    }

    this.applyThreatVisualState(this.selectedPrimitive, this.selectedThreat, false)
  }

  createThreatPanel() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const panel = document.createElement("div")
    panel.id = "threat-brief-panel"
    panel.style.position = "absolute"
    panel.style.top = "80px"
    panel.style.right = "20px"
    panel.style.width = "360px"
    panel.style.padding = "18px"
    panel.style.background = "rgba(6, 12, 10, 0.86)"
    panel.style.border = "1px solid rgba(88, 176, 122, 0.28)"
    panel.style.borderLeft = "3px solid rgba(118, 229, 158, 0.62)"
    panel.style.boxShadow = "0 20px 40px rgba(0, 0, 0, 0.32)"
    panel.style.backdropFilter = "blur(8px)"
    panel.style.color = "rgba(229, 239, 232, 0.94)"
    panel.style.fontFamily = "Consolas, 'Courier New', monospace"
    panel.style.letterSpacing = "0.04em"
    panel.style.zIndex = "9950"
    panel.style.pointerEvents = "auto"
    panel.style.display = "none"
    panel.style.opacity = "0"
    panel.style.transform = `translateY(${THREAT_SURFACE_ENTRY_OFFSET_PX}px)`
    panel.style.transition =
      `opacity ${THREAT_SURFACE_ENTRY_DURATION_MS}ms ease, transform ${THREAT_SURFACE_ENTRY_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
    panel.style.willChange = "opacity, transform"

    const header = document.createElement("div")
    header.textContent = "CLASSIFIED BRIEF"
    header.style.fontSize = "13px"
    header.style.fontWeight = "700"
    header.style.color = "rgba(170, 255, 200, 0.95)"
    header.style.marginBottom = "16px"
    header.style.textTransform = "uppercase"
    panel.appendChild(header)

    const makeField = (label) => {
      const wrapper = document.createElement("div")
      wrapper.style.marginBottom = "12px"
      wrapper.style.borderLeft = "2px solid transparent"
      wrapper.style.borderRadius = "3px"
      wrapper.style.transition =
        `background 180ms ease, border-color 180ms ease, box-shadow 180ms ease, opacity ${THREAT_PANEL_REVEAL_DURATION_MS}ms ease, transform ${THREAT_PANEL_REVEAL_DURATION_MS}ms ease`
      wrapper.style.opacity = "1"
      wrapper.style.transform = "translateY(0)"

      const title = document.createElement("div")
      title.textContent = label
      title.style.fontSize = "10px"
      title.style.opacity = "1"
      title.style.marginBottom = "4px"
      title.style.textTransform = "uppercase"
      title.style.color = PANEL_SUBDUED_TITLE_COLOR

      const value = document.createElement("div")
      value.style.fontSize = "12px"
      value.style.lineHeight = "1.45"
      value.style.whiteSpace = "pre-wrap"
      value.style.color = PANEL_SUBDUED_VALUE_COLOR
      value.style.fontWeight = "500"

      value._fieldWrapper = wrapper
      value._fieldTitle = title

      wrapper.appendChild(title)
      wrapper.appendChild(value)
      panel.appendChild(wrapper)

      applySubduedPanelFieldTone(value)

      return value
    }

    const fields = {
      type: makeField("Threat Type"),
      state: makeField("Threat State"),
      severity: makeField("Severity Level"),
      riskLevel: makeField("Risk Level"),
      tradeBias: makeField("Trade Bias"),
      timeframe: makeField("Timeframe"),
      region: makeField("Region"),
      timestamp: makeField("Timestamp"),
      lastUpdated: makeField("Last Updated"),
      trend: makeField("Escalation Trend"),
      summary: makeField("Intel Summary"),
      meta: makeField("Signal Meta"),
      marketImpact: makeField("Market Impact"),
      survivalImpact: makeField("Survival Impact"),
      outlook: null,
      action: null,
      impact: null,
      confidence: null,
      media: null
    }

    const mediaWrapper = document.createElement("div")
    mediaWrapper.style.marginBottom = "12px"
    mediaWrapper.style.display = "none"

    const mediaLabel = document.createElement("div")
    mediaLabel.textContent = "Media Preview"
    mediaLabel.style.fontSize = "10px"
    mediaLabel.style.opacity = "0.55"
    mediaLabel.style.marginBottom = "6px"
    mediaLabel.style.textTransform = "uppercase"

    const mediaFrame = document.createElement("button")
    mediaFrame.type = "button"
    mediaFrame.style.width = "100%"
    mediaFrame.style.padding = "0"
    mediaFrame.style.border = "1px solid rgba(118, 229, 158, 0.18)"
    mediaFrame.style.borderRadius = "3px"
    mediaFrame.style.background = "rgba(4, 10, 8, 0.7)"
    mediaFrame.style.cursor = "pointer"
    mediaFrame.style.overflow = "hidden"

    const mediaViewport = document.createElement("div")
    mediaViewport.style.position = "relative"
    mediaViewport.style.width = "100%"
    mediaViewport.style.height = "128px"
    mediaViewport.style.background = "rgba(0, 0, 0, 0.24)"

    const mediaImage = document.createElement("img")
    mediaImage.alt = "Threat media preview"
    mediaImage.loading = "lazy"
    mediaImage.style.width = "100%"
    mediaImage.style.height = "100%"
    mediaImage.style.objectFit = "cover"
    mediaImage.style.display = "none"

    const mediaVideo = document.createElement("video")
    mediaVideo.muted = true
    mediaVideo.autoplay = true
    mediaVideo.loop = true
    mediaVideo.playsInline = true
    mediaVideo.preload = "metadata"
    mediaVideo.style.width = "100%"
    mediaVideo.style.height = "100%"
    mediaVideo.style.objectFit = "cover"
    mediaVideo.style.display = "none"

    const mediaFallback = document.createElement("div")
    mediaFallback.textContent = "Preview unavailable"
    mediaFallback.style.display = "none"
    mediaFallback.style.position = "absolute"
    mediaFallback.style.inset = "0"
    mediaFallback.style.alignItems = "center"
    mediaFallback.style.justifyContent = "center"
    mediaFallback.style.fontSize = "11px"
    mediaFallback.style.color = "rgba(214, 232, 220, 0.72)"
    mediaFallback.style.letterSpacing = "0.05em"
    mediaFallback.style.textTransform = "uppercase"

    const mediaHint = document.createElement("div")
    mediaHint.style.marginTop = "6px"
    mediaHint.style.fontSize = "10px"
    mediaHint.style.opacity = "0.52"
    mediaHint.style.textAlign = "center"
    mediaHint.style.lineHeight = "1.35"

    mediaViewport.appendChild(mediaImage)
    mediaViewport.appendChild(mediaVideo)
    mediaViewport.appendChild(mediaFallback)
    mediaFrame.appendChild(mediaViewport)
    mediaWrapper.appendChild(mediaLabel)
    mediaWrapper.appendChild(mediaFrame)
    mediaWrapper.appendChild(mediaHint)
    panel.appendChild(mediaWrapper)

    fields.media = {
      wrapper: mediaWrapper,
      frame: mediaFrame,
      viewport: mediaViewport,
      image: mediaImage,
      video: mediaVideo,
      fallback: mediaFallback,
      hint: mediaHint
    }
    fields.outlook = makeField("Outlook")
    fields.action = makeField("Action")
    fields.impact = makeField("User Impact")
    fields.confidence = makeField("Confidence")

    const mediaState = {
      url: "",
      kind: "image",
      expanded: false,
      previewFailed: false
    }

    mediaImage.addEventListener("load", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = false
      this.panel.fields.media.fallback.style.display = "none"
      this.applyThreatPanelMediaLayout()
    })

    mediaImage.addEventListener("error", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = true
      this.panel.fields.media.image.style.display = "none"
      this.panel.fields.media.fallback.style.display = "flex"
      this.applyThreatPanelMediaLayout()
    })

    mediaVideo.addEventListener("loadeddata", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = false
      this.panel.fields.media.fallback.style.display = "none"
      this.applyThreatPanelMediaLayout()
      this.panel.fields.media.video.play().catch(() => {})
    })

    mediaVideo.addEventListener("error", () => {
      if (!this.panel) {
        return
      }

      this.panel.mediaState.previewFailed = true
      this.panel.fields.media.video.pause()
      this.panel.fields.media.video.style.display = "none"
      this.panel.fields.media.fallback.style.display = "flex"
      this.applyThreatPanelMediaLayout()
    })

    mediaFrame.addEventListener("click", () => {
      this.toggleThreatPanelMediaExpansion()
    })

    container.appendChild(panel)

    return {
      root: panel,
      fields,
      mediaState,
      revealTimeouts: [],
      activeThreatId: null,
      visibilityTimeoutId: null
    }
  }

  createThreatMenu() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const menu = document.createElement("div")
    menu.id = "threat-menu"
    menu.style.position = "absolute"
    menu.style.top = "80px"
    menu.style.left = "24px"
    menu.style.width = "320px"
    menu.style.maxHeight = "calc(100vh - 120px)"
    menu.style.overflowY = "auto"
    menu.style.background = "rgba(7, 13, 12, 0.88)"
    menu.style.border = "1px solid rgba(92, 170, 118, 0.26)"
    menu.style.borderLeft = "3px solid rgba(118, 229, 158, 0.48)"
    menu.style.boxShadow = "0 18px 36px rgba(0, 0, 0, 0.28)"
    menu.style.color = "rgba(229, 239, 232, 0.92)"
    menu.style.fontFamily = "Consolas, 'Courier New', monospace"
    menu.style.letterSpacing = "0.04em"
    menu.style.zIndex = "9940"
    menu.style.pointerEvents = "auto"
    menu.style.display = "none"
    menu.style.opacity = "0"
    menu.style.transform = `translateY(${THREAT_SURFACE_ENTRY_OFFSET_PX}px)`
    menu.style.transition =
      `opacity ${THREAT_SURFACE_ENTRY_DURATION_MS}ms ease, transform ${THREAT_SURFACE_ENTRY_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
    menu.style.willChange = "opacity, transform"

    const header = document.createElement("div")
    header.textContent = "THREAT COMMAND"
    header.style.padding = "16px 18px 14px"
    header.style.borderBottom = "1px solid rgba(92, 170, 118, 0.16)"
    header.style.fontSize = "13px"
    header.style.fontWeight = "700"
    header.style.color = "rgba(170, 255, 200, 0.95)"
    header.style.textTransform = "uppercase"
    menu.appendChild(header)

    const body = document.createElement("div")
    body.style.padding = "8px 0"
    menu.appendChild(body)

    container.appendChild(menu)

    return {
      root: menu,
      body,
      visibilityTimeoutId: null
    }
  }

  ensureMenuSection(type) {
    if (this.menuSections.has(type)) {
      return this.menuSections.get(type)
    }

    const section = document.createElement("div")
    section.style.borderBottom = "1px solid rgba(92, 170, 118, 0.08)"

    const header = document.createElement("button")
    header.type = "button"
    header.style.width = "100%"
    header.style.padding = "12px 18px"
    header.style.border = "none"
    header.style.background = "transparent"
    header.style.color = "rgba(229, 239, 232, 0.88)"
    header.style.display = "flex"
    header.style.alignItems = "center"
    header.style.justifyContent = "space-between"
    header.style.fontFamily = "inherit"
    header.style.fontSize = "11px"
    header.style.cursor = "pointer"
    header.style.textTransform = "uppercase"
    header.style.letterSpacing = "0.08em"

    const title = document.createElement("span")
    title.textContent = formatThreatType(type)

    const count = document.createElement("span")
    count.style.opacity = "0.55"

    header.appendChild(title)
    header.appendChild(count)
    section.appendChild(header)

    const list = document.createElement("div")
    list.style.display = this.collapsedCategories.get(type) === true ? "none" : "block"
    section.appendChild(list)

    header.addEventListener("click", () => {
      const nextCollapsed = !(this.collapsedCategories.get(type) === true)
      this.collapsedCategories.set(type, nextCollapsed)
      list.style.display = nextCollapsed ? "none" : "block"
    })

    const sectionState = {
      root: section,
      title,
      count,
      list
    }

    this.menuSections.set(type, sectionState)

    return sectionState
  }

  ensureMenuItem(threat) {
    if (this.menuItems.has(threat.id)) {
      return this.menuItems.get(threat.id)
    }

    const item = document.createElement("button")
    item.type = "button"
    item.style.width = "100%"
    item.style.padding = "11px 18px"
    item.style.border = "none"
    item.style.borderLeft = "2px solid transparent"
    item.style.background = "transparent"
    item.style.color = "rgba(229, 239, 232, 0.9)"
    item.style.display = "flex"
    item.style.alignItems = "center"
    item.style.justifyContent = "space-between"
    item.style.gap = "12px"
    item.style.fontFamily = "inherit"
    item.style.cursor = "pointer"
    item.style.textAlign = "left"

    item.addEventListener("mouseenter", () => {
      if (this.selectedThreat?.id !== threat.id) {
        item.style.background = "rgba(118, 229, 158, 0.08)"
      }
    })

    item.addEventListener("mouseleave", () => {
      if (this.selectedThreat?.id !== threat.id) {
        item.style.background = "transparent"
      }
    })

    item.addEventListener("click", () => {
      const primitive = this.threatPrimitiveById.get(threat.id)
      const threatData = this.threatById.get(threat.id)

      if (primitive && threatData) {
        this.selectThreat(primitive, threatData)
      }
    })

    const left = document.createElement("div")
    left.style.display = "flex"
    left.style.alignItems = "center"
    left.style.gap = "10px"
    left.style.minWidth = "0"

    const dot = document.createElement("span")
    dot.style.width = "8px"
    dot.style.height = "8px"
    dot.style.flex = "0 0 auto"

    const name = document.createElement("span")
    name.style.fontSize = "12px"
    name.style.whiteSpace = "nowrap"
    name.style.overflow = "hidden"
    name.style.textOverflow = "ellipsis"

    left.appendChild(dot)
    left.appendChild(name)

    const severity = document.createElement("span")
    severity.style.fontSize = "11px"
    severity.style.opacity = "0.72"
    severity.style.flex = "0 0 auto"

    item.appendChild(left)
    item.appendChild(severity)

    const menuItem = {
      root: item,
      name,
      dot,
      severity
    }

    this.menuItems.set(threat.id, menuItem)

    return menuItem
  }

  updateThreatMenu() {
    if (!this.menu) {
      return
    }

    const nextMenuSignature = buildThreatMenuRenderSignature(
      this.threats,
      this.selectedThreat?.id ?? null
    )

    if (nextMenuSignature === this.lastThreatMenuSignature) {
      return
    }

    const groupedThreats = new Map()
    for (let i = 0; i < this.threats.length; i += 1) {
      const threat = this.threats[i]

      if (!groupedThreats.has(threat.type)) {
        groupedThreats.set(threat.type, [])
      }

      groupedThreats.get(threat.type).push(threat)
    }

    const orderedCategories = Object.keys(this.activeCategories).filter((type) =>
      groupedThreats.has(type)
    )
    const activeTypes = new Set()
    const activeThreatIds = new Set()

    for (let i = 0; i < orderedCategories.length; i += 1) {
      const type = orderedCategories[i]
      const section = this.ensureMenuSection(type)
      const threats = groupedThreats
        .get(type)
        .slice()
        .sort(compareStructuredThreatPriority)

      activeTypes.add(type)
      section.title.textContent = formatThreatType(type)
      section.count.textContent = String(threats.length).padStart(2, "0")
      section.list.style.display =
        this.collapsedCategories.get(type) === true ? "none" : "block"

      this.menu.body.appendChild(section.root)

      for (let j = 0; j < threats.length; j += 1) {
        const threat = threats[j]
        const item = this.ensureMenuItem(threat)

        item.name.textContent = threat.region
        item.dot.style.background = toCssColor(THREAT_COLORS[type], 0.9)
        item.severity.textContent = `P${String(threat.priorityScore).padStart(2, "0")}`

        section.list.appendChild(item.root)
        activeThreatIds.add(threat.id)
      }
    }

    const staleSectionTypes = []
    this.menuSections.forEach((section, type) => {
      if (!activeTypes.has(type)) {
        section.root.remove()
        staleSectionTypes.push(type)
      }
    })

    for (let i = 0; i < staleSectionTypes.length; i += 1) {
      this.menuSections.delete(staleSectionTypes[i])
    }

    const staleThreatIds = []
    this.menuItems.forEach((item, threatId) => {
      if (!activeThreatIds.has(threatId)) {
        item.root.remove()
        staleThreatIds.push(threatId)
      }
    })

    for (let i = 0; i < staleThreatIds.length; i += 1) {
      this.menuItems.delete(staleThreatIds[i])
    }

    this.highlightThreatMenuItem(this.selectedThreat?.id ?? null)
    this.lastThreatMenuSignature = nextMenuSignature
  }

  setSurfaceVisibility(surface, isVisible) {
    if (!surface?.root) {
      return
    }

    if (
      surface.visibilityTimeoutId != null &&
      typeof window !== "undefined"
    ) {
      window.clearTimeout(surface.visibilityTimeoutId)
      surface.visibilityTimeoutId = null
    }

    const root = surface.root

    if (isVisible) {
      const isAlreadyVisible =
        root.style.display === "block" && root.style.opacity === "1"

      root.style.display = "block"

      if (isAlreadyVisible) {
        root.style.opacity = "1"
        root.style.transform = "translateY(0)"
        return
      }

      root.style.opacity = "0"
      root.style.transform = `translateY(${THREAT_SURFACE_ENTRY_OFFSET_PX}px)`

      const reveal = () => {
        if (!surface?.root || surface.root.style.display !== "block") {
          return
        }

        surface.root.style.opacity = "1"
        surface.root.style.transform = "translateY(0)"
      }

      if (
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function"
      ) {
        window.requestAnimationFrame(reveal)
        return
      }

      reveal()
      return
    }

    root.style.opacity = "0"
    root.style.transform = `translateY(${THREAT_SURFACE_ENTRY_OFFSET_PX}px)`

    const hide = () => {
      if (!surface?.root || surface.root.style.opacity !== "0") {
        return
      }

      surface.root.style.display = "none"
    }

    if (typeof window !== "undefined") {
      surface.visibilityTimeoutId = window.setTimeout(() => {
        surface.visibilityTimeoutId = null
        hide()
      }, THREAT_SURFACE_ENTRY_DURATION_MS)
      return
    }

    hide()
  }

  showThreatMenu() {
    if (this.menu) {
      this.setSurfaceVisibility(this.menu, true)
    }
  }

  hideThreatMenu() {
    if (this.menu) {
      this.setSurfaceVisibility(this.menu, false)
    }
  }

  highlightThreatMenuItem(threatId) {
    this.menuItems.forEach((item, id) => {
      const isSelected = threatId != null && id === threatId
      item.root.style.background = isSelected
        ? "rgba(118, 229, 158, 0.12)"
        : "transparent"
      item.root.style.borderLeftColor = isSelected
        ? "rgba(118, 229, 158, 0.58)"
        : "transparent"
      item.root.style.color = isSelected
        ? "rgba(240, 248, 243, 0.98)"
        : "rgba(229, 239, 232, 0.9)"
    })
  }

  showThreatPanel(threatData) {
    if (!this.panel) {
      return
    }

    const panelVisible = this.panel.root.style.display === "block"
    const activeThreatId = this.panel.activeThreatId
    const shouldRunRevealSequence =
      !panelVisible ||
      activeThreatId !== threatData.id

    const severityLabel =
      threatData.severity >= 80
        ? "CRITICAL"
        : threatData.severity >= 50
          ? "ELEVATED"
          : "WATCH"
    const riskLevelText = threatData.intel?.riskLevel ?? severityLabel
    const tradeBiasText = getTradeBias(threatData)
    const timeframeText = getTimeframeLabel(threatData)
    const timestampText = formatTimestamp(threatData.timestamp)
    const lastUpdatedText = formatTimestamp(threatData.lastUpdated)
    const trendText = threatData.trend ?? getThreatTrend(0, threatData.state)
    const summaryText = formatIntelDisplay(threatData)
    const metaText = formatThreatMetaDisplay(threatData)
    const marketImpactText = formatMarketImpactDisplay(threatData)
    const survivalImpactText = formatSurvivalImpactDisplay(threatData)
    const outlookText = formatOutlookDisplay(threatData)
    const actionText = formatActionDisplay(threatData)
    const impactText = getStrategicImpact(threatData)
    const confidenceText = formatConfidenceDisplay(threatData)
    const panelSignature = [
      threatData.id,
      severityLabel,
      riskLevelText,
      tradeBiasText,
      timeframeText,
      threatData.region,
      timestampText,
      lastUpdatedText,
      trendText,
      summaryText,
      metaText,
      marketImpactText,
      survivalImpactText,
      outlookText,
      actionText,
      impactText,
      confidenceText,
      normalizeMediaUrl(threatData?.mediaUrl)
    ].join("||")

    if (
      panelVisible &&
      activeThreatId === threatData.id &&
      this.lastThreatPanelSignature === panelSignature
    ) {
      this.setSurfaceVisibility(this.panel, true)
      return
    }

    this.panel.fields.type.textContent = formatThreatType(threatData.type)
    this.panel.fields.state.textContent = threatData.state
    this.panel.fields.severity.textContent = `${severityLabel} / ${threatData.severity}`
    this.panel.fields.riskLevel.textContent = riskLevelText
    this.panel.fields.tradeBias.textContent = tradeBiasText
    this.panel.fields.timeframe.textContent = timeframeText
    this.panel.fields.region.textContent = threatData.region
    this.panel.fields.timestamp.textContent = timestampText
    this.panel.fields.lastUpdated.textContent = lastUpdatedText
    this.panel.fields.trend.textContent = trendText
    this.panel.fields.summary.textContent = summaryText
    this.panel.fields.meta.textContent = metaText
    this.panel.fields.marketImpact.textContent = marketImpactText
    this.panel.fields.survivalImpact.textContent = survivalImpactText
    this.panel.fields.outlook.textContent = outlookText
    this.panel.fields.action.textContent = actionText
    this.updateThreatPanelMedia(threatData)
    this.panel.fields.impact.textContent = impactText
    this.panel.fields.confidence.textContent = confidenceText
    applyThreatPanelHierarchy(this.panel.fields, threatData)

    this.setSurfaceVisibility(this.panel, true)
    this.panel.activeThreatId = threatData.id
    this.lastThreatPanelSignature = panelSignature

    if (shouldRunRevealSequence) {
      this.startThreatPanelRevealSequence(threatData.id)
    }

    this.setThreatPanelFieldRevealState(this.panel.fields.summary, true, false)
  }

  hideThreatPanel() {
    if (!this.panel) {
      return
    }

    this.clearThreatPanelRevealSequence()
    this.pauseThreatPanelMedia()
    this.panel.activeThreatId = null
    this.lastThreatPanelSignature = ""
    this.setSurfaceVisibility(this.panel, false)
  }

  toggleThreatPanelMediaExpansion() {
    if (!this.panel?.mediaState?.url) {
      return
    }

    if (this.panel.mediaState.previewFailed) {
      if (typeof window !== "undefined") {
        window.open(this.panel.mediaState.url, "_blank", "noopener,noreferrer")
      }
      return
    }

    this.panel.mediaState.expanded = !this.panel.mediaState.expanded
    this.applyThreatPanelMediaLayout()
    this.viewer.scene.requestRender?.()
  }

  applyThreatPanelMediaLayout() {
    if (!this.panel?.fields?.media) {
      return
    }

    const { fields, mediaState } = this.panel
    const expanded = mediaState.expanded === true
    const isVideo = mediaState.kind === "video"

    fields.media.viewport.style.height = expanded ? "232px" : "128px"
    fields.media.frame.style.borderColor = expanded
      ? "rgba(118, 229, 158, 0.34)"
      : "rgba(118, 229, 158, 0.18)"
    fields.media.image.style.objectFit = expanded ? "contain" : "cover"
    fields.media.video.style.objectFit = expanded ? "contain" : "cover"
    fields.media.video.controls = expanded && isVideo

    if (mediaState.previewFailed) {
      fields.media.hint.textContent = "Click preview to open source media"
      return
    }

    fields.media.hint.textContent = expanded
      ? "Click preview to collapse"
      : "Click preview to expand"
  }

  pauseThreatPanelMedia() {
    if (!this.panel?.fields?.media?.video) {
      return
    }

    this.panel.fields.media.video.pause()
  }

  updateThreatPanelMedia(threatData) {
    if (!this.panel?.fields?.media) {
      return
    }

    const mediaUrl = normalizeMediaUrl(threatData?.mediaUrl)
    const { fields, mediaState } = this.panel

    if (!mediaUrl) {
      this.pauseThreatPanelMedia()
      fields.media.wrapper.style.display = "none"
      fields.media.image.style.display = "none"
      fields.media.video.style.display = "none"
      fields.media.fallback.style.display = "none"
      fields.media.hint.textContent = ""
      fields.media.image.removeAttribute("src")
      fields.media.video.removeAttribute("src")
      fields.media.video.load()
      mediaState.url = ""
      mediaState.kind = "image"
      mediaState.expanded = false
      mediaState.previewFailed = false
      return
    }

    const kind = getMediaKind(mediaUrl)
    const isNewMedia = mediaState.url !== mediaUrl

    fields.media.wrapper.style.display = "block"

    if (isNewMedia) {
      mediaState.url = mediaUrl
      mediaState.kind = kind
      mediaState.expanded = false
      mediaState.previewFailed = false
      fields.media.fallback.style.display = "none"
    }

    if (kind === "video") {
      fields.media.image.style.display = "none"

      if (isNewMedia || fields.media.video.getAttribute("src") !== mediaUrl) {
        fields.media.video.setAttribute("src", mediaUrl)
        fields.media.video.load()
      }

      fields.media.video.style.display = "block"
      fields.media.video.play().catch(() => {})
    } else {
      this.pauseThreatPanelMedia()
      fields.media.video.style.display = "none"

      if (fields.media.video.getAttribute("src")) {
        fields.media.video.removeAttribute("src")
        fields.media.video.load()
      }

      if (isNewMedia || fields.media.image.getAttribute("src") !== mediaUrl) {
        fields.media.image.setAttribute("src", mediaUrl)
      }

      fields.media.image.style.display = "block"
    }

    this.applyThreatPanelMediaLayout()
  }

  clearThreatPanelRevealSequence() {
    if (!this.panel?.revealTimeouts) {
      return
    }

    for (let i = 0; i < this.panel.revealTimeouts.length; i += 1) {
      window.clearTimeout(this.panel.revealTimeouts[i])
    }

    this.panel.revealTimeouts = []
  }

  setThreatPanelFieldRevealState(field, isVisible, animate = false) {
    const wrapper = field?._fieldWrapper
    if (!wrapper) {
      return
    }

    if (!isVisible) {
      wrapper.style.display = "none"
      wrapper.style.opacity = "0"
      wrapper.style.transform = `translateY(${THREAT_PANEL_REVEAL_OFFSET_PX}px)`
      return
    }

    wrapper.style.display = "block"

    if (!animate) {
      wrapper.style.opacity = "1"
      wrapper.style.transform = "translateY(0)"
      return
    }

    wrapper.style.opacity = "0"
    wrapper.style.transform = `translateY(${THREAT_PANEL_REVEAL_OFFSET_PX}px)`

    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        wrapper.style.opacity = "1"
        wrapper.style.transform = "translateY(0)"
      })
      return
    }

    wrapper.style.opacity = "1"
    wrapper.style.transform = "translateY(0)"
  }

  startThreatPanelRevealSequence(threatId) {
    if (!this.panel) {
      return
    }

    this.clearThreatPanelRevealSequence()

    this.setThreatPanelFieldRevealState(this.panel.fields.summary, true, false)
    this.setThreatPanelFieldRevealState(this.panel.fields.marketImpact, false, false)
    this.setThreatPanelFieldRevealState(this.panel.fields.survivalImpact, false, false)
    this.setThreatPanelFieldRevealState(this.panel.fields.action, false, false)

    const revealSteps = [
      {
        field: this.panel.fields.marketImpact,
        delay: THREAT_PANEL_REVEAL_DELAYS_MS.marketImpact
      },
      {
        field: this.panel.fields.survivalImpact,
        delay: THREAT_PANEL_REVEAL_DELAYS_MS.survivalImpact
      },
      {
        field: this.panel.fields.action,
        delay: THREAT_PANEL_REVEAL_DELAYS_MS.action
      }
    ]

    for (let i = 0; i < revealSteps.length; i += 1) {
      const step = revealSteps[i]
      const timeoutId = window.setTimeout(() => {
        if (!this.panel || this.panel.activeThreatId !== threatId) {
          return
        }

        this.setThreatPanelFieldRevealState(step.field, true, true)
      }, step.delay)

      this.panel.revealTimeouts.push(timeoutId)
    }
  }

  removePrimitives() {
    for (let i = 0; i < this.primitives.length; i += 1) {
      const primitive = this.primitives[i].primitive
      const threatData = this.threatMeta.get(primitive)
      if (threatData) {
        this.threatPrimitiveById.delete(threatData.id)
      }
      this.threatMeta.delete(primitive)
      this.primitiveState.delete(primitive)
      this.viewer.scene.primitives.remove(primitive)
    }

    this.primitives = []
  }

  isValidThreat(threat) {
    if (!threat || typeof threat !== "object") {
      return false
    }

    const { lat, lon, type, severity } = threat

    return (
      typeof lat === "number" &&
      typeof lon === "number" &&
      type in this.activeCategories &&
      typeof severity === "number" &&
      severity >= 0 &&
      severity <= 100
    )
  }

  syncAlertOverlayLayout() {
    if (!this.alertOverlay || typeof window === "undefined") {
      return
    }

    const viewportWidth = window.innerWidth
    const centeredLaneWidth = viewportWidth - 772
    const targetWidth =
      centeredLaneWidth >= 280
        ? Math.min(520, centeredLaneWidth)
        : Math.min(520, viewportWidth - 48)

    this.alertOverlay.root.style.width = `${Math.max(260, targetWidth)}px`
  }

  createAlertOverlay() {
    if (typeof document === "undefined") {
      return null
    }

    const container = this.viewer.container.parentElement ?? this.viewer.container
    const overlay = document.createElement("div")
    overlay.id = "threat-alert-overlay"
    overlay.style.position = "absolute"
    overlay.style.top = "32%"
    overlay.style.left = "50%"
    overlay.style.maxWidth = "calc(100vw - 48px)"
    overlay.style.opacity = "0"
    overlay.style.transform = "translate(-50%, -10px)"
    overlay.style.transition = "opacity 420ms ease, transform 420ms ease"
    overlay.style.willChange = "opacity, transform"
    overlay.style.color = "rgba(255, 242, 232, 0.96)"
    overlay.style.fontFamily = "Consolas, 'Courier New', monospace"
    overlay.style.zIndex = "9960"
    overlay.style.pointerEvents = "none"

    const panel = document.createElement("div")
    panel.style.padding = "9px 14px 10px"
    panel.style.background = "rgba(10, 12, 12, 0.22)"
    panel.style.border = "1px solid rgba(255, 140, 92, 0.14)"
    panel.style.boxShadow = "0 8px 18px rgba(0, 0, 0, 0.18)"
    panel.style.backdropFilter = "blur(4px)"
    panel.style.textAlign = "center"
    panel.style.borderRadius = "2px"

    const header = document.createElement("div")
    header.style.display = "flex"
    header.style.alignItems = "baseline"
    header.style.justifyContent = "center"
    header.style.flexWrap = "wrap"
    header.style.columnGap = "9px"
    header.style.rowGap = "2px"
    header.style.marginBottom = "4px"

    const title = document.createElement("span")
    title.style.fontSize = "13px"
    title.style.fontWeight = "700"
    title.style.lineHeight = "1.3"
    title.style.letterSpacing = "0.1em"
    title.style.textTransform = "uppercase"
    title.style.color = "rgba(255, 142, 96, 0.98)"
    title.style.textShadow = "0 0 8px rgba(255, 104, 68, 0.22)"
    title.textContent = "[CRITICAL]"

    const region = document.createElement("span")
    region.style.fontSize = "14px"
    region.style.fontWeight = "700"
    region.style.lineHeight = "1.3"
    region.style.letterSpacing = "0.07em"
    region.style.textTransform = "uppercase"
    region.style.color = "rgba(255, 244, 232, 0.96)"
    region.style.textShadow = "0 0 8px rgba(255, 176, 92, 0.08)"
    region.style.maxWidth = "100%"
    region.style.overflowWrap = "anywhere"

    const headline = document.createElement("div")
    headline.style.fontSize = "12px"
    headline.style.lineHeight = "1.45"
    headline.style.letterSpacing = "0.03em"
    headline.style.color = "rgba(255, 232, 216, 0.9)"
    headline.style.marginBottom = "6px"
    headline.style.whiteSpace = "pre-wrap"
    headline.style.overflowWrap = "anywhere"

    const details = document.createElement("div")
    details.style.display = "grid"
    details.style.gap = "3px"

    const createDetailLine = () => {
      const line = document.createElement("div")
      line.style.fontSize = "11px"
      line.style.lineHeight = "1.35"
      line.style.letterSpacing = "0.025em"
      line.style.color = "rgba(255, 220, 196, 0.72)"
      line.style.whiteSpace = "pre-wrap"
      line.style.overflowWrap = "anywhere"
      line.style.display = "none"

      return line
    }

    const detailLines = [
      createDetailLine(),
      createDetailLine(),
      createDetailLine()
    ]

    for (let i = 0; i < detailLines.length; i += 1) {
      details.appendChild(detailLines[i])
    }

    header.appendChild(title)
    header.appendChild(region)
    panel.appendChild(header)
    panel.appendChild(headline)
    panel.appendChild(details)
    overlay.appendChild(panel)
    container.appendChild(overlay)

    const alertOverlay = {
      root: overlay,
      fields: {
        title,
        region,
        headline,
        details: detailLines
      }
    }

    this.alertOverlay = alertOverlay
    this.syncAlertOverlayLayout()

    return alertOverlay
  }

  showAlertOverlay(detail) {
    if (!this.alertOverlay) {
      return
    }

    this.syncAlertOverlayLayout()
    this.alertOverlay.fields.title.textContent = "[CRITICAL]"
    this.alertOverlay.fields.region.textContent =
      detail?.region ?? "GLOBAL WATCH"
    this.alertOverlay.fields.headline.textContent =
      detail?.headline ??
      detail?.summary ??
      "Operational summary pending."
    const detailLines = Array.isArray(detail?.details)
      ? detail.details
          .filter((entry) => typeof entry === "string" && entry.trim())
          .slice(0, this.alertOverlay.fields.details.length)
      : []

    for (let i = 0; i < this.alertOverlay.fields.details.length; i += 1) {
      const line = this.alertOverlay.fields.details[i]
      const content = detailLines[i]

      if (content) {
        line.textContent = `• ${content}`
        line.style.display = "block"
      } else {
        line.textContent = ""
        line.style.display = "none"
      }
    }
    this.alertOverlay.root.style.transition =
      "opacity 420ms ease, transform 420ms ease"
    this.alertOverlay.root.style.opacity = "0"
    this.alertOverlay.root.style.transform = "translate(-50%, -10px)"
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (!this.alertOverlay) {
            return
          }

          this.alertOverlay.root.style.opacity = "1"
          this.alertOverlay.root.style.transform = "translate(-50%, 0)"
          this.viewer.scene.requestRender?.()
        })
      })
    } else {
      this.alertOverlay.root.style.opacity = "1"
      this.alertOverlay.root.style.transform = "translate(-50%, 0)"
    }
    this.viewer.scene.requestRender?.()
  }

  hideAlertOverlay() {
    if (!this.alertOverlay) {
      return
    }

    this.alertOverlay.root.style.transition =
      "opacity 300ms ease, transform 300ms ease"
    this.alertOverlay.root.style.opacity = "0"
    this.alertOverlay.root.style.transform = "translate(-50%, -10px)"
    this.viewer.scene.requestRender?.()
  }

  destroy() {
    this.destroyed = true

    if (this.stateInterval) {
      clearInterval(this.stateInterval)
      this.stateInterval = null
    }

    if (this.handleTick) {
      this.viewer.clock.onTick.removeEventListener(this.handleTick)
    }

    if (this.clickHandler) {
      this.clickHandler.destroy()
      this.clickHandler = null
    }

    if (this.handleCinematicFocus && typeof window !== "undefined") {
      window.removeEventListener(
        "meridian:cinematic-focus",
        this.handleCinematicFocus
      )
      this.handleCinematicFocus = null
    }

    if (this.handleAlertOverlay && typeof window !== "undefined") {
      window.removeEventListener(
        "meridian:alert-overlay",
        this.handleAlertOverlay
      )
      this.handleAlertOverlay = null
    }

    this.disable()
    this.intelFetchPromise = null
    this.alertOverlay?.root?.remove?.()
    this.panel?.root?.remove?.()
    this.menu?.root?.remove?.()
    this.alertOverlay = null
    this.panel = null
    this.menu = null
  }
}

export default ThreatLayerSystem
