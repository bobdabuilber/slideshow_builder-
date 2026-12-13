import fs from "fs"
import path from "path"
import sharp from "sharp"
import { z } from "zod"
import { completeJson } from "./ai"
import { pinPhoto, pinterestActorInput, runActor } from "./apify"
import { findCachedByUrl, listCachedImages, saveCachedImage, absoluteCachePath } from "./image-cache"
import { archivePhotograph } from "./image-library"
import { imageSpec, type ImageSpec } from "./image-registry"
import { broaderQueries } from "./image-registry"
import {
  assertSameSlot,
  eligibleCacheRows,
  eligibleCategoryRows,
  isDemoDataset,
  pickEligible,
  pinImageCandidates,
  resolutionOk,
  searchPlan,
  type ScoredCandidate,
  type SemanticScores,
} from "./image-selection"
import { listHermitAssets, pickHermitAsset, resolveHermitAsset } from "./hermit-assets"
import { saveImageFromUrl } from "./images"
import { projectDir, resolveInside } from "./paths"
import { updateSlot } from "./db"
import { getSettings } from "./settings"
import type { ImageSlot, Job } from "./types"

const evaluationSchema = z.object({
  evaluations: z.array(
    z.object({
      index: z.number(),
      subject_match: z.boolean(),
      relevance_score: z.number(),
      aesthetic_score: z.number(),
      quality_score: z.number(),
      crop_score: z.number(),
      detected_subject: z.string(),
      rejection_reason: z.string().nullable().optional(),
    })
  ),
})

export type SlotAttempt = {
  query: string
  kind: "search" | "download" | "validation" | "api"
  resultsReturned: number
  downloaded: number
  rejected: number
  reasons: string[]
  error?: string
}

export type SlotSelectionLog = {
  slotId: string
  label: string
  category: string
  query: string | null
  retrieved: number
  rejected: number
  fromCache: boolean
  remoteUrl: string | null
  localFile: string | null
  uncertain?: boolean
  relevanceScore: number | null
  aestheticScore: number | null
  subjectMatch: boolean | null
  detectedSubject: string | null
  attempts: SlotAttempt[]
  error: string | null
}

type Downloaded = {
  remoteUrl: string
  file: string
  width: number
  height: number
  title: string
  description: string
  pageUrl: string | null
}

export async function fillRegisteredSlot(options: {
  job: Job
  slot: ImageSlot
  signal: AbortSignal
  replace: boolean
  aesthetic: string
  blockedUrls: Set<string>
  hermitChoice?: string | null
  gate?: { blockedReason: string | null }
  note: (level: "info" | "error", message: string) => void
}) {
  const spec = imageSpec(options.slot.slot_key)
  updateSlot(options.slot.id, { slot_id: spec.id, search_queries: JSON.stringify(spec.queries), label: options.slot.label || spec.label })
  if (spec.source === "hermit") {
    assignHermit(options, spec)
    return { ok: true as const }
  }
  if (!options.replace && options.slot.source_type === "upload" && options.slot.local_path && fs.existsSync(resolveInside(options.job.project_id, options.slot.local_path))) {
    options.note("info", `${spec.id} is using the uploaded photograph.`)
    return { ok: true as const }
  }
  const settings = getSettings()
  const plan = searchPlan({
    slotKey: spec.key,
    queries: spec.queries,
    broader: broaderQueries(spec.key),
    retryLimit: settings.searchRetryLimit,
  })
  const attempts: SlotAttempt[] = []
  for (const step of plan) {
    options.note("info", `${spec.id} query “${step.query}”`)
    const cached = reusableCache(spec, step.query, options.blockedUrls, settings.relevanceMinimum)
    if (cached.length) {
      const chosen = pickEligible(cached, settings.relevanceMinimum)
      if (chosen) {
        assignPhoto(options, spec, chosen, true, attempts)
        return { ok: true as const }
      }
    }
    if (options.gate?.blockedReason) {
      attempts.push(apiAttempt(step.query, `Search skipped so this slot does not spend another Apify call. ${options.gate.blockedReason}`))
      break
    }
    const pool = Math.min(step.pool, Math.max(settings.maxImageCandidates, step.pool))
    try {
      const report = await downloadQuery(options, spec, step.query, pool)
      if (report.demo) {
        const reason = report.apiError || "Apify returned a demo dataset instead of Pinterest photographs."
        if (options.gate) options.gate.blockedReason = reason
        attempts.push(apiAttempt(step.query, reason, report.resultsReturned))
        break
      }
      if (report.apiError) {
        attempts.push({ ...apiAttempt(step.query, report.apiError, report.resultsReturned), kind: "api" })
        if (options.gate && /token|unauthor|401|403|not found|invalid input|monthly run limit|demo dataset/i.test(report.apiError)) {
          options.gate.blockedReason = report.apiError
          break
        }
        continue
      }
      if (!report.downloaded.length) {
        attempts.push({
          query: step.query,
          kind: report.downloadErrors.length ? "download" : "search",
          resultsReturned: report.resultsReturned,
          downloaded: 0,
          rejected: 0,
          reasons: report.downloadErrors,
          error: report.downloadErrors[0] || "The search returned no downloadable photographs.",
        })
        continue
      }
      let scored: Array<ScoredCandidate<Downloaded>>
      try {
        scored = await validateDownloaded(options, spec, step.query, report.downloaded)
      } catch (error) {
        const fallback = metadataChoice(spec, step.query, report.downloaded)
        const message = error instanceof Error ? error.message : "OpenAI ranking failed"
        if (!fallback) {
          attempts.push({ query: step.query, kind: "validation", resultsReturned: report.resultsReturned, downloaded: report.downloaded.length, rejected: report.downloaded.length, reasons: [], error: message })
          continue
        }
        attempts.push({ query: step.query, kind: "validation", resultsReturned: report.resultsReturned, downloaded: report.downloaded.length, rejected: 0, reasons: [], error: `${message} The search text was used instead and this selection is uncertain.` })
        assignPhoto(options, spec, fallback, false, attempts, true)
        return { ok: true as const }
      }
      const rejected = scored.filter((item) => !item.subjectMatch || item.relevanceScore < settings.relevanceMinimum)
      const chosen = pickEligible(scored, settings.relevanceMinimum)
      attempts.push({
        query: step.query,
        kind: "validation",
        resultsReturned: report.resultsReturned,
        downloaded: report.downloaded.length,
        rejected: rejected.length,
        reasons: rejected.map((item) => item.rejectionReason || item.detectedSubject).filter(Boolean),
      })
      if (!chosen) continue
      assignPhoto(options, spec, chosen, false, attempts)
      return { ok: true as const }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Search failed"
      const kind = /openai/i.test(message) ? "validation" : /download/i.test(message) ? "download" : "api"
      attempts.push({ query: step.query, kind, resultsReturned: 0, downloaded: 0, rejected: 0, reasons: [], error: message })
    }
  }
  const fromCategory = categoryCache(spec, options.blockedUrls, settings.relevanceMinimum)
  const cachedChoice = fromCategory.length ? pickEligible(fromCategory, settings.relevanceMinimum) : null
  if (cachedChoice) {
    assignPhoto(options, spec, cachedChoice, true, attempts)
    return { ok: true as const }
  }
  const failed = failureLog(spec, attempts)
  updateSlot(options.slot.id, { selection_json: JSON.stringify(failed) })
  options.note("error", failed.error || `${spec.id} is incomplete.`)
  return { ok: false as const }
}

function reusableCache(spec: ImageSpec, query: string, blocked: Set<string>, relevanceMinimum: number) {
  const rows = listCachedImages(spec.category, query).filter((row) => fs.existsSync(absoluteCachePath(row.localPath)))
  const eligible = eligibleCacheRows(rows, spec.category, query, relevanceMinimum)
  return eligible
    .filter((row) => !row.remoteUrl || !blocked.has(row.remoteUrl))
    .map((row) => {
      const stored = rows.find((item) => item.remoteUrl === row.remoteUrl && item.query === row.query)
      return {
        item: stored!,
        category: spec.category,
        query,
        subjectMatch: true,
        relevanceScore: row.relevanceScore ?? 0,
        aestheticScore: row.aestheticScore ?? 0,
        qualityScore: row.qualityScore ?? 0,
        cropScore: row.cropScore ?? 0,
        detectedSubject: stored?.detectedSubject ?? "",
        rejectionReason: null,
      } satisfies ScoredCandidate<(typeof rows)[number]>
    })
}

async function downloadQuery(
  options: { job: Job; slot: ImageSlot; signal: AbortSignal; blockedUrls: Set<string> },
  spec: ImageSpec,
  query: string,
  poolSize: number
) {
  let items: unknown[]
  try {
    items = await actorItems(options, query, poolSize)
  } catch (error) {
    return emptyReport(error instanceof Error ? error.message : "Apify search failed")
  }
  if (isDemoDataset(items)) {
    return {
      resultsReturned: items.length,
      downloaded: [],
      downloadErrors: [],
      apiError: `Apify returned ${items.length} demo records for “${query}” and no Pinterest photographs. The actor's monthly run limit may be used up.`,
      demo: true,
    }
  }
  const source = items
  const downloaded: Downloaded[] = []
  const downloadErrors: string[] = []
  const seen = new Set<string>()
  let index = 0
  for (const item of source) {
    if (downloaded.length >= poolSize) break
    if (!item || typeof item !== "object") continue
    const photo = pinPhoto(item)
    if (!photo || seen.has(photo.url) || options.blockedUrls.has(photo.url)) continue
    const remoteUrl = photo.url
    seen.add(remoteUrl)
    options.blockedUrls.add(remoteUrl)
    const known = findCachedByUrl(spec.category, remoteUrl)
    if (known?.subjectMatch === false) {
      downloadErrors.push(`Already rejected: ${known.rejectionReason || known.detectedSubject || remoteUrl}`)
      continue
    }
    index += 1
    const relative = path.posix.join("pinterest", spec.key, `${Date.now()}-${index}.jpg`)
    const dest = resolveInside(options.job.project_id, relative)
    let saved = false
    for (const candidateUrl of pinImageCandidates(remoteUrl)) {
      try {
        await saveImageFromUrl(candidateUrl, dest, options.signal)
        const meta = await sharp(dest).metadata()
        const width = meta.width ?? 0
        const height = meta.height ?? 0
        if (!resolutionOk(width, height)) {
          downloadErrors.push(`Too small (${width}×${height}): ${candidateUrl}`)
          continue
        }
        downloaded.push({
          remoteUrl: candidateUrl,
          file: dest,
          width,
          height,
          title: photo.title,
          description: photo.description,
          pageUrl: photo.pageUrl,
        })
        saved = true
        break
      } catch (error) {
        downloadErrors.push(error instanceof Error ? error.message : "Download failed")
      }
    }
    if (!saved) downloadErrors.push(`Could not download ${remoteUrl}`)
  }
  return { resultsReturned: source.length, downloaded, downloadErrors, apiError: undefined as string | undefined, demo: false }
}

function emptyReport(apiError: string, resultsReturned = 0) {
  return { resultsReturned, downloaded: [] as Downloaded[], downloadErrors: [] as string[], apiError, demo: false }
}

async function actorItems(
  options: { job: Job; signal: AbortSignal },
  query: string,
  poolSize: number
) {
  const settings = getSettings()
  const result = await runActor({
    actor: settings.pinterestActor,
    projectId: options.job.project_id,
    signal: options.signal,
    input: pinterestActorInput(settings.pinterestActor, query, poolSize),
  })
  return result.items
}

async function validateDownloaded(
  options: { job: Job; signal: AbortSignal; aesthetic: string },
  spec: ImageSpec,
  query: string,
  downloaded: Downloaded[]
) {
  const raw = await completeJson({
    projectId: options.job.project_id,
    signal: options.signal,
    images: downloaded.map((item) => item.file),
    system:
      "You look at the attached photographs themselves. The image should visually communicate the assigned activity. It does not have to match the search query word for word. Reject birds, animals, landscapes, and other scenes that do not show the activity. Respond with JSON only.",
    prompt: `Label: ${spec.label}
Required subject: ${spec.requiredSubject}
Search query, for context only: ${query}
Aesthetic, secondary: ${options.aesthetic || "dark, muted, candid smartphone photography"}
The photographs are attached in order, starting at index 1. Judge the pixels, not a title or tag.
Return JSON { "evaluations": [{ "index": 1, "subject_match": true, "relevance_score": 0, "aesthetic_score": 0, "quality_score": 0, "crop_score": 0, "detected_subject": "what is actually in the photo", "rejection_reason": null }] }
subject_match is false only when the activity or concept is absent.
Scores are integers from 0 to 100. A related but imperfect photo can score 70–84. A bird, animal, or landscape with none of the subject stays below 50.
Include every image.`,
  })
  const parsed = evaluationSchema.safeParse(raw)
  if (!parsed.success) throw new Error(`Vision validation for ${spec.id} was not usable.`)
  const scored: Array<ScoredCandidate<Downloaded>> = []
  for (let index = 0; index < downloaded.length; index += 1) {
    const found = parsed.data.evaluations.find((item) => item.index === index + 1)
    const scores = normalizeScores(found)
    const approved = scores.subjectMatch && scores.relevanceScore >= 40
    saveCachedImage({
      category: spec.category,
      query,
      remoteUrl: downloaded[index].remoteUrl,
      sourcePath: downloaded[index].file,
      width: downloaded[index].width,
      height: downloaded[index].height,
      approved,
      scores: {
        subjectMatch: scores.subjectMatch,
        relevanceScore: scores.relevanceScore,
        aestheticScore: scores.aestheticScore,
        qualityScore: scores.qualityScore,
        cropScore: scores.cropScore,
        detectedSubject: scores.detectedSubject,
        rejectionReason: scores.rejectionReason,
      },
    })
    scored.push({ item: downloaded[index], category: spec.category, query, ...scores })
  }
  return scored
}

function metadataChoice(spec: ImageSpec, query: string, downloaded: Downloaded[]): ScoredCandidate<Downloaded> | null {
  const ignored = new Set(["aesthetic", "photography", "setup", "with", "from"])
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 3 && !ignored.has(word))
  const ranked = downloaded
    .map((item) => {
      const text = `${item.title} ${item.description}`.toLowerCase()
      return { item, hits: words.filter((word) => text.includes(word)).length }
    })
    .filter((row) => row.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.item.width * b.item.height - a.item.width * a.item.height)
  const best = ranked[0]
  if (!best) return null
  return {
    item: best.item,
    category: spec.category,
    query,
    subjectMatch: true,
    relevanceScore: 55,
    aestheticScore: 50,
    qualityScore: 50,
    cropScore: 50,
    detectedSubject: best.item.title || "Matched the search text because vision ranking was unavailable",
    rejectionReason: null,
  }
}

function assignPhoto<T extends { remoteUrl?: string | null; localPath?: string; file?: string }>(
  options: { job: Job; slot: ImageSlot; blockedUrls: Set<string>; note: (level: "info" | "error", message: string) => void },
  spec: ImageSpec,
  chosen: ScoredCandidate<T>,
  fromCache: boolean,
  attempts: SlotAttempt[],
  uncertain = false
) {
  const selection = assertSameSlot(
    { slotId: spec.id, category: spec.category },
    { ...chosen, slotId: spec.id, category: spec.category }
  )
  const source = fromCache ? absoluteCachePath(String(selection.item.localPath)) : String(selection.item.file)
  const relative = path.posix.join("selected", `${spec.key}.jpg`)
  fs.mkdirSync(path.dirname(resolveInside(options.job.project_id, relative)), { recursive: true })
  fs.copyFileSync(source, resolveInside(options.job.project_id, relative))
  const archived = selection.item as { pageUrl?: string | null }
  void archivePhotograph({
    file: resolveInside(options.job.project_id, relative),
    category: spec.category,
    query: selection.query,
    pageUrl: archived.pageUrl ?? null,
    imageUrl: selection.item.remoteUrl ?? null,
    relevance: selection.relevanceScore,
    assessment: uncertain ? `Uncertain: ${selection.detectedSubject}` : selection.detectedSubject,
  }).catch(() => undefined)
  const remoteUrl = selection.item.remoteUrl ?? null
  if (remoteUrl) options.blockedUrls.add(remoteUrl)
  const log: SlotSelectionLog = {
    slotId: spec.id,
    label: spec.label,
    category: spec.category,
    query: selection.query,
    retrieved: attempts.at(-1)?.downloaded ?? 0,
    rejected: attempts.at(-1)?.rejected ?? 0,
    fromCache,
    remoteUrl,
    localFile: relative,
    relevanceScore: selection.relevanceScore,
    aestheticScore: selection.aestheticScore,
    subjectMatch: selection.subjectMatch,
    detectedSubject: selection.detectedSubject,
    attempts,
    error: null,
    uncertain,
  }
  updateSlot(options.slot.id, {
    slot_id: spec.id,
    local_path: relative,
    remote_url: remoteUrl,
    source_type: "pinterest",
    score: selection.relevanceScore,
    attribution: remoteUrl,
    selection_json: JSON.stringify(log),
    search_queries: JSON.stringify(spec.queries),
  })
  options.note("info", `${spec.id} selected a ${spec.category} photograph (${selection.relevanceScore} relevance).`)
}

function assignHermit(
  options: { job: Job; slot: ImageSlot; replace: boolean; hermitChoice?: string | null; note: (level: "info" | "error", message: string) => void },
  spec: ImageSpec
) {
  if (!options.replace && options.slot.local_path && fs.existsSync(resolveInside(options.job.project_id, options.slot.local_path)) && options.slot.source_type === "upload") {
    options.note("info", `${spec.id} is using the uploaded Hermit screenshot.`)
    return
  }
  const assets = listHermitAssets()
  const current = options.slot.attribution?.startsWith("hermit:") ? options.slot.attribution.slice("hermit:".length) : null
  const asset = pickHermitAsset(assets, options.hermitChoice ?? "random", Math.random, options.replace ? current : null)
  const source = resolveHermitAsset(asset.relativePath)
  const relative = path.posix.join("reference", `hermit${path.extname(asset.name).toLowerCase()}`)
  fs.copyFileSync(source, resolveInside(options.job.project_id, relative))
  const log: SlotSelectionLog = {
    slotId: spec.id,
    label: spec.label,
    category: spec.category,
    query: null,
    retrieved: assets.length,
    rejected: 0,
    fromCache: false,
    remoteUrl: null,
    localFile: asset.relativePath,
    relevanceScore: null,
    aestheticScore: null,
    subjectMatch: true,
    detectedSubject: "Local Hermit asset",
    attempts: [],
    error: null,
  }
  updateSlot(options.slot.id, {
    slot_id: spec.id,
    local_path: relative,
    remote_url: null,
    source_type: "upload",
    attribution: `hermit:${asset.relativePath}`,
    selection_json: JSON.stringify(log),
  })
  options.note("info", `${spec.id} using local file ${asset.relativePath}`)
}

function failureLog(spec: ImageSpec, attempts: SlotAttempt[]): SlotSelectionLog {
  return {
    slotId: spec.id,
    label: spec.label,
    category: spec.category,
    query: attempts.at(-1)?.query ?? null,
    retrieved: attempts.reduce((sum, attempt) => sum + attempt.downloaded, 0),
    rejected: attempts.reduce((sum, attempt) => sum + attempt.rejected, 0),
    fromCache: false,
    remoteUrl: null,
    localFile: null,
    relevanceScore: null,
    aestheticScore: null,
    subjectMatch: false,
    detectedSubject: null,
    attempts,
    error: summarizeFailure(spec, attempts),
  }
}

function summarizeFailure(spec: ImageSpec, attempts: SlotAttempt[]) {
  if (!attempts.length) return `${spec.id} did not run a search.`
  const last = attempts[attempts.length - 1]
  const reasons = last.reasons.slice(0, 3).join("; ")
  return [
    `${spec.label} (${spec.id}) is incomplete after ${attempts.length} attempt${attempts.length === 1 ? "" : "s"}.`,
    `Last query: ${last.query}.`,
    `Kind: ${last.kind}.`,
    `Results ${last.resultsReturned}, downloaded ${last.downloaded}, rejected ${last.rejected}.`,
    last.error ? `Error: ${last.error}` : "",
    reasons ? `Rejections: ${reasons}` : "",
  ]
    .filter(Boolean)
    .join(" ")
}

function apiAttempt(query: string, error: string, resultsReturned = 0): SlotAttempt {
  return { query, kind: "api", resultsReturned, downloaded: 0, rejected: 0, reasons: [], error }
}

function categoryCache(spec: ImageSpec, blocked: Set<string>, relevanceMinimum: number) {
  const rows = listCachedImages(spec.category).filter((row) => fs.existsSync(absoluteCachePath(row.localPath)))
  return eligibleCategoryRows(rows, spec.category, relevanceMinimum)
    .filter((row) => !row.remoteUrl || !blocked.has(row.remoteUrl))
    .map((row) => {
      const stored = rows.find((item) => item.remoteUrl === row.remoteUrl && item.query === row.query)
      return {
        item: stored!,
        category: spec.category,
        query: row.query,
        subjectMatch: true,
        relevanceScore: row.relevanceScore ?? 0,
        aestheticScore: row.aestheticScore ?? 0,
        qualityScore: row.qualityScore ?? 0,
        cropScore: row.cropScore ?? 0,
        detectedSubject: stored?.detectedSubject ?? "",
        rejectionReason: null,
      } satisfies ScoredCandidate<(typeof rows)[number]>
    })
    .filter((candidate) => candidate.item)
}

function normalizeScores(found: z.infer<typeof evaluationSchema>["evaluations"][number] | undefined): SemanticScores {
  if (!found) {
    return {
      subjectMatch: false,
      relevanceScore: 0,
      aestheticScore: 0,
      qualityScore: 0,
      cropScore: 0,
      detectedSubject: "",
      rejectionReason: "The vision model did not score this image.",
    }
  }
  const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
  return {
    subjectMatch: found.subject_match,
    relevanceScore: clamp(found.relevance_score),
    aestheticScore: clamp(found.aesthetic_score),
    qualityScore: clamp(found.quality_score),
    cropScore: clamp(found.crop_score),
    detectedSubject: found.detected_subject,
    rejectionReason: found.subject_match ? found.rejection_reason ?? null : found.rejection_reason || "Required subject was not in the photograph.",
  }
}

export function readPillarConfig(projectId: string) {
  const file = path.join(projectDir(projectId), "pillars.json")
  if (!fs.existsSync(file)) return { aesthetic: "", hermitAsset: null as string | null }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { aesthetic?: string; hermitAsset?: string | null }
  return { aesthetic: parsed.aesthetic ?? "", hermitAsset: parsed.hermitAsset ?? null }
}
