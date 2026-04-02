import { fetchRssFeed } from "./fetchRssFeed.js"

const REUTERS_WORLD_RSS_URL = "https://www.reuters.com/world/rss"

export async function fetchReuters() {
  return fetchRssFeed(REUTERS_WORLD_RSS_URL, "Reuters")
}

export default fetchReuters
