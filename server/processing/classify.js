export const CATEGORY_KEYWORDS = {
  military: [
    "attack",
    "missile",
    "troop",
    "troops",
    "drone",
    "navy",
    "military",
    "airstrike",
    "defence",
    "defense",
    "war",
    "conflict",
    "border",
    "fighter",
    "artillery",
    "ceasefire"
  ],
  economic: [
    "market",
    "markets",
    "inflation",
    "tariff",
    "trade",
    "economy",
    "economic",
    "bank",
    "banks",
    "stocks",
    "shares",
    "oil",
    "gas",
    "recession",
    "supply chain",
    "currency"
  ],
  cyber: [
    "cyber",
    "hack",
    "hacker",
    "breach",
    "malware",
    "ransomware",
    "phishing",
    "spyware",
    "ddos",
    "outage",
    "network outage",
    "data leak",
    "data theft"
  ],
  natural: [
    "earthquake",
    "tsunami",
    "volcano",
    "eruption",
    "wildfire",
    "flood",
    "storm",
    "hurricane",
    "cyclone",
    "tornado",
    "landslide",
    "evacuation",
    "aftershock"
  ]
}

const SOURCE_CATEGORY_BIAS = {
  Reuters: {
    military: 1,
    economic: 2,
    cyber: 1,
    natural: 0
  },
  BBC: {
    military: 1,
    economic: 1,
    cyber: 1,
    natural: 1
  },
  USGS: {
    military: 0,
    economic: 0,
    cyber: 0,
    natural: 4
  }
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

export function classify(item) {
  const haystack = `${item.title ?? ""} ${item.description ?? ""}`.toLowerCase()
  const sourceBias = SOURCE_CATEGORY_BIAS[item.source] ?? {}
  let bestCategory = item.source === "USGS" ? "natural" : "military"
  let bestScore = Number.NEGATIVE_INFINITY

  Object.entries(CATEGORY_KEYWORDS).forEach(([category, keywords]) => {
    const score = countMatches(haystack, keywords) * 4 + (sourceBias[category] ?? 0)

    if (score > bestScore) {
      bestScore = score
      bestCategory = category
    }
  })

  return bestCategory
}

export default classify
