const USGS_FEED_URL =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"

function normalizeTimestamp(value) {
  const timestamp = new Date(value ?? Date.now())
  return Number.isNaN(timestamp.getTime())
    ? new Date().toISOString()
    : timestamp.toISOString()
}

export async function fetchUSGS() {
  const response = await fetch(USGS_FEED_URL, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Meridian Intel Ingestion Server"
    }
  })

  if (!response.ok) {
    throw new Error(`USGS request failed with status ${response.status}`)
  }

  const payload = await response.json()
  const features = Array.isArray(payload?.features) ? payload.features : []

  return features.slice(0, 12).map((feature) => {
    const properties = feature?.properties ?? {}
    const magnitude =
      typeof properties.mag === "number" ? properties.mag.toFixed(1) : "?"
    const place = properties.place?.trim() || "unspecified region"

    return {
      title: properties.title?.trim() || `Magnitude ${magnitude} earthquake`,
      description: `Magnitude ${magnitude} earthquake near ${place}.`,
      timestamp: normalizeTimestamp(properties.time),
      source: "USGS"
    }
  })
}

export default fetchUSGS
