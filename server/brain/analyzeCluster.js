import process from "node:process"

const RISK_LEVELS = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL"
}

const OPENAI_API_BASE_URL = String(
  process.env.OPENAI_API_BASE_URL ?? "https://api.openai.com/v1"
).replace(/\/+$/, "")
const OPENAI_MODEL = String(process.env.OPENAI_MODEL ?? "gpt-5-mini").trim() || "gpt-5-mini"
const OPENAI_TIMEOUT_MS = 8000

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
    low: "Military activity reported in",
    medium: "Conflict pressure building in",
    high: "Conflict activity intensifying in",
    critical: "Conflict escalation detected in"
  },
  cyber: {
    low: "Cyber activity reported in",
    medium: "Cyber disruption risk rising in",
    high: "Cyber incident intensifying in",
    critical: "Critical cyber threat detected in"
  },
  economic: {
    low: "Economic movement reported in",
    medium: "Economic pressure building in",
    high: "Economic disruption intensifying in",
    critical: "Critical economic disruption in"
  },
  political: {
    low: "Political activity reported in",
    medium: "Political pressure building in",
    high: "Political instability intensifying in",
    critical: "Critical political instability in"
  },
  natural: {
    low: "Hazard activity reported in",
    medium: "Hazard monitoring elevated in",
    high: "Hazard impact intensifying in",
    critical: "Critical hazard conditions in"
  }
}

const INSIGHT_LIBRARY = {
  military: [
    "Possible escalation risk",
    "Conflict activity increasing",
    "Force posture monitoring recommended"
  ],
  economic: [
    "Market impact likely",
    "Volatility risk elevated",
    "Supply disruption possible"
  ],
  cyber: [
    "Network disruption risk elevated",
    "Secondary intrusion possible",
    "Digital systems monitoring recommended"
  ],
  political: [
    "Political pressure building",
    "Diplomatic friction possible",
    "Governance stability should be monitored"
  ],
  natural: [
    "Monitoring for further activity",
    "Localized impact expected",
    "Infrastructure disruption possible"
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

function buildArticleText(cluster) {
  const items = getItems(cluster)
  const articleBlocks = items
    .map((item) => {
      const title = typeof item?.title === "string" ? item.title.trim() : ""
      const description =
        typeof item?.description === "string" ? item.description.trim() : ""

      return [title, description].filter(Boolean).join(". ").trim()
    })
    .filter(Boolean)

  if (articleBlocks.length > 0) {
    return articleBlocks.join("\n")
  }

  return [cluster?.title, cluster?.description].filter(Boolean).join(". ").trim()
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

function buildHeadline(cluster, category, riskLevel, textCorpus) {
  const region = cluster?.region ?? "GLOBAL WATCH"
  const categoryHeadlines = CATEGORY_HEADLINES[category] ?? CATEGORY_HEADLINES.political
  const riskKey = riskLevel.toLowerCase()

  if (category === "military" && textCorpus.includes("explosion")) {
    return `Explosion risk elevated in ${region}`
  }

  if (category === "military" && textCorpus.includes("war")) {
    return `Conflict escalation detected in ${region}`
  }

  if (category === "cyber" && textCorpus.includes("breach")) {
    return `Cyber breach activity reported in ${region}`
  }

  if (category === "natural" && textCorpus.includes("earthquake")) {
    return `Earthquake monitoring elevated in ${region}`
  }

  return `${categoryHeadlines[riskKey] ?? categoryHeadlines.low} ${region}`
}

function getFallbackHeadline(cluster, category, riskLevel, textCorpus) {
  const items = getItems(cluster)

  for (let i = 0; i < items.length; i += 1) {
    if (typeof items[i]?.title === "string" && items[i].title.trim()) {
      return items[i].title.trim()
    }
  }

  if (typeof cluster?.title === "string" && cluster.title.trim()) {
    return cluster.title.trim()
  }

  return buildHeadline(cluster, category, riskLevel, textCorpus)
}

function extractResponseText(payload) {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim()
  }

  if (!Array.isArray(payload?.output)) {
    return ""
  }

  for (let i = 0; i < payload.output.length; i += 1) {
    const item = payload.output[i]
    const content = Array.isArray(item?.content) ? item.content : []

    for (let j = 0; j < content.length; j += 1) {
      if (
        content[j]?.type === "output_text" &&
        typeof content[j]?.text === "string" &&
        content[j].text.trim()
      ) {
        return content[j].text.trim()
      }
    }
  }

  return ""
}

function sanitizeHeadline(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim()
}

async function generateAIHeadline(cluster, fallbackHeadline) {
  const apiKey = String(process.env.OPENAI_API_KEY ?? "").trim()
  const articleText = buildArticleText(cluster)

  if (!apiKey || !articleText) {
    return fallbackHeadline
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS)

  try {
    const response = await fetch(`${OPENAI_API_BASE_URL}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        instructions:
          "You are an intelligence analyst. Return a concise factual intelligence summary in 1-2 sentences. No bullets, no markdown, no speculation, no fluff.",
        input: `Summarize the following news into a concise intelligence-style summary in 1-2 sentences:\n\n${articleText}`,
        max_output_tokens: 120
      }),
      signal: controller.signal
    })

    if (!response.ok) {
      throw new Error(`OpenAI request failed with status ${response.status}`)
    }

    const payload = await response.json()
    const aiHeadline = sanitizeHeadline(extractResponseText(payload))
    return aiHeadline || fallbackHeadline
  } catch (error) {
    console.warn(
      `[Sentinel] AI summary fallback: ${error instanceof Error ? error.message : "Unknown error"}`
    )
    return fallbackHeadline
  } finally {
    clearTimeout(timeoutId)
  }
}

function buildDetails(category, textCorpus, reinforcementCount, sourceCount, riskLevel, confidence) {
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
    details.push("Immediate escalation indicators present")
  }

  if (reinforcementCount >= 3) {
    details.push("Multiple reports reinforce the event pattern")
  }

  if (sourceCount > 1) {
    details.push("Cross-source confirmation improving confidence")
  }

  if (riskLevel === RISK_LEVELS.CRITICAL) {
    details.push("Immediate monitoring recommended")
  } else if (riskLevel === RISK_LEVELS.HIGH) {
    details.push("Sustained monitoring recommended")
  }

  if (confidence < 0.55) {
    details.push("Confidence remains moderate pending further confirmation")
  }

  return Array.from(new Set(details)).slice(0, 4)
}

function includesAnyKeyword(text, keywords) {
  for (let i = 0; i < keywords.length; i += 1) {
    if (text.includes(keywords[i])) {
      return true
    }
  }

  return false
}

function buildMarketImpact(category, textCorpus, region) {
  const impacts = []
  const normalizedRegion = String(region ?? "").toLowerCase()
  const hasEnergySignal =
    includesAnyKeyword(textCorpus, ENERGY_MARKET_KEYWORDS) ||
    includesAnyKeyword(normalizedRegion, ENERGY_REGION_KEYWORDS)

  if (category === "military") {
    impacts.push("Geopolitical risk increasing")
    impacts.push("Gold and oil likely to react")
  }

  if (category === "economic") {
    impacts.push("Currency volatility expected")
    impacts.push("Equities may react")
  }

  if (hasEnergySignal) {
    impacts.push("Oil supply concerns possible")
  }

  return Array.from(new Set(impacts)).slice(0, 3)
}

export async function analyzeCluster(cluster) {
  const category = cluster?.category ?? "political"
  const sources = normalizeSources(cluster)
  const items = getItems(cluster)
  const reinforcementCount = clamp(
    Number(cluster?.reinforcementCount ?? items.length ?? 0) || 0,
    0,
    20
  )
  const textCorpus = getTextCorpus(cluster)
  const categoryRiskBase = CATEGORY_RISK_BASE[category] ?? CATEGORY_RISK_BASE.political
  const keywordRiskBoost = getKeywordRiskBoost(textCorpus)
  const reinforcementRiskBoost = clamp(reinforcementCount * 6, 0, 28)
  const sourceRiskBoost = sources.length > 1 ? clamp((sources.length - 1) * 4, 0, 12) : 0
  const riskScore = clamp(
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
    textCorpus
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
    confidence
  )
  const suggestedFocus =
    riskLevel === RISK_LEVELS.CRITICAL ||
    (riskLevel === RISK_LEVELS.HIGH && confidence >= 0.65) ||
    (riskLevel === RISK_LEVELS.MEDIUM && confidence >= 0.8 && reinforcementCount >= 3)
  const marketImpact = buildMarketImpact(category, textCorpus, cluster?.region)

  return {
    headline: await generateAIHeadline(cluster, fallbackHeadline),
    details,
    riskLevel,
    confidence,
    suggestedFocus,
    marketImpact
  }
}

export default analyzeCluster
