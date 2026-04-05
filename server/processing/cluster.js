import { analyzeCluster } from "../brain/analyzeCluster.js"

const EVENT_TYPE_KEYWORDS = {
  strike: [
    "strike",
    "attack",
    "airstrike",
    "missile",
    "explosion",
    "blast",
    "drone",
    "artillery",
    "war",
    "invasion"
  ],
  cyber: [
    "cyber",
    "hack",
    "hacker",
    "breach",
    "malware",
    "ransomware",
    "ddos",
    "data leak",
    "outage"
  ],
  economic: [
    "market",
    "markets",
    "trade",
    "tariff",
    "inflation",
    "economy",
    "economic",
    "bank",
    "stocks",
    "oil",
    "gas"
  ],
  political: [
    "election",
    "parliament",
    "government",
    "policy",
    "minister",
    "president",
    "protest",
    "ceasefire",
    "summit",
    "diplomatic"
  ],
  natural: [
    "earthquake",
    "tsunami",
    "wildfire",
    "storm",
    "flood",
    "hurricane",
    "eruption",
    "volcano",
    "evacuation",
    "aftershock"
  ]
}

const EVENT_SEVERITY_WEIGHTS = {
  strike: 24,
  cyber: 18,
  economic: 14,
  political: 12,
  natural: 20
}

const EVENT_CATEGORY_MAP = {
  strike: "military",
  cyber: "cyber",
  economic: "economic",
  political: "political",
  natural: "natural"
}

function clampScore(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)))
}

function normalizeKeyPart(value, fallback) {
  const normalized = String(value ?? fallback)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

  return normalized || fallback
}

function getLatestTimestamp(left, right) {
  const leftTime = new Date(left ?? 0).getTime()
  const rightTime = new Date(right ?? 0).getTime()

  if (!Number.isFinite(leftTime)) {
    return right
  }

  if (!Number.isFinite(rightTime)) {
    return left
  }

  return rightTime > leftTime ? right : left
}

function countMatches(text, keywords) {
  let matches = 0

  for (let i = 0; i < keywords.length; i += 1) {
    if (text.includes(keywords[i])) {
      matches += 1
    }
  }

  return matches
}

function getFallbackEventType(item) {
  if (item?.category === "military" || item?.type === "military") {
    return "strike"
  }

  if (item?.category === "cyber" || item?.type === "cyber") {
    return "cyber"
  }

  if (item?.category === "economic" || item?.type === "economic") {
    return "economic"
  }

  if (item?.category === "natural" || item?.type === "natural") {
    return "natural"
  }

  return "political"
}

export function buildSignature(item) {
  const region = item?.region ?? "GLOBAL WATCH"
  const haystack = `${item?.title ?? ""} ${item?.description ?? ""}`.toLowerCase()
  const eventTypes = Object.keys(EVENT_TYPE_KEYWORDS)
  let selectedEventType = getFallbackEventType(item)
  let bestScore = -1

  for (let i = 0; i < eventTypes.length; i += 1) {
    const eventType = eventTypes[i]
    const matchScore = countMatches(haystack, EVENT_TYPE_KEYWORDS[eventType])

    if (matchScore > bestScore) {
      bestScore = matchScore
      selectedEventType = eventType
    }
  }

  const signature = `${region}-${selectedEventType}`

  return {
    signature,
    region,
    eventType: selectedEventType,
    category: EVENT_CATEGORY_MAP[selectedEventType] ?? "political"
  }
}

function buildSummary(eventType, titles, descriptions, reinforcementCount) {
  const summaryParts = []

  summaryParts.push(
    `${eventType.toUpperCase()} cluster with ${reinforcementCount} confirming reports.`
  )

  if (titles.length > 0) {
    summaryParts.push(`Signals: ${titles.slice(0, 3).join(" | ")}`)
  }

  if (descriptions.length > 0) {
    summaryParts.push(descriptions.slice(0, 2).join(" "))
  }

  return summaryParts.join(" ").trim()
}

function normalizeStringList(value, limit = 4) {
  return Array.isArray(value)
    ? value
        .filter((entry) => typeof entry === "string" && entry.trim())
        .map((entry) => entry.trim())
        .slice(0, limit)
    : []
}

function normalizeIntel(intel) {
  return {
    headline: String(intel?.headline ?? "").trim(),
    details: normalizeStringList(intel?.details, 3),
    riskLevel: String(intel?.riskLevel ?? "LOW").trim().toUpperCase(),
    confidence: Number.isFinite(Number(intel?.confidence))
      ? Number(intel.confidence)
      : 0,
    suggestedFocus: Boolean(intel?.suggestedFocus),
    action: normalizeStringList(intel?.action, 3),
    outlook: normalizeStringList(intel?.outlook, 3),
    timeframe: String(intel?.timeframe ?? "").trim(),
    userImpact: String(intel?.userImpact ?? "").trim(),
    shouldDisplay: intel?.shouldDisplay !== false,
    marketImpact: {
      assets: normalizeStringList(intel?.marketImpact?.assets),
      bias:
        intel?.marketImpact?.bias === "bullish" ||
        intel?.marketImpact?.bias === "bearish" ||
        intel?.marketImpact?.bias === "neutral"
          ? intel.marketImpact.bias
          : "neutral",
      riskSentiment:
        intel?.marketImpact?.riskSentiment === "bullish" ||
        intel?.marketImpact?.riskSentiment === "bearish" ||
        intel?.marketImpact?.riskSentiment === "neutral"
          ? intel.marketImpact.riskSentiment
          : "neutral",
      reasoning: String(intel?.marketImpact?.reasoning ?? "").trim(),
      insights: normalizeStringList(intel?.marketImpact?.insights, 3)
    },
    survivalImpact: {
      level:
        intel?.survivalImpact?.level === "LOW" ||
        intel?.survivalImpact?.level === "MEDIUM" ||
        intel?.survivalImpact?.level === "HIGH"
          ? intel.survivalImpact.level
          : "LOW",
      type: normalizeStringList(intel?.survivalImpact?.type),
      advice: String(intel?.survivalImpact?.advice ?? "").trim(),
      implication: String(intel?.survivalImpact?.implication ?? "").trim()
    }
  }
}

function compareClusterPriority(left, right) {
  if (right.priorityScore !== left.priorityScore) {
    return right.priorityScore - left.priorityScore
  }

  if (right.severity !== left.severity) {
    return right.severity - left.severity
  }

  return String(left.id ?? "").localeCompare(String(right.id ?? ""))
}

function limitClustersByRegion(clusters) {
  const regionGroups = new Map()

  for (let i = 0; i < clusters.length; i += 1) {
    const cluster = clusters[i]
    const region = cluster?.region ?? "GLOBAL WATCH"

    if (!regionGroups.has(region)) {
      regionGroups.set(region, [])
    }

    regionGroups.get(region).push(cluster)
  }

  const limitedClusters = []

  regionGroups.forEach((regionClusters) => {
    regionClusters
      .slice()
      .sort(compareClusterPriority)
      .slice(0, 2)
      .forEach((cluster) => {
        limitedClusters.push(cluster)
      })
  })

  return limitedClusters
}

export async function clusterThreats(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return []
  }

  const groups = new Map()

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const signatureInfo = buildSignature(item)
    const groupKey = signatureInfo.signature

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        id: `${normalizeKeyPart(signatureInfo.region, "global-watch")}-${normalizeKeyPart(
          signatureInfo.eventType,
          "political"
        )}`,
        signature: signatureInfo.signature,
        region: signatureInfo.region,
        eventType: signatureInfo.eventType,
        category: signatureInfo.category,
        type: signatureInfo.category,
        lat: item?.lat,
        lon: item?.lon,
        reinforcementCount: 0,
        maxPriorityScore: 0,
        sources: new Set(),
        items: [],
        titles: [],
        descriptions: [],
        mediaUrl: item?.mediaUrl ?? null,
        timestamp: item?.timestamp
      })
    }

    const group = groups.get(groupKey)
    group.reinforcementCount += 1
    group.maxPriorityScore = Math.max(
      group.maxPriorityScore,
      Number.isFinite(Number(item?.priorityScore))
        ? Number(item.priorityScore)
        : 0
    )
    group.timestamp = getLatestTimestamp(group.timestamp, item?.timestamp)

    if (
      !Number.isFinite(Number(group.lat)) &&
      Number.isFinite(Number(item?.lat))
    ) {
      group.lat = item.lat
    }

    if (
      !Number.isFinite(Number(group.lon)) &&
      Number.isFinite(Number(item?.lon))
    ) {
      group.lon = item.lon
    }

    if (item?.source) {
      group.sources.add(item.source)
    }

    if (!group.mediaUrl && typeof item?.mediaUrl === "string" && item.mediaUrl.trim()) {
      group.mediaUrl = item.mediaUrl.trim()
    }

    group.items.push(item)

    if (item?.title && !group.titles.includes(item.title)) {
      group.titles.push(item.title)
    }

    if (item?.description && !group.descriptions.includes(item.description)) {
      group.descriptions.push(item.description)
    }
  }

  const clusters = await Promise.all(
    Array.from(groups.values()).map(async (group) => {
      const sources = Array.from(group.sources)
      const summary = buildSummary(
        group.eventType,
        group.titles,
        group.descriptions,
        group.reinforcementCount
      )
      const severity = clampScore(
        group.reinforcementCount *
          (EVENT_SEVERITY_WEIGHTS[group.eventType] ?? EVENT_SEVERITY_WEIGHTS.political)
      )
      const basePriorityScore = clampScore(group.maxPriorityScore)
      const intel = normalizeIntel(
        await analyzeCluster({
          items: group.items,
          reinforcementCount: group.reinforcementCount,
          sources,
          category: group.category,
          region: group.region,
          title: `${group.region} ${group.eventType.toUpperCase()} EVENT`,
          description: summary
        })
      )
      const criticalBonus = intel.riskLevel === "CRITICAL" ? 12 : 0
      const confidenceBonus = Math.round(intel.confidence * 12)
      const priorityScore = clampScore(
        basePriorityScore + criticalBonus + confidenceBonus
      )

      return {
        id: group.id,
        signature: group.signature,
        eventType: group.eventType,
        lat: Number(group.lat),
        lon: Number(group.lon),
        severity,
        priorityScore,
        reinforcementCount: group.reinforcementCount,
        sources,
        source: sources.join(", "),
        timestamp: group.timestamp,
        category: group.category,
        type: group.type,
        region: group.region,
        title: `${group.region} ${group.eventType.toUpperCase()} EVENT`,
        mediaUrl: group.mediaUrl,
        intel,
        marketImpact: intel.marketImpact,
        survivalImpact: intel.survivalImpact
      }
    })
  )

  return limitClustersByRegion(
    clusters.filter(
      (group) =>
        Number.isFinite(group.lat) &&
        Number.isFinite(group.lon) &&
        group.reinforcementCount > 0 &&
        group.intel?.shouldDisplay !== false
    )
  )
}

export default clusterThreats
