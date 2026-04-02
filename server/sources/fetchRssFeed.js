import Parser from "rss-parser"

const parser = new Parser({
  timeout: 10000,
  headers: {
    "User-Agent": "Meridian Intel Ingestion Server"
  },
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: true }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: true }],
      ["media:group", "mediaGroup", { keepArray: true }],
      ["itunes:image", "itunesImage"],
      ["image", "image"]
    ]
  }
})

function normalizeTimestamp(value) {
  const timestamp = new Date(value ?? Date.now())
  return Number.isNaN(timestamp.getTime())
    ? new Date().toISOString()
    : timestamp.toISOString()
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value ?? "").trim())
}

function extractMediaUrlCandidate(node, depth = 0) {
  if (depth > 4 || node == null) {
    return ""
  }

  if (typeof node === "string") {
    return isHttpUrl(node) ? node.trim() : ""
  }

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      const candidate = extractMediaUrlCandidate(node[i], depth + 1)
      if (candidate) {
        return candidate
      }
    }

    return ""
  }

  if (typeof node === "object") {
    const directKeys = ["url", "href", "src", "link"]

    for (let i = 0; i < directKeys.length; i += 1) {
      const candidate = extractMediaUrlCandidate(node[directKeys[i]], depth + 1)
      if (candidate) {
        return candidate
      }
    }

    if (node.$) {
      const candidate = extractMediaUrlCandidate(node.$, depth + 1)
      if (candidate) {
        return candidate
      }
    }

    const nestedValues = Object.values(node)
    for (let i = 0; i < nestedValues.length; i += 1) {
      const candidate = extractMediaUrlCandidate(nestedValues[i], depth + 1)
      if (candidate) {
        return candidate
      }
    }
  }

  return ""
}

function extractMediaUrl(item) {
  const mediaFields = [
    item?.enclosure,
    item?.mediaContent,
    item?.mediaThumbnail,
    item?.mediaGroup,
    item?.itunesImage,
    item?.image
  ]

  for (let i = 0; i < mediaFields.length; i += 1) {
    const mediaUrl = extractMediaUrlCandidate(mediaFields[i])
    if (mediaUrl) {
      return mediaUrl
    }
  }

  return ""
}

export async function fetchRssFeed(url, source, limit = 12) {
  const feed = await parser.parseURL(url)

  return (feed.items ?? []).slice(0, limit).map((item) => ({
    title: item.title?.trim() || "Untitled",
    description:
      item.contentSnippet?.trim() ||
      item.content?.trim() ||
      item.summary?.trim() ||
      item.contentEncodedSnippet?.trim() ||
      "",
    timestamp: normalizeTimestamp(item.pubDate ?? item.isoDate),
    source,
    mediaUrl: extractMediaUrl(item)
  }))
}

export default fetchRssFeed
