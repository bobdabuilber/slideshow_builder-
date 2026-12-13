import { assertActive, sleep } from "./errors"
import { recordApifySpend } from "./spend"

type ActorResult = {
  items: unknown[]
  usageUsd: number
}

export async function runActor(options: {
  actor: string
  input: unknown
  projectId: string
  signal: AbortSignal
}) {
  const token = process.env.APIFY_TOKEN
  if (!token) {
    throw new Error("APIFY_TOKEN is missing from .env.local. Add it and restart npm run dev.")
  }

  assertActive(options.signal)
  const actorId = encodeActor(options.actor)
  const start = await fetch(`https://api.apify.com/v2/acts/${actorId}/runs?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(options.input),
    signal: options.signal,
  })
  if (!start.ok) {
    const text = await start.text()
    throw new Error(`Apify could not start ${options.actor} (${start.status}): ${text.slice(0, 900)}`)
  }

  const started = (await start.json()) as { data?: { id?: string; defaultDatasetId?: string } }
  const runId = started.data?.id
  const datasetId = started.data?.defaultDatasetId
  if (!runId || !datasetId) {
    throw new Error(`Apify started ${options.actor} without a run id.`)
  }

  for (let attempt = 0; attempt < 150; attempt += 1) {
    await sleep(2000, options.signal)
    const res = await fetch(
      `https://api.apify.com/v2/actor-runs/${runId}?token=${encodeURIComponent(token)}`,
      { signal: options.signal }
    )
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Apify run status failed (${res.status}): ${text.slice(0, 700)}`)
    }
    const json = (await res.json()) as {
      data?: { status?: string; statusMessage?: string; usageTotalUsd?: number }
    }
    const status = json.data?.status
    if (status === "SUCCEEDED") {
      const itemsRes = await fetch(
        `https://api.apify.com/v2/datasets/${datasetId}/items?token=${encodeURIComponent(token)}&clean=true`,
        { signal: options.signal }
      )
      if (!itemsRes.ok) {
        const text = await itemsRes.text()
        throw new Error(`Apify dataset read failed (${itemsRes.status}): ${text.slice(0, 700)}`)
      }
      const items = (await itemsRes.json()) as unknown[]
      const usageUsd = Number(json.data?.usageTotalUsd ?? 0)
      recordApifySpend(options.projectId, options.actor, usageUsd)
      return { items: Array.isArray(items) ? items : [], usageUsd } satisfies ActorResult
    }
    if (status === "FAILED" || status === "ABORTED" || status === "TIMED-OUT") {
      throw new Error(
        `Apify actor ${options.actor} ${status}: ${json.data?.statusMessage || "No status message was returned."}`
      )
    }
  }

  await fetch(`https://api.apify.com/v2/actor-runs/${runId}/abort?token=${encodeURIComponent(token)}`, {
    method: "POST",
  }).catch(() => undefined)
  throw new Error(`Apify actor ${options.actor} timed out after 5 minutes.`)
}

export function collectImageUrls(value: unknown) {
  const found: string[] = []
  walk(value, found, 0)
  return uniqueUrls(found.filter((url) => !isTiny(url)))
}

export function bestImageUrl(value: unknown) {
  const preferred = preferredPinUrl(value)
  if (preferred) return preferred
  const urls = collectImageUrls(value)
  return [...urls].sort((a, b) => imageScore(b) - imageScore(a))[0] ?? null
}

export function pinterestActorInput(actor: string, query: string, limit: number) {
  if (actor.includes("thescrappa")) return { queries: [query], query, limit }
  return {
    search: query,
    startUrls: [`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`],
    maxItems: limit,
    endPage: 1,
    getDetails: false,
    includeComments: false,
    includeCommentReplies: false,
    includeUserInfoOnly: false,
    customMapFunction: "(object) => { return {...object} }",
  }
}

export type PinPhoto = {
  url: string
  pageUrl: string | null
  title: string
  description: string
  width: number | null
  height: number | null
}

export function pinPhoto(value: unknown): PinPhoto | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const url = preferredPinUrl(record) ?? bestImageUrl(record)
  if (!url || isTiny(url)) return null
  const images = record.images
  const orig = images && typeof images === "object" ? (images as Record<string, { width?: number; height?: number }>).orig : null
  return {
    url,
    pageUrl: typeof record.pin_url === "string" ? record.pin_url : typeof record.url === "string" && record.url.includes("pinterest.com") ? record.url : null,
    title: typeof record.title === "string" ? record.title : typeof record.grid_title === "string" ? record.grid_title : "",
    description: typeof record.description === "string" ? record.description : "",
    width: typeof record.image_width === "number" ? record.image_width : orig?.width ?? null,
    height: typeof record.image_height === "number" ? record.image_height : orig?.height ?? null,
  }
}

function preferredPinUrl(value: unknown) {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const images = record.images
  const orig = images && typeof images === "object" ? (images as Record<string, { url?: string }>).orig?.url : null
  const sized = images && typeof images === "object" ? (images as Record<string, { url?: string }>)["736x"]?.url : null
  const direct = typeof record.image_url === "string" ? record.image_url : null
  return [orig, direct, sized].find((url) => url && isImageUrl(url) && !isTiny(url)) ?? null
}

export function slideImageUrls(item: Record<string, unknown>) {
  const childUrls = records(item.childPosts)
    .map((child) => firstString(child.displayUrl, child.display_url, child.url))
    .filter((url): url is string => Boolean(url))
  if (childUrls.length > 1) return uniqueUrls(childUrls)

  const slideshow = [...records(item.slideshowImageLinks), ...records(item.imageLinks)]
  const slideshowUrls = slideshow
    .map((entry) => firstString(entry.downloadLink, entry.tiktokLink, entry.url, entry.imageUrl))
    .filter((url): url is string => Boolean(url && isImageUrl(url)))
  if (slideshowUrls.length) return uniqueUrls(slideshowUrls)

  const imageList = item.images
  if (Array.isArray(imageList) && imageList.length > 1) {
    const urls = imageList
      .map((entry) => {
        if (typeof entry === "string") return entry
        if (entry && typeof entry === "object") {
          const record = entry as Record<string, unknown>
          return firstString(record.url, record.displayUrl, record.src)
        }
        return null
      })
      .filter((url): url is string => Boolean(url && isImageUrl(url)))
    if (urls.length) return uniqueUrls(urls)
  }

  const cover = firstString(item.displayUrl, item.imageUrl, item.coverUrl, item.thumbnailUrl)
  if (cover && isImageUrl(cover)) return [cover]
  return collectImageUrls(item).slice(0, 12)
}

export function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

function records(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
}

function uniqueUrls(urls: string[]) {
  const unique: string[] = []
  const seen = new Set<string>()
  for (const url of urls) {
    const key = url.split("?")[0]
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(url)
  }
  return unique
}

function isTiny(url: string) {
  return /s150x150|s100x100|s50x50|s64x64|30x30|75x75|profile_pic|avatar/i.test(url)
}

function walk(value: unknown, found: string[], depth: number) {
  if (depth > 7 || value == null) return
  if (typeof value === "string") {
    if (isImageUrl(value)) found.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const entry of value) walk(entry, found, depth + 1)
    return
  }
  if (typeof value === "object") {
    for (const entry of Object.values(value)) walk(entry, found, depth + 1)
  }
}

function isImageUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return false
  if (/\.(mp4|mov|m3u8|mp3|webm)(\?|$)/i.test(value)) return false
  return /pinimg\.com|cdninstagram|fbcdn\.net|tiktokcdn|images\.pexels|(\.jpe?g|\.png|\.webp)(\?|$)/i.test(value)
}

function imageScore(url: string) {
  if (/\/originals\//.test(url)) return 5
  if (/736x|1080x|large2x|original/.test(url)) return 4
  if (/474x|564x|large/.test(url)) return 3
  if (/236x|small/.test(url)) return 1
  return 2
}

export function encodeActor(id: string) {
  return encodeURIComponent(id.includes("~") ? id : id.replace("/", "~"))
}

export function platformForUrl(input: string) {
  let url: URL
  try {
    url = new URL(input.includes("://") ? input : `https://${input}`)
  } catch {
    throw new Error("Paste a full Instagram or TikTok slideshow URL.")
  }
  const host = url.hostname.replace(/^www\./, "")
  if (host === "instagram.com") return { platform: "instagram" as const, url: url.toString() }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return { platform: "tiktok" as const, url: url.toString() }
  throw new Error("Paste an Instagram or TikTok slideshow URL. Other links can be rebuilt by uploading the slide images.")
}
