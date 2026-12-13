import fs from "fs"
import path from "path"
import { getDb, now } from "./db"
import { dataDir } from "./paths"
import type { CacheRow } from "./image-selection"
import { normalizeQuery } from "./image-selection"

export type StoredImage = CacheRow & {
  id: string
  localPath: string
  detectedSubject: string | null
  rejectionReason: string | null
  width: number | null
  height: number | null
}

export function cacheDir() {
  const dir = path.join(dataDir(), "image-cache")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function listCachedImages(category: string, query?: string) {
  const rows = getDb()
    .prepare(
      `SELECT * FROM image_cache WHERE category = ? ${query ? "AND query = ?" : ""} ORDER BY created_at DESC`
    )
    .all(...(query ? [category, normalizeQuery(query)] : [category])) as Array<Record<string, unknown>>
  return rows.map(mapRow)
}

export function findCachedByUrl(category: string, remoteUrl: string) {
  const row = getDb()
    .prepare(`SELECT * FROM image_cache WHERE category = ? AND remote_url = ?`)
    .get(category, remoteUrl) as Record<string, unknown> | undefined
  return row ? mapRow(row) : null
}

export function saveCachedImage(input: {
  category: string
  query: string
  remoteUrl: string | null
  bytes?: Buffer
  sourcePath?: string
  scores: {
    subjectMatch: boolean | null
    relevanceScore: number | null
    aestheticScore: number | null
    qualityScore: number | null
    cropScore: number | null
    detectedSubject: string | null
    rejectionReason: string | null
  }
  width: number | null
  height: number | null
  approved: boolean
}) {
  const id = crypto.randomUUID()
  const folder = path.join(cacheDir(), input.category)
  fs.mkdirSync(folder, { recursive: true })
  const filename = `${id}.jpg`
  const full = path.join(folder, filename)
  if (input.sourcePath) fs.copyFileSync(input.sourcePath, full)
  else if (input.bytes) fs.writeFileSync(full, input.bytes)
  else throw new Error("A cached image needs file bytes.")
  const relative = path.posix.join("image-cache", input.category, filename)
  getDb()
    .prepare(
      `INSERT INTO image_cache (
        id, category, query, remote_url, local_path, subject_match, relevance_score, aesthetic_score,
        quality_score, crop_score, detected_subject, rejection_reason, width, height, approved, created_at
      ) VALUES (
        @id, @category, @query, @remote_url, @local_path, @subject_match, @relevance_score, @aesthetic_score,
        @quality_score, @crop_score, @detected_subject, @rejection_reason, @width, @height, @approved, @created_at
      )`
    )
    .run({
      id,
      category: input.category,
      query: normalizeQuery(input.query),
      remote_url: input.remoteUrl,
      local_path: relative,
      subject_match: input.scores.subjectMatch == null ? null : input.scores.subjectMatch ? 1 : 0,
      relevance_score: input.scores.relevanceScore,
      aesthetic_score: input.scores.aestheticScore,
      quality_score: input.scores.qualityScore,
      crop_score: input.scores.cropScore,
      detected_subject: input.scores.detectedSubject,
      rejection_reason: input.scores.rejectionReason,
      width: input.width,
      height: input.height,
      approved: input.approved ? 1 : 0,
      created_at: now(),
    })
  return relative
}

export function absoluteCachePath(relativePath: string) {
  const root = path.resolve(dataDir())
  const full = path.resolve(root, relativePath)
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error("Cache path escaped the data folder.")
  return full
}

function mapRow(row: Record<string, unknown>): StoredImage {
  return {
    id: String(row.id),
    category: String(row.category),
    query: String(row.query),
    remoteUrl: row.remote_url == null ? null : String(row.remote_url),
    localPath: String(row.local_path),
    subjectMatch: row.subject_match == null ? null : Number(row.subject_match) === 1,
    relevanceScore: row.relevance_score == null ? null : Number(row.relevance_score),
    aestheticScore: row.aesthetic_score == null ? null : Number(row.aesthetic_score),
    qualityScore: row.quality_score == null ? null : Number(row.quality_score),
    cropScore: row.crop_score == null ? null : Number(row.crop_score),
    detectedSubject: row.detected_subject == null ? null : String(row.detected_subject),
    rejectionReason: row.rejection_reason == null ? null : String(row.rejection_reason),
    width: row.width == null ? null : Number(row.width),
    height: row.height == null ? null : Number(row.height),
    approved: Number(row.approved) === 1,
  }
}
