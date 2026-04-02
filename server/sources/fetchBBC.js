import { fetchRssFeed } from "./fetchRssFeed.js"

const BBC_WORLD_RSS_URL = "https://feeds.bbci.co.uk/news/world/rss.xml"

export async function fetchBBC() {
  return fetchRssFeed(BBC_WORLD_RSS_URL, "BBC")
}

export default fetchBBC
