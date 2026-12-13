import { z } from "zod"
import { getDb } from "./db"
import type { Settings } from "./types"

export const settingsSchema = z.object({
  openaiModel: z.string().trim().min(1).max(80),
  pinterestResultsPerSlide: z.number().int().min(1).max(30),
  queriesPerSlide: z.number().int().min(1).max(6),
  similarityThreshold: z.number().min(0).max(1),
  maxImageCandidates: z.number().int().min(1).max(40),
  aspectRatio: z.enum(["4:5", "9:16", "1:1"]),
  font: z.string().trim().min(1).max(80),
  brandGuidelines: z.string().max(8000),
  defaultCta: z.string().max(280),
  spendingLimitUsd: z.number().min(0).max(10000),
  exportDirectory: z.string().trim().min(1).max(500),
  instagramActor: z.string().trim().min(3).max(120),
  tiktokActor: z.string().trim().min(3).max(120),
  pinterestActor: z.string().trim().min(3).max(120),
  relevanceMinimum: z.number().min(0).max(100),
  searchRetryLimit: z.number().int().min(1).max(8),
  imageConcurrency: z.number().int().min(1).max(4),
})

export function defaultSettings(): Settings {
  return {
    openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    pinterestResultsPerSlide: 6,
    queriesPerSlide: 2,
    similarityThreshold: 0.55,
    maxImageCandidates: 8,
    aspectRatio: "4:5",
    font: "Georgia",
    brandGuidelines:
      "Hermit is a quiet, considered lifestyle brand. The voice is calm, specific, and unhurried. Prefer concrete sensory details and small rituals. Avoid hype, hustle language, and generic influencer phrasing. One idea per slide. Short lines. Leave room for the photograph.",
    defaultCta: "Follow for more slow living",
    spendingLimitUsd: 5,
    exportDirectory: "data/exports",
    instagramActor: process.env.APIFY_INSTAGRAM_ACTOR?.trim() || "apify/instagram-scraper",
    tiktokActor: process.env.APIFY_TIKTOK_ACTOR?.trim() || "clockworks/tiktok-scraper",
    pinterestActor: process.env.APIFY_PINTEREST_ACTOR?.trim() || "thescrappa/pinterest-search-scraper",
    relevanceMinimum: 70,
    searchRetryLimit: 4,
    imageConcurrency: 2,
  }
}

export function getSettings(): Settings {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = 'app'`).get() as
    | { value: string }
    | undefined
  if (!row) return defaultSettings()
  const parsed = settingsSchema.partial().safeParse(JSON.parse(row.value))
  if (!parsed.success) return defaultSettings()
  return { ...defaultSettings(), ...parsed.data }
}

export function saveSettings(input: unknown) {
  const settings = settingsSchema.parse(input)
  getDb()
    .prepare(
      `INSERT INTO settings (key, value) VALUES ('app', @value)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run({ value: JSON.stringify(settings) })
  return settings
}

export function keyStatus() {
  return {
    openai: Boolean(process.env.OPENAI_API_KEY),
    apify: Boolean(process.env.APIFY_TOKEN),
    pexels: Boolean(process.env.PEXELS_API_KEY),
  }
}
