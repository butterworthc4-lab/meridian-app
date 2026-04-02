import { fetchBBC } from "../sources/fetchBBC.js"
import { fetchReuters } from "../sources/fetchReuters.js"
import { fetchUSGS } from "../sources/fetchUSGS.js"

function getTimestampValue(timestamp) {
  const value = new Date(timestamp ?? 0).getTime()
  return Number.isNaN(value) ? 0 : value
}

function deduplicateByTitle(items) {
  const dedupedItems = new Map()

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const key = item.title.trim().toLowerCase()
    const existing = dedupedItems.get(key)

    if (!existing || getTimestampValue(item.timestamp) > getTimestampValue(existing.timestamp)) {
      dedupedItems.set(key, item)
    }
  }

  return Array.from(dedupedItems.values()).sort(
    (left, right) => getTimestampValue(right.timestamp) - getTimestampValue(left.timestamp)
  )
}

export async function fetchAllSources() {
  const sourceResults = await Promise.allSettled([
    fetchReuters(),
    fetchBBC(),
    fetchUSGS()
  ])

  const items = []

  for (let i = 0; i < sourceResults.length; i += 1) {
    const result = sourceResults[i]
    if (result.status === "fulfilled") {
      items.push(...result.value)
    }
  }

  if (!items.length) {
    throw new Error("Unable to fetch intelligence from configured sources")
  }

  return deduplicateByTitle(items)
}

export default fetchAllSources
