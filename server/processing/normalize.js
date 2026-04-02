const LOCATION_KEYWORDS = [
  {
    region: "KYIV AXIS",
    lat: 50.4501,
    lon: 30.5234,
    keywords: ["ukraine", "kyiv", "kiev", "russia", "moscow", "donbas", "crimea"]
  },
  {
    region: "TAIWAN STRAIT",
    lat: 25.033,
    lon: 121.5654,
    keywords: ["taiwan", "taipei", "beijing", "china", "south china sea", "strait"]
  },
  {
    region: "MIDDLE EAST FLASHPOINT",
    lat: 31.7683,
    lon: 35.2137,
    keywords: ["israel", "gaza", "iran", "syria", "red sea", "yemen", "hezbollah"]
  },
  {
    region: "NORTH ATLANTIC FINANCE GRID",
    lat: 40.7128,
    lon: -74.006,
    keywords: ["market", "inflation", "trade", "tariff", "wall street", "bank", "stocks"]
  },
  {
    region: "PACIFIC NETWORK CORRIDOR",
    lat: 35.6762,
    lon: 139.6503,
    keywords: ["cyber", "hack", "breach", "ransomware", "malware", "network"]
  },
  {
    region: "CALIFORNIA RESPONSE SECTOR",
    lat: 36.7783,
    lon: -119.4179,
    keywords: ["california", "san francisco", "los angeles", "wildfire"]
  },
  {
    region: "ALASKA SEISMIC CHAIN",
    lat: 64.2008,
    lon: -149.4937,
    keywords: ["alaska", "aleutian"]
  },
  {
    region: "JAPAN SEISMIC ARC",
    lat: 36.2048,
    lon: 138.2529,
    keywords: ["japan", "honshu", "hokkaido", "tokyo"]
  },
  {
    region: "INDONESIA ARCHIPELAGO",
    lat: -2.5489,
    lon: 118.0149,
    keywords: ["indonesia", "java", "sumatra", "sulawesi"]
  }
]

function normalizeTimestamp(timestamp) {
  const date = new Date(timestamp ?? Date.now())
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString()
}

function normalizeMediaUrl(mediaUrl) {
  const normalizedMediaUrl = String(mediaUrl ?? "").trim()
  return /^https?:\/\//i.test(normalizedMediaUrl) ? normalizedMediaUrl : null
}

function createId(input) {
  let hash = 0

  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0
  }

  return `intel-${hash.toString(16).padStart(8, "0")}`
}

function resolveLocation(item) {
  const haystack = `${item.title ?? ""} ${item.description ?? ""}`.toLowerCase()

  for (let i = 0; i < LOCATION_KEYWORDS.length; i += 1) {
    const candidate = LOCATION_KEYWORDS[i]

    for (let j = 0; j < candidate.keywords.length; j += 1) {
      if (haystack.includes(candidate.keywords[j])) {
        return candidate
      }
    }
  }

  return {
    region: "GLOBAL WATCH",
    lat: 20,
    lon: 0
  }
}

export function normalize(rawItem) {
  const title = rawItem.title?.trim() || "Untitled"
  const description = rawItem.description?.trim() || "No summary available."
  const timestamp = normalizeTimestamp(rawItem.timestamp)
  const source = rawItem.source?.trim() || "Unknown"
  const location = resolveLocation({
    title,
    description
  })

  return {
    id: createId(`${title}|${timestamp}|${source}`),
    title,
    description,
    timestamp,
    source,
    mediaUrl: normalizeMediaUrl(rawItem.mediaUrl),
    region: location.region,
    lat: location.lat,
    lon: location.lon
  }
}

export default normalize
