const RISK_LEVELS = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL"
}

const DEBUG_ANALYZE_CLUSTER = false

const CATEGORY_RISK_BASE = {
  military: 26,
  cyber: 20,
  economic: 14,
  political: 12,
  natural: 18
}

const KEYWORD_RISK_WEIGHTS = {
  war: 24,
  attack: 20,
  strike: 18,
  missile: 18,
  explosion: 18,
  invasion: 24,
  cyberattack: 18,
  breach: 12,
  ransomware: 14,
  sanctions: 10,
  collapse: 12,
  crisis: 10,
  earthquake: 16,
  tsunami: 22,
  eruption: 16,
  evacuation: 10,
  emergency: 10,
  warning: 8,
  alert: 8
}

const CATEGORY_HEADLINES = {
  military: {
    low: "Conflict watch:",
    medium: "Conflict pressure:",
    high: "Conflict disruption:",
    critical: "Conflict escalation:"
  },
  cyber: {
    low: "Cyber watch:",
    medium: "Cyber disruption risk:",
    high: "Cyber disruption:",
    critical: "Critical cyber disruption:"
  },
  economic: {
    low: "Market watch:",
    medium: "Market stress:",
    high: "Market disruption:",
    critical: "Critical market stress:"
  },
  political: {
    low: "Political watch:",
    medium: "Political tension:",
    high: "Political instability:",
    critical: "Critical political instability:"
  },
  natural: {
    low: "Hazard watch:",
    medium: "Hazard alert:",
    high: "Hazard disruption:",
    critical: "Critical hazard conditions:"
  }
}

const INSIGHT_LIBRARY = {
  military: [
    "Routes can close around the conflict area.",
    "Fuel and shipping costs can rise quickly.",
    "Cargo movement can slow at ports and borders."
  ],
  economic: [
    "Indices can reprice quickly.",
    "Liquidity can tighten fast.",
    "Import costs can move higher."
  ],
  cyber: [
    "Payments and telecom can fail.",
    "Restoration can take longer than first reports suggest.",
    "Backup processes may be needed."
  ],
  political: [
    "Protests or curfews can slow transport.",
    "Sanctions or policy shifts can move markets.",
    "Border checks may tighten quickly."
  ],
  natural: [
    "Roads and utilities may fail near the impact zone.",
    "Closures can widen if damage spreads.",
    "Restoration may take time."
  ]
}

const ENERGY_MARKET_KEYWORDS = [
  "oil",
  "crude",
  "gas",
  "lng",
  "pipeline",
  "refinery",
  "shipping",
  "strait",
  "opec",
  "energy"
]

const ENERGY_REGION_KEYWORDS = [
  "middle east",
  "persian gulf",
  "gulf",
  "red sea",
  "black sea",
  "ukraine",
  "russia",
  "saudi",
  "iran",
  "iraq"
]

const MINIMUM_NATURAL_EARTHQUAKE_MAGNITUDE = 4.5

const NATURAL_EVENT_KEYWORDS = [
  {
    type: "tsunami",
    keywords: ["tsunami"]
  },
  {
    type: "wildfire",
    keywords: ["wildfire"]
  },
  {
    type: "flood",
    keywords: ["flood"]
  },
  {
    type: "hurricane",
    keywords: ["hurricane"]
  },
  {
    type: "cyclone",
    keywords: ["cyclone"]
  },
  {
    type: "tornado",
    keywords: ["tornado"]
  },
  {
    type: "storm",
    keywords: ["storm"]
  },
  {
    type: "eruption",
    keywords: ["eruption"]
  },
  {
    type: "volcano",
    keywords: ["volcano"]
  },
  {
    type: "landslide",
    keywords: ["landslide"]
  },
  {
    type: "aftershock",
    keywords: ["aftershock"]
  },
  {
    type: "earthquake",
    keywords: ["earthquake"]
  }
]

const NATURAL_IMPACT_KEYWORDS = [
  "tsunami",
  "wildfire",
  "flood",
  "hurricane",
  "cyclone",
  "tornado",
  "eruption",
  "volcano",
  "landslide",
  "evacuation",
  "emergency",
  "damage",
  "damaged",
  "destroyed",
  "fatal",
  "deaths",
  "killed",
  "injured",
  "injury",
  "closure",
  "closures",
  "outage",
  "outages",
  "disruption",
  "displaced"
]

const ALWAYS_DISPLAY_NATURAL_TYPES = new Set([
  "tsunami",
  "wildfire",
  "flood",
  "hurricane",
  "cyclone",
  "tornado",
  "eruption",
  "volcano",
  "landslide"
])

const SEVERE_NATURAL_EVENT_TYPES = new Set([
  "tsunami",
  "wildfire",
  "flood",
  "hurricane",
  "cyclone",
  "tornado",
  "storm",
  "eruption",
  "volcano",
  "landslide"
])

const MAGNITUDE_PATTERNS = [/\b(?:m|mw|ml|mb|magnitude)\s*([0-9]+(?:\.[0-9]+)?)/gi]

const STOP_WORDS = new Set([
  "about",
  "after",
  "around",
  "between",
  "cluster",
  "critical",
  "event",
  "from",
  "into",
  "near",
  "over",
  "reports",
  "signal",
  "signals",
  "source",
  "sources",
  "summary",
  "that",
  "their",
  "there",
  "these",
  "this",
  "through",
  "under",
  "watch",
  "with"
])

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function normalizeSources(cluster) {
  if (Array.isArray(cluster?.sources)) {
    return Array.from(
      new Set(cluster.sources.filter((source) => typeof source === "string" && source))
    )
  }

  if (typeof cluster?.source === "string" && cluster.source) {
    return [cluster.source]
  }

  return []
}

function getItems(cluster) {
  return Array.isArray(cluster?.items) ? cluster.items : []
}

function getTextParts(cluster) {
  const parts = []
  const items = getItems(cluster)

  if (typeof cluster?.title === "string") {
    parts.push(cluster.title)
  }

  if (typeof cluster?.description === "string") {
    parts.push(cluster.description)
  }

  for (let i = 0; i < items.length; i += 1) {
    if (typeof items[i]?.title === "string") {
      parts.push(items[i].title)
    }

    if (typeof items[i]?.description === "string") {
      parts.push(items[i].description)
    }
  }

  return parts
}

function getTextCorpus(cluster) {
  return getTextParts(cluster).join(" ").toLowerCase()
}

function extractMagnitudeFromText(text) {
  const normalizedText = String(text ?? "")
  let highestMagnitude = null

  for (let i = 0; i < MAGNITUDE_PATTERNS.length; i += 1) {
    const pattern = MAGNITUDE_PATTERNS[i]
    pattern.lastIndex = 0

    let match = pattern.exec(normalizedText)
    while (match) {
      const magnitude = Number.parseFloat(match[1])

      if (Number.isFinite(magnitude)) {
        highestMagnitude =
          highestMagnitude === null ? magnitude : Math.max(highestMagnitude, magnitude)
      }

      match = pattern.exec(normalizedText)
    }
  }

  return highestMagnitude === null ? null : Number(highestMagnitude.toFixed(1))
}

function getNaturalMagnitude(cluster) {
  const textParts = getTextParts(cluster)
  let highestMagnitude = null

  for (let i = 0; i < textParts.length; i += 1) {
    const magnitude = extractMagnitudeFromText(textParts[i])

    if (magnitude !== null) {
      highestMagnitude =
        highestMagnitude === null ? magnitude : Math.max(highestMagnitude, magnitude)
    }
  }

  return highestMagnitude
}

function tokenizeText(text) {
  return String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter(
      (token) =>
        token.length >= 4 &&
        !STOP_WORDS.has(token) &&
        !/^\d+$/.test(token)
    )
}

function getKeywordRiskBoost(textCorpus) {
  let score = 0
  const weightedKeywords = Object.entries(KEYWORD_RISK_WEIGHTS)

  for (let i = 0; i < weightedKeywords.length; i += 1) {
    const [keyword, weight] = weightedKeywords[i]
    if (textCorpus.includes(keyword)) {
      score += weight
    }
  }

  return clamp(score, 0, 45)
}

function getRiskLevel(riskScore) {
  if (riskScore >= 72) {
    return RISK_LEVELS.CRITICAL
  }

  if (riskScore >= 50) {
    return RISK_LEVELS.HIGH
  }

  if (riskScore >= 28) {
    return RISK_LEVELS.MEDIUM
  }

  return RISK_LEVELS.LOW
}

function getNaturalEventType(textCorpus, magnitude) {
  for (let i = 0; i < NATURAL_EVENT_KEYWORDS.length; i += 1) {
    if (includesAnyKeyword(textCorpus, NATURAL_EVENT_KEYWORDS[i].keywords)) {
      return NATURAL_EVENT_KEYWORDS[i].type
    }
  }

  if (magnitude !== null) {
    return "earthquake"
  }

  return "natural"
}

function getEarthquakeMagnitudeLabel(magnitude) {
  if (magnitude >= 6.5) {
    return "major"
  }

  if (magnitude >= 5.5) {
    return "strong"
  }

  return "moderate"
}

function buildNaturalMagnitudeDetail(eventType, magnitude) {
  if (eventType === "earthquake" || eventType === "aftershock") {
    if (magnitude === null) {
      return "Earthquake magnitude is still being confirmed."
    }

    return `Magnitude ${magnitude.toFixed(1)} ${eventType}, classified as ${getEarthquakeMagnitudeLabel(
      magnitude
    )}.`
  }

  switch (eventType) {
    case "tsunami":
      return "Tsunami conditions may affect exposed coastal areas."
    case "wildfire":
      return "Wildfire activity is active in the affected area."
    case "flood":
      return "Flooding is affecting low-lying or exposed areas."
    case "hurricane":
    case "cyclone":
      return "A major coastal weather system is affecting the region."
    case "tornado":
      return "A severe localized wind event has been reported."
    case "storm":
      return "Severe weather is affecting the local area."
    case "eruption":
    case "volcano":
      return "Volcanic activity has been reported near the area."
    case "landslide":
      return "Ground movement has been reported in the affected area."
    default:
      return "Natural hazard activity has been reported."
  }
}

function buildNaturalImpactText(eventType, magnitude) {
  switch (eventType) {
    case "tsunami":
      return "Coastal flooding and transport disruption are possible near the shoreline."
    case "wildfire":
      return "Smoke, fire spread, and road closures may affect nearby communities."
    case "flood":
      return "Flooding may disrupt roads, homes, and local services."
    case "hurricane":
    case "cyclone":
    case "storm":
      return "Strong winds and heavy rain may disrupt power and travel."
    case "tornado":
      return "Localized building damage and power outages are possible."
    case "eruption":
    case "volcano":
      return "Ash, lava, or flight disruption may affect nearby areas."
    case "landslide":
      return "Road access and nearby communities may be disrupted."
    case "aftershock":
      return magnitude !== null && magnitude >= 5.5
        ? "More shaking may disrupt damage checks and nearby services."
        : "Further localized shaking is possible near the affected area."
    case "earthquake":
    default:
      if (magnitude !== null && magnitude >= 6.5) {
        return "Serious local damage and transport disruption are possible near the epicenter."
      }

      if (magnitude !== null && magnitude >= 5.5) {
        return "Shaking may disrupt roads, power, and nearby services."
      }

      return "Shaking may be felt near the epicenter, with limited wider disruption expected."
  }
}

function buildNaturalUserImpact(eventType, magnitude, textCorpus, region) {
  const normalizedRegion = String(region ?? "").toLowerCase()
  const hasEnergySignal =
    includesAnyKeyword(textCorpus, ENERGY_MARKET_KEYWORDS) ||
    includesAnyKeyword(normalizedRegion, ENERGY_REGION_KEYWORDS)

  if (
    hasEnergySignal &&
    (eventType === "tsunami" ||
      eventType === "hurricane" ||
      eventType === "cyclone" ||
      eventType === "eruption" ||
      eventType === "volcano" ||
      (magnitude !== null && magnitude >= 6))
  ) {
    return "Oil may react if ports or refineries are hit; expect outages and transport delays nearby."
  }

  if (magnitude !== null && magnitude < 5.5) {
    return "No broad market reaction expected; disruption should stay local."
  }

  return "Expect local transport or utility disruption; broader market impact looks limited."
}

function buildNaturalRiskScore(
  eventType,
  magnitude,
  hasImpactSignal,
  reinforcementCount,
  sourceCount
) {
  let baseScore = 24

  switch (eventType) {
    case "tsunami":
      baseScore = 82
      break
    case "eruption":
    case "volcano":
    case "hurricane":
    case "cyclone":
    case "tornado":
      baseScore = 62
      break
    case "wildfire":
    case "flood":
    case "storm":
    case "landslide":
      baseScore = 50
      break
    case "aftershock":
    case "earthquake":
      if (magnitude !== null && magnitude >= 6.5) {
        baseScore = 78
      } else if (magnitude !== null && magnitude >= 5.5) {
        baseScore = 58
      } else {
        baseScore = 36
      }
      break
    default:
      baseScore = hasImpactSignal ? 44 : 24
      break
  }

  return clamp(
    baseScore +
      (hasImpactSignal ? 8 : 0) +
      clamp(reinforcementCount * 4, 0, 16) +
      (sourceCount > 1 ? clamp((sourceCount - 1) * 4, 0, 12) : 0),
    0,
    100
  )
}

function buildNaturalAnalysis(cluster, textCorpus, reinforcementCount, sourceCount) {
  const magnitude = getNaturalMagnitude(cluster)
  const eventType = getNaturalEventType(textCorpus, magnitude)
  const hasImpactSignal = includesAnyKeyword(textCorpus, NATURAL_IMPACT_KEYWORDS)
  const isEarthquakeEvent = eventType === "earthquake" || eventType === "aftershock"
  const shouldDisplay =
    magnitude !== null && magnitude < MINIMUM_NATURAL_EARTHQUAKE_MAGNITUDE
      ? false
      : isEarthquakeEvent
        ? magnitude !== null
          ? magnitude >= MINIMUM_NATURAL_EARTHQUAKE_MAGNITUDE
          : hasImpactSignal
        : ALWAYS_DISPLAY_NATURAL_TYPES.has(eventType) || hasImpactSignal

  return {
    eventType,
    magnitude,
    shouldDisplay,
    magnitudeDetail: buildNaturalMagnitudeDetail(eventType, magnitude),
    impactText: buildNaturalImpactText(eventType, magnitude),
    userImpact: buildNaturalUserImpact(eventType, magnitude, textCorpus, cluster?.region),
    riskScore: shouldDisplay
      ? buildNaturalRiskScore(
          eventType,
          magnitude,
          hasImpactSignal,
          reinforcementCount,
          sourceCount
        )
      : 0
  }
}

function getConsistencyScore(items) {
  if (!Array.isArray(items) || items.length <= 1) {
    return 0.45
  }

  const tokenFrequency = new Map()

  for (let i = 0; i < items.length; i += 1) {
    const tokens = new Set(
      tokenizeText(`${items[i]?.title ?? ""} ${items[i]?.description ?? ""}`)
    )

    tokens.forEach((token) => {
      tokenFrequency.set(token, (tokenFrequency.get(token) ?? 0) + 1)
    })
  }

  const consistencyThreshold = Math.ceil(items.length / 2)
  let consistentTokenCount = 0

  tokenFrequency.forEach((count) => {
    if (count >= consistencyThreshold) {
      consistentTokenCount += 1
    }
  })

  return clamp(consistentTokenCount / 4, 0, 1)
}

function buildNaturalHeadline(cluster, naturalAnalysis) {
  const region = cluster?.region ?? "GLOBAL WATCH"
  const magnitudeText =
    naturalAnalysis?.magnitude !== null ? naturalAnalysis.magnitude.toFixed(1) : null

  switch (naturalAnalysis?.eventType) {
    case "tsunami":
      return `Tsunami risk reported in ${region}`
    case "wildfire":
      return `Wildfire disruption reported in ${region}`
    case "flood":
      return `Flood disruption reported in ${region}`
    case "hurricane":
    case "cyclone":
      return `Severe coastal storm reported in ${region}`
    case "tornado":
      return `Tornado damage risk reported in ${region}`
    case "storm":
      return `Severe storm reported in ${region}`
    case "eruption":
    case "volcano":
      return `Volcanic activity reported in ${region}`
    case "landslide":
      return `Landslide disruption reported in ${region}`
    case "aftershock":
      return magnitudeText
        ? `Magnitude ${magnitudeText} aftershock reported in ${region}`
        : `Aftershock activity reported in ${region}`
    case "earthquake":
    default:
      return magnitudeText
        ? `Magnitude ${magnitudeText} earthquake reported in ${region}`
        : `Earthquake activity reported in ${region}`
  }
}

function buildHeadline(cluster, category, riskLevel, textCorpus, naturalAnalysis) {
  const region = cluster?.region ?? "GLOBAL WATCH"
  const categoryHeadlines = CATEGORY_HEADLINES[category] ?? CATEGORY_HEADLINES.political
  const riskKey = riskLevel.toLowerCase()

  if (category === "natural" && naturalAnalysis) {
    return buildNaturalHeadline(cluster, naturalAnalysis)
  }

  if (
    category === "military" &&
    includesAnyKeyword(textCorpus, ["missile", "strike", "attack", "drone", "artillery"])
  ) {
    return `Conflict escalation: ${region}`
  }

  if (category === "military" && textCorpus.includes("explosion")) {
    return `Explosive incident: ${region}`
  }

  if (category === "military" && textCorpus.includes("war")) {
    return `Conflict escalation: ${region}`
  }

  if (category === "cyber" && textCorpus.includes("breach")) {
    return `Cyber breach: ${region}`
  }

  if (category === "economic" && includesAnyKeyword(textCorpus, ["inflation", "tariff", "bank", "trade"])) {
    return `Market stress: ${region}`
  }

  if (category === "political" && includesAnyKeyword(textCorpus, ["protest", "curfew", "sanctions", "election"])) {
    return `Political instability: ${region}`
  }

  if (category === "natural" && textCorpus.includes("earthquake")) {
    return `Earthquake impact: ${region}`
  }

  return `${categoryHeadlines[riskKey] ?? categoryHeadlines.low} ${region}`
}

function getFallbackHeadline(cluster, category, riskLevel, textCorpus, naturalAnalysis) {
  return buildHeadline(cluster, category, riskLevel, textCorpus, naturalAnalysis)
}

function buildNaturalDetails(naturalAnalysis, reinforcementCount, sourceCount, confidence) {
  const details = [naturalAnalysis?.magnitudeDetail, naturalAnalysis?.impactText]
    .filter((detail) => typeof detail === "string" && detail.trim())
    .map((detail) => detail.trim())

  if (reinforcementCount >= 3) {
    details.push("Multiple reports match the same location and timing.")
  }

  if (sourceCount > 1) {
    details.push("Separate sources place the event in the same area and time window.")
  }

  if (confidence < 0.55) {
    details.push("Damage reports are still incomplete.")
  }

  return compactSignalLines(details, 3)
}

function buildDetails(
  category,
  textCorpus,
  reinforcementCount,
  sourceCount,
  riskLevel,
  confidence,
  naturalAnalysis
) {
  if (category === "natural" && naturalAnalysis) {
    return buildNaturalDetails(naturalAnalysis, reinforcementCount, sourceCount, confidence)
  }

  const details = []
  const categoryDetails = INSIGHT_LIBRARY[category] ?? INSIGHT_LIBRARY.political

  for (let i = 0; i < categoryDetails.length && details.length < 2; i += 1) {
    details.push(categoryDetails[i])
  }

  if (
    textCorpus.includes("attack") ||
    textCorpus.includes("war") ||
    textCorpus.includes("explosion")
  ) {
    details.push(
      category === "military"
        ? "Active strikes can disrupt roads, airspace, ports, or border crossings."
        : buildRiskConsequence(category, riskLevel, textCorpus)
    )
  }

  if (reinforcementCount >= 3) {
    details.push("Multiple reports point to the same event pattern.")
  }

  if (sourceCount > 1) {
    details.push("Separate sources report the same event pattern.")
  }

  if (riskLevel === RISK_LEVELS.CRITICAL) {
    details.push(buildRiskConsequence(category, riskLevel, textCorpus))
  } else if (riskLevel === RISK_LEVELS.HIGH) {
    details.push(buildRiskConsequence(category, riskLevel, textCorpus))
  }

  if (confidence < 0.55) {
    details.push("Early reporting is still incomplete.")
  }

  return compactSignalLines(details, 3)
}

function includesAnyKeyword(text, keywords) {
  for (let i = 0; i < keywords.length; i += 1) {
    if (text.includes(keywords[i])) {
      return true
    }
  }

  return false
}

function getSignalTheme(line) {
  const normalizedLine = String(line ?? "").trim().toLowerCase()

  if (!normalizedLine) {
    return ""
  }

  if (includesAnyKeyword(normalizedLine, ["gold", "safe-haven"])) {
    return "gold"
  }

  if (includesAnyKeyword(normalizedLine, ["oil", "shipping", "refinery", "export", "fuel"])) {
    return "oil"
  }

  if (includesAnyKeyword(normalizedLine, ["equities", "indices", "risk sentiment", "volatility"])) {
    return "risk"
  }

  if (
    includesAnyKeyword(normalizedLine, ["roads", "route", "port", "airspace", "border", "checkpoint"])
  ) {
    return "movement"
  }

  if (includesAnyKeyword(normalizedLine, ["power", "utility", "outage"])) {
    return "utilities"
  }

  if (includesAnyKeyword(normalizedLine, ["payments", "telecom", "communications", "digital"])) {
    return "digital"
  }

  if (includesAnyKeyword(normalizedLine, ["price", "liquidity", "credit", "cash", "budget"])) {
    return "financial"
  }

  if (
    includesAnyKeyword(normalizedLine, ["multiple reports", "separate sources", "same area", "same event pattern"])
  ) {
    return "confirmation"
  }

  if (includesAnyKeyword(normalizedLine, ["incomplete", "confirmed", "damage reports"])) {
    return "uncertainty"
  }

  return normalizedLine
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/g)
    .slice(0, 3)
    .join("-")
}

function compactSignalLines(lines, limit = 3) {
  const compactedLines = []
  const seenThemes = new Set()

  for (let i = 0; i < lines.length; i += 1) {
    const candidateLine = String(lines[i] ?? "").trim()

    if (!candidateLine) {
      continue
    }

    const theme = getSignalTheme(candidateLine) || candidateLine.toLowerCase()
    if (seenThemes.has(theme)) {
      continue
    }

    seenThemes.add(theme)
    compactedLines.push(candidateLine)

    if (compactedLines.length >= limit) {
      break
    }
  }

  return compactedLines
}

function normalizeDirectionalSignal(value) {
  const normalizedValue = String(value ?? "").trim().toLowerCase()

  if (
    normalizedValue === "bullish" ||
    normalizedValue === "bearish" ||
    normalizedValue === "neutral"
  ) {
    return normalizedValue
  }

  return "neutral"
}

function createMarketImpact(assets, bias, reasoning, riskSentiment = "neutral", insights = []) {
  return {
    assets: Array.isArray(assets)
      ? Array.from(
          new Set(
            assets.filter((asset) => typeof asset === "string" && asset.trim())
          )
        ).slice(0, 4)
      : [],
    bias: normalizeDirectionalSignal(bias),
    riskSentiment: normalizeDirectionalSignal(riskSentiment),
    reasoning: String(reasoning ?? "").trim(),
    insights: compactSignalLines(Array.isArray(insights) ? insights : [], 3)
  }
}

function createSurvivalImpact(level, type, advice, implication = "") {
  return {
    level:
      level === "LOW" || level === "MEDIUM" || level === "HIGH"
        ? level
        : "LOW",
    type: Array.isArray(type)
      ? Array.from(
          new Set(type.filter((entry) => typeof entry === "string" && entry.trim()))
        ).slice(0, 4)
      : [],
    advice: String(advice ?? "").trim(),
    implication: String(implication ?? "").trim()
  }
}

function isElevatedRisk(riskLevel) {
  return riskLevel === RISK_LEVELS.HIGH || riskLevel === RISK_LEVELS.CRITICAL
}

function isSevereNaturalEvent(naturalAnalysis, riskLevel) {
  if (!naturalAnalysis?.shouldDisplay) {
    return false
  }

  if (naturalAnalysis?.magnitude !== null) {
    return naturalAnalysis.magnitude >= 6
  }

  return (
    riskLevel === RISK_LEVELS.CRITICAL ||
    (isElevatedRisk(riskLevel) &&
      SEVERE_NATURAL_EVENT_TYPES.has(naturalAnalysis?.eventType))
  )
}

function buildRiskConsequence(category, riskLevel, textCorpus) {
  if (category === "military") {
    return includesAnyKeyword(textCorpus, ENERGY_MARKET_KEYWORDS)
      ? "Further fighting can disrupt exports, refineries, or shipping routes."
      : "Further strikes can disrupt roads, airspace, or border crossings."
  }

  if (category === "economic") {
    return "Volatility can spread into credit, rates, and consumer prices."
  }

  if (category === "cyber") {
    return "Outages can spill into payments, communications, and logistics."
  }

  if (category === "political") {
    return isElevatedRisk(riskLevel)
      ? "Protests, sanctions, or curfews can disrupt trade and transport quickly."
      : "Political friction can still slow crossings, business hours, or local transport."
  }

  return "Consequences remain localized for now."
}

function buildMarketImpact(category, textCorpus, region, naturalAnalysis, riskLevel) {
  const normalizedRegion = String(region ?? "").toLowerCase()
  const hasEnergySignal =
    includesAnyKeyword(textCorpus, ENERGY_MARKET_KEYWORDS) ||
    includesAnyKeyword(normalizedRegion, ENERGY_REGION_KEYWORDS)

  if (category === "military" || category === "political") {
    const militaryAssets = ["gold", "oil"]
    const militaryInsights = hasEnergySignal
      ? [
          "Gold up (safe-haven demand)",
          "Oil up (shipping and supply risk)",
          "Risk sentiment down (equities weak)"
        ]
      : [
          "Gold up (safe-haven demand)",
          "Oil up (conflict premium)",
          "Risk sentiment down (equities weak)"
        ]

    if (category === "military") {
      return createMarketImpact(
        militaryAssets,
        "bullish",
        hasEnergySignal
          ? "Active conflict drives risk-off flows into gold, supports oil on supply risk, and weakens equities."
          : "Active conflict drives risk-off flows into gold, supports oil, and weakens equities.",
        "bearish",
        militaryInsights
      )
    }

    return createMarketImpact(
      ["gold", "oil"],
      "bullish",
      hasEnergySignal
        ? "Geopolitical stress lifts safe havens and adds an energy premium."
        : "Geopolitical stress supports safe havens and pressures risk assets.",
      "bearish",
      [
        "Gold up (headline hedge)",
        hasEnergySignal
          ? "Oil up (regional risk premium)"
          : "Risk sentiment down (equities cautious)"
      ]
    )
  }

  if (category === "economic") {
    return createMarketImpact(
      ["indices"],
      "bearish",
      "Growth and liquidity stress can pressure broad risk assets and widen spreads.",
      "bearish",
      [
        "Indices down (growth repricing)",
        "Risk sentiment down (liquidity stress)",
        "Volatility up (credit and rates)"
      ]
    )
  }

  if (category === "natural") {
    if (naturalAnalysis?.magnitude !== null && naturalAnalysis.magnitude < 5.5) {
      return createMarketImpact(
        [],
        "neutral",
        "Low-magnitude natural activity is unlikely to move broad markets.",
        "neutral",
        ["Broad market flat (localized disruption)"]
      )
    }

    if (
      naturalAnalysis?.userImpact?.includes("Oil") ||
      (hasEnergySignal && isSevereNaturalEvent(naturalAnalysis, riskLevel))
    ) {
      return createMarketImpact(
        ["oil"],
        "bullish",
        "Severe disruption may affect energy supply, ports, or shipping routes.",
        "bearish",
        [
          "Oil up (port or refinery risk)",
          "Risk sentiment down (infrastructure damage)"
        ]
      )
    }

    return createMarketImpact(
      [],
      "neutral",
      naturalAnalysis?.shouldDisplay === false
        ? "Low-impact natural activity is not expected to move markets."
        : "Localized disruption is unlikely to shift broad markets.",
      "neutral",
      ["Broad market flat (localized disruption)"]
    )
  }

  if (category === "cyber") {
    return createMarketImpact(
      isElevatedRisk(riskLevel) ? ["indices"] : [],
      isElevatedRisk(riskLevel) ? "bearish" : "neutral",
      isElevatedRisk(riskLevel)
        ? "Operational outages can pressure risk assets and disrupt payments or logistics."
        : "Contained cyber incidents usually stay local to the affected operators.",
      isElevatedRisk(riskLevel) ? "bearish" : "neutral",
      isElevatedRisk(riskLevel)
        ? [
            "Risk sentiment down (payment and logistics risk)",
            "Indices down (operational outages)"
          ]
        : ["Broad market flat (contained outage)"]
    )
  }

  if (hasEnergySignal) {
    return createMarketImpact(
      ["oil"],
      "bullish",
      "Regional stress may tighten energy supply expectations.",
      "bearish",
      [
        "Oil up (transport bottlenecks)",
        "Risk sentiment down (trade disruption)"
      ]
    )
  }

  return createMarketImpact(
    [],
    "neutral",
    "No clear cross-asset move stands out yet.",
    "neutral",
    ["Broad market flat (no clear cross-asset move)"]
  )
}

function buildSurvivalImpact(category, riskLevel, naturalAnalysis) {
  if (category === "military") {
    return createSurvivalImpact(
      isElevatedRisk(riskLevel) ? "HIGH" : "MEDIUM",
      ["geopolitical", "supply chain"],
      isElevatedRisk(riskLevel)
        ? "Avoid non-essential movement near the conflict zone."
        : "Check routes before moving people or cargo.",
      isElevatedRisk(riskLevel)
        ? "Route closures and fuel delays likely."
        : "Checkpoint delays and local delivery disruption likely."
    )
  }

  if (category === "economic") {
    return createSurvivalImpact(
      isElevatedRisk(riskLevel) ? "MEDIUM" : "LOW",
      ["financial"],
      isElevatedRisk(riskLevel)
        ? "Hold extra liquidity and cut discretionary risk."
        : "Keep a small cash buffer.",
      isElevatedRisk(riskLevel)
        ? "Price spikes and tighter credit likely."
        : "Budget pressure and price swings possible."
    )
  }

  if (category === "natural") {
    if (isSevereNaturalEvent(naturalAnalysis, riskLevel)) {
      return createSurvivalImpact(
        riskLevel === RISK_LEVELS.CRITICAL ||
          naturalAnalysis?.magnitude >= 6.5
          ? "HIGH"
          : "MEDIUM",
        ["environmental", "infrastructure"],
        "Track evacuation, road, and utility alerts.",
        "Outages and road closures likely."
      )
    }

    return createSurvivalImpact(
      "LOW",
      [],
      "Track local alerts only.",
      "Localized disruption only."
    )
  }

  if (category === "cyber") {
    return createSurvivalImpact(
      isElevatedRisk(riskLevel) ? "MEDIUM" : "LOW",
      ["digital"],
      isElevatedRisk(riskLevel)
        ? "Use backup connectivity and payment options."
        : "Keep backup payment access ready.",
      isElevatedRisk(riskLevel)
        ? "Payment or telecom outages likely."
        : "Local service disruption possible."
    )
  }

  return createSurvivalImpact(
    isElevatedRisk(riskLevel) ? "MEDIUM" : "LOW",
    ["civil"],
    isElevatedRisk(riskLevel)
      ? "Avoid protest routes and verify closures."
      : "Check transport status before travel.",
    isElevatedRisk(riskLevel)
      ? "Curfews or border delays likely."
      : "Localized protest disruption possible."
  )
}

function buildAction(category, riskLevel, textCorpus, naturalAnalysis, region) {
  const normalizedRegion = String(region ?? "").toLowerCase()
  const hasEnergySignal =
    includesAnyKeyword(textCorpus, ENERGY_MARKET_KEYWORDS) ||
    includesAnyKeyword(normalizedRegion, ENERGY_REGION_KEYWORDS)

  if (category === "military") {
    return compactSignalLines(
      [
        "Watch gold for safe-haven strength.",
        hasEnergySignal
          ? "Expect volatility in oil and shipping."
          : "Expect volatility in oil on conflict headlines.",
        "Reduce risk exposure to equities."
      ],
      3
    )
  }

  if (category === "economic") {
    return compactSignalLines(
      [
        "Reduce broad equity risk.",
        "Hold extra liquidity.",
        "Watch credit and rates."
      ],
      3
    )
  }

  if (category === "cyber") {
    return compactSignalLines(
      isElevatedRisk(riskLevel)
        ? [
            "Prepare backup payments and connectivity.",
            "Reduce exposure to affected operators.",
            "Watch for spillover into logistics."
          ]
        : [
            "Track outage scope.",
            "Keep backup payment access ready."
          ],
      3
    )
  }

  if (category === "political") {
    return compactSignalLines(
      [
        "Watch gold if unrest widens.",
        hasEnergySignal
          ? "Expect volatility in oil if regional risk widens."
          : "Reduce risk exposure on escalation headlines.",
        "Check border and transport status."
      ],
      3
    )
  }

  if (category === "natural") {
    return compactSignalLines(
      isSevereNaturalEvent(naturalAnalysis, riskLevel)
        ? [
            naturalAnalysis?.userImpact?.includes("Oil")
              ? "Expect volatility in oil if ports or refineries close."
              : "No broad trade setup until damage is clearer.",
            "Avoid travel near damaged routes.",
            "Track utility and evacuation alerts."
          ]
        : [
            "No broad trade setup yet.",
            "Track local road and utility updates."
          ],
      3
    )
  }

  return compactSignalLines(
    [
      "Track transport status.",
      "Reduce risk if disruption spreads."
    ],
    3
  )
}

function buildOutlook(category, riskLevel, naturalAnalysis) {
  if (category === "military") {
    return compactSignalLines(
      [
        "Continued localized escalation likely.",
        "Risk remains elevated in region.",
        "Monitor for expansion into adjacent areas."
      ],
      3
    )
  }

  if (category === "economic") {
    return compactSignalLines(
      [
        "Volatility likely to stay elevated in the near term.",
        isElevatedRisk(riskLevel)
          ? "Risk assets may remain under pressure."
          : "Markets may stay choppy until pricing stabilizes.",
        "Monitor rates, credit, and liquidity signals."
      ],
      3
    )
  }

  if (category === "cyber") {
    return compactSignalLines(
      [
        "Service disruption can persist beyond initial reports.",
        isElevatedRisk(riskLevel)
          ? "Secondary outages remain possible."
          : "Containment may keep the impact localized.",
        "Monitor payments, telecom, and logistics spillover."
      ],
      3
    )
  }

  if (category === "political") {
    return compactSignalLines(
      [
        "Tension likely to remain elevated in the near term.",
        isElevatedRisk(riskLevel)
          ? "Transport or border restrictions can widen quickly."
          : "Localized disruption may continue around flashpoints.",
        "Monitor for protest growth or policy escalation."
      ],
      3
    )
  }

  if (category === "natural") {
    return compactSignalLines(
      isSevereNaturalEvent(naturalAnalysis, riskLevel)
        ? [
            "Disruption likely while damage assessments continue.",
            "Risk remains elevated near the impact zone.",
            "Monitor for wider utility and transport outages."
          ]
        : [
            "Localized disruption likely to remain contained.",
            "Broad market effects remain unlikely.",
            "Monitor local alerts for any deterioration."
          ],
      3
    )
  }

  return compactSignalLines(
    [
      "Near-term conditions remain fluid.",
      "Localized disruption may persist.",
      "Monitor for broader spillover."
    ],
    3
  )
}

function buildTimeframe(category, riskLevel, naturalAnalysis) {
  if (category === "economic") {
    return "Macro"
  }

  if (category === "military" || category === "cyber") {
    return isElevatedRisk(riskLevel) ? "Intraday" : "Short-term"
  }

  if (category === "political") {
    return "Short-term"
  }

  if (category === "natural") {
    return isSevereNaturalEvent(naturalAnalysis, riskLevel) ? "Short-term" : "Intraday"
  }

  return "Short-term"
}

function buildUserImpact(category, riskLevel, naturalAnalysis) {
  if (category === "military") {
    return isElevatedRisk(riskLevel)
      ? "Risk-off bias favors gold and oil; expect route closures, fuel delays, and tighter security."
      : "Conflict headlines can hit equities fast; expect checkpoint and delivery delays."
  }

  if (category === "economic") {
    return isElevatedRisk(riskLevel)
      ? "Indices can stay weak; expect price swings, tighter credit, and cash pressure."
      : "Expect choppy risk assets and uneven prices."
  }

  if (category === "cyber") {
    return isElevatedRisk(riskLevel)
      ? "Payment or telecom outages can disrupt trading and daily operations."
      : "Localized digital disruption possible; wider market effects look limited."
  }

  if (category === "political") {
    return isElevatedRisk(riskLevel)
      ? "Escalation can lift gold and oil; expect protest, border, or transport disruption."
      : "Political friction can move markets quickly and disrupt local transport."
  }

  if (category === "natural") {
    return naturalAnalysis?.userImpact ?? "Localized disruption only"
  }

  return isElevatedRisk(riskLevel)
    ? "Local activity may disrupt transport and public services."
    : "Localized disruption may affect transport or services nearby."
}

export async function analyzeCluster(cluster) {
  if (DEBUG_ANALYZE_CLUSTER) {
    console.log("NEW ANALYZE CLUSTER RUNNING", {
      category: cluster?.category ?? "political",
      region: cluster?.region ?? "GLOBAL WATCH"
    })
  }

  const category = cluster?.category ?? "political"
  const sources = normalizeSources(cluster)
  const items = getItems(cluster)
  const reinforcementCount = clamp(
    Number(cluster?.reinforcementCount ?? items.length ?? 0) || 0,
    0,
    20
  )
  const textCorpus = getTextCorpus(cluster)
  const naturalAnalysis =
    category === "natural"
      ? buildNaturalAnalysis(cluster, textCorpus, reinforcementCount, sources.length)
      : null
  const categoryRiskBase = CATEGORY_RISK_BASE[category] ?? CATEGORY_RISK_BASE.political
  const keywordRiskBoost = getKeywordRiskBoost(textCorpus)
  const reinforcementRiskBoost = clamp(reinforcementCount * 6, 0, 28)
  const sourceRiskBoost = sources.length > 1 ? clamp((sources.length - 1) * 4, 0, 12) : 0
  const riskScore =
    category === "natural" && naturalAnalysis
      ? naturalAnalysis.riskScore
      : clamp(
          categoryRiskBase +
            keywordRiskBoost +
            reinforcementRiskBoost +
            sourceRiskBoost,
          0,
          100
        )
  const riskLevel = getRiskLevel(riskScore)
  const fallbackHeadline = getFallbackHeadline(
    cluster,
    category,
    riskLevel,
    textCorpus,
    naturalAnalysis
  )
  const consistencyScore = getConsistencyScore(items)
  const confidence = Number(
    clamp(
      0.32 +
        Math.min(sources.length, 4) * 0.13 +
        Math.min(reinforcementCount, 5) * 0.05 +
        consistencyScore * 0.18,
      0,
      1
    ).toFixed(2)
  )
  const details = buildDetails(
    category,
    textCorpus,
    reinforcementCount,
    sources.length,
    riskLevel,
    confidence,
    naturalAnalysis
  )
  const suggestedFocus =
    naturalAnalysis?.shouldDisplay === false
      ? false
      : riskLevel === RISK_LEVELS.CRITICAL ||
        (riskLevel === RISK_LEVELS.HIGH && confidence >= 0.65) ||
        (riskLevel === RISK_LEVELS.MEDIUM && confidence >= 0.8 && reinforcementCount >= 3)
  const marketImpact = buildMarketImpact(
    category,
    textCorpus,
    cluster?.region,
    naturalAnalysis,
    riskLevel
  )
  const survivalImpact = buildSurvivalImpact(category, riskLevel, naturalAnalysis)
  const action = buildAction(
    category,
    riskLevel,
    textCorpus,
    naturalAnalysis,
    cluster?.region
  )
  const outlook = buildOutlook(category, riskLevel, naturalAnalysis)
  const timeframe = buildTimeframe(category, riskLevel, naturalAnalysis)
  const userImpact = buildUserImpact(category, riskLevel, naturalAnalysis)

  if (DEBUG_ANALYZE_CLUSTER) {
    console.log("[Sentinel] analyzeCluster impacts", {
      category,
      region: cluster?.region ?? "GLOBAL WATCH",
      riskLevel,
      marketImpact,
      survivalImpact
    })
  }

  return {
    headline: fallbackHeadline,
    details,
    riskLevel,
    confidence,
    suggestedFocus,
    marketImpact,
    survivalImpact,
    action,
    outlook,
    timeframe,
    userImpact,
    shouldDisplay: naturalAnalysis?.shouldDisplay !== false
  }
}

export default analyzeCluster
