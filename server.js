import cors from "cors"
import express from "express"
import process from "node:process"

import { fetchAllSources } from "./server/ingestion/fetchAllSources.js"
import { classify } from "./server/processing/classify.js"
import { clusterThreats } from "./server/processing/cluster.js"
import { normalize } from "./server/processing/normalize.js"
import { score } from "./server/processing/score.js"

const app = express()
const PORT = Number(process.env.PORT ?? 4000)

app.use(cors())

app.get("/intel", async (req, res) => {
  try {
    const rawItems = await fetchAllSources()

    const classifiedItems = rawItems
      .map((rawItem) => {
        const normalizedItem = normalize(rawItem)
        const category = classify(normalizedItem)
        const scoring = score({
          ...normalizedItem,
          category,
          sources: normalizedItem.source ? [normalizedItem.source] : undefined,
          reinforcementCount: 1
        })

        return {
          id: normalizedItem.id,
          lat: normalizedItem.lat,
          lon: normalizedItem.lon,
          priorityScore: scoring.priorityScore,
          category,
          type: category,
          timestamp: normalizedItem.timestamp,
          region: normalizedItem.region,
          source: normalizedItem.source,
          title: normalizedItem.title,
          description: normalizedItem.description,
          mediaUrl: normalizedItem.mediaUrl
        }
      })
    const threats = (await clusterThreats(classifiedItems))
      .sort((left, right) => {
        if (right.priorityScore !== left.priorityScore) {
          return right.priorityScore - left.priorityScore
        }

        return new Date(right.timestamp).getTime() - new Date(left.timestamp).getTime()
      })
      .map((threat) => ({
        id: threat.id,
        signature: threat.signature,
        eventType: threat.eventType,
        lat: threat.lat,
        lon: threat.lon,
        severity: threat.severity,
        priorityScore: threat.priorityScore,
        reinforcementCount: threat.reinforcementCount,
        sources: threat.sources,
        source: threat.source,
        timestamp: threat.timestamp,
        category: threat.category,
        type: threat.type,
        region: threat.region,
        title: threat.title,
        mediaUrl: threat.mediaUrl ?? null,
        intel: {
          headline: threat.intel?.headline ?? "",
          details: Array.isArray(threat.intel?.details)
            ? threat.intel.details
            : [],
          riskLevel: threat.intel?.riskLevel ?? "LOW",
          confidence: Number.isFinite(Number(threat.intel?.confidence))
            ? Number(threat.intel.confidence)
            : 0,
          suggestedFocus: Boolean(threat.intel?.suggestedFocus),
          marketImpact: Array.isArray(threat.intel?.marketImpact)
            ? threat.intel.marketImpact
            : []
        }
      }))

    if (!threats.length) {
      return res.status(502).json({ error: "Unable to build threat feed" })
    }

    console.log("FINAL INTEL OUTPUT:", threats[0])

    return res.json(threats)
  } catch (error) {
    return res.status(500).json({ error: error.message })
  }
})

app.listen(PORT, () => {
  console.log(`Intel server running on port ${PORT}`)
})
