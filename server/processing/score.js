import { CATEGORY_KEYWORDS } from "./classify.js"

const KEYWORD_WEIGHTS = {
  war: 24,
  attack: 22,
  explosion: 20,
  missile: 18,
  strike: 18,
  invasion: 20,
  drone: 14,
  cyberattack: 20,
  breach: 16,
  sanctions: 14,
  crisis: 12,
  earthquake: 22,
  tsunami: 24,
  volcanic: 18,
  evacuation: 16,
  emergency: 14,
  critical: 12,
  warning: 10,
  alert: 10
}

const SOURCE_WEIGHTS = {
  Reuters: 22,
  BBC: 20,
  USGS: 18
}

const DEFAULT_SOURCE_WEIGHT = 10
const MAX_KEYWORD_WEIGHT = 38
const MAX_SOURCE_WEIGHT = 22
const MAX_RECENCY_WEIGHT = 22
const MAX_REINFORCEMENT_WEIGHT = 10
const MAX_MULTI_SOURCE_BONUS = 8
const CATEGORY_PRIORITY_BIAS = {
  military: 0,
  cyber: 0,
  economic: -4,
  political: 0,
  natural: 0
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function countMatches(text, keywords, weightPerMatch = 1) {
  let matches = 0

  for (let i = 0; i < keywords.length; i += 1) {
    if (text.includes(keywords[i])) {
      matches += weightPerMatch
    }
  }

  return matches
}

function getRecencyWeight(timestamp) {
  const ageHours = (Date.now() - new Date(timestamp ?? Date.now()).getTime()) / 3600000

  if (!Number.isFinite(ageHours) || ageHours < 0) {
    return MAX_RECENCY_WEIGHT
  }

  if (ageHours <= 1) {
    return MAX_RECENCY_WEIGHT
  }

  if (ageHours <= 6) {
    return 18
  }

  if (ageHours <= 24) {
    return 12
  }

  if (ageHours <= 48) {
    return 6
  }

  return 2
}

function normalizeSources(item) {
  if (Array.isArray(item?.sources)) {
    return Array.from(
      new Set(item.sources.filter((source) => typeof source === "string" && source))
    )
  }

  if (typeof item?.source === "string" && item.source) {
    return [item.source]
  }

  return []
}

function getKeywordWeight(item) {
  const haystack = `${item.title ?? ""} ${item.description ?? ""}`.toLowerCase()
  const categoryKeywords = CATEGORY_KEYWORDS[item.category] ?? []
  let totalWeight = 0

  const weightedTerms = Object.entries(KEYWORD_WEIGHTS)
  for (let i = 0; i < weightedTerms.length; i += 1) {
    const [term, weight] = weightedTerms[i]
    if (haystack.includes(term)) {
      totalWeight += weight
    }
  }

  totalWeight += countMatches(haystack, categoryKeywords, 4)

  return clamp(totalWeight, 0, MAX_KEYWORD_WEIGHT)
}

function getSourceWeight(item) {
  const sources = normalizeSources(item)

  if (sources.length === 0) {
    return DEFAULT_SOURCE_WEIGHT
  }

  let highestWeight = DEFAULT_SOURCE_WEIGHT

  for (let i = 0; i < sources.length; i += 1) {
    highestWeight = Math.max(highestWeight, SOURCE_WEIGHTS[sources[i]] ?? DEFAULT_SOURCE_WEIGHT)
  }

  return clamp(highestWeight, 0, MAX_SOURCE_WEIGHT)
}

function getReinforcementWeight(item) {
  const reinforcementCount = Number(item?.reinforcementCount ?? 1)
  if (!Number.isFinite(reinforcementCount) || reinforcementCount <= 1) {
    return 0
  }

  return clamp((reinforcementCount - 1) * 3, 0, MAX_REINFORCEMENT_WEIGHT)
}

function getMultiSourceBonus(item) {
  const sources = normalizeSources(item)
  if (sources.length <= 1) {
    return 0
  }

  return clamp((sources.length - 1) * 4, 0, MAX_MULTI_SOURCE_BONUS)
}

export function score(item) {
  const keywordWeight = getKeywordWeight(item)
  const sourceWeight = getSourceWeight(item)
  const recencyWeight = getRecencyWeight(item.timestamp)
  const reinforcementWeight = getReinforcementWeight(item)
  const multiSourceBonus = getMultiSourceBonus(item)
  const categoryBias = CATEGORY_PRIORITY_BIAS[item.category] ?? 0
  const priorityScore = clamp(
    Math.round(
      keywordWeight +
        sourceWeight +
        recencyWeight +
        reinforcementWeight +
        multiSourceBonus +
        categoryBias
    ),
    0,
    100
  )
  const severity = clamp(
    Math.round(priorityScore * 0.72 + keywordWeight * 0.4 + reinforcementWeight * 0.8),
    10,
    100
  )

  return {
    priorityScore,
    severity,
    breakdown: {
      keywordWeight,
      sourceWeight,
      recencyWeight,
      reinforcementWeight,
      multiSourceBonus,
      categoryBias
    }
  }
}

export default score
