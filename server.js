import cors from "cors"
import express from "express"
import process from "node:process"
import Parser from "rss-parser"

const app = express()
const parser = new Parser({
  timeout: 10000,
  headers: {
    "User-Agent": "Meridian Intel Ingestion Server"
  }
})

const PORT = Number(process.env.PORT ?? 4000)
const FEEDS = [
  "https://www.reuters.com/world/rss",
  "http://feeds.bbci.co.uk/news/world/rss.xml",
  "https://www.aljazeera.com/xml/rss/all.xml"
]

app.use(cors())

app.get("/intel", async (req, res) => {
  try {
    const feedResults = await Promise.allSettled(
      FEEDS.map((url) => parser.parseURL(url))
    )

    const results = []

    feedResults.forEach((result, index) => {
      if (result.status !== "fulfilled") {
        return
      }

      const feed = result.value

      feed.items.slice(0, 5).forEach((item) => {
        results.push({
          title: item.title ?? "Untitled",
          link: item.link ?? item.guid ?? "",
          pubDate: item.pubDate ?? item.isoDate ?? null,
          source: feed.title ?? FEEDS[index]
        })
      })
    })

    if (!results.length) {
      return res.status(502).json({ error: "Unable to fetch RSS feeds" })
    }

    results.sort((left, right) => {
      const leftTime = new Date(left.pubDate ?? 0).getTime()
      const rightTime = new Date(right.pubDate ?? 0).getTime()
      return rightTime - leftTime
    })

    return res.json(results)
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
})

app.listen(PORT, () => {
  console.log(`Intel server running on port ${PORT}`)
})
