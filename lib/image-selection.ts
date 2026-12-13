export type SemanticScores = {
  subjectMatch: boolean
  relevanceScore: number
  aestheticScore: number
  qualityScore: number
  cropScore: number
  detectedSubject: string
  rejectionReason: string | null
}

export type ScoredCandidate<T> = SemanticScores & {
  item: T
  category: string
  query: string
}

export type CacheRow = {
  category: string
  query: string
  remoteUrl: string | null
  subjectMatch: boolean | null
  relevanceScore: number | null
  aestheticScore: number | null
  qualityScore: number | null
  cropScore: number | null
  approved: boolean
}

export const SCORE_WEIGHTS = {
  relevance: 0.6,
  aesthetic: 0.2,
  quality: 0.1,
  crop: 0.1,
} as const

export function weightedScore(scores: Pick<SemanticScores, "relevanceScore" | "aestheticScore" | "qualityScore" | "cropScore">) {
  return (
    scores.relevanceScore * SCORE_WEIGHTS.relevance +
    scores.aestheticScore * SCORE_WEIGHTS.aesthetic +
    scores.qualityScore * SCORE_WEIGHTS.quality +
    scores.cropScore * SCORE_WEIGHTS.crop
  )
}

export function passesSemantic(scores: SemanticScores, relevanceMinimum: number) {
  if (!scores.subjectMatch) return false
  if (scores.relevanceScore < relevanceMinimum) return false
  return true
}

export function pickEligible<T>(candidates: Array<ScoredCandidate<T>>, relevanceMinimum: number, random = Math.random) {
  const related = candidates.filter((candidate) => candidate.subjectMatch)
  const preferred = related.filter((candidate) => candidate.relevanceScore >= relevanceMinimum)
  const passing = preferred.length ? preferred : related.filter((candidate) => candidate.relevanceScore >= 40)
  if (!passing.length) return null
  const best = Math.max(...passing.map((candidate) => weightedScore(candidate)))
  const band = passing.filter((candidate) => weightedScore(candidate) >= best - 5)
  const index = Math.min(band.length - 1, Math.floor(random() * band.length))
  return band[index]
}

export function queriesToTry(queries: string[], retryLimit: number) {
  const unique: string[] = []
  for (const query of queries) {
    const normalized = normalizeQuery(query)
    if (!normalized || unique.includes(normalized)) continue
    unique.push(normalized)
    if (unique.length >= retryLimit) break
  }
  return unique
}

export function normalizeQuery(query: string) {
  return query.trim().toLowerCase().replace(/\s+/g, " ")
}

export function cacheKey(category: string, query: string) {
  return `${category}::${normalizeQuery(query)}`
}

export function searchPlan(input: { slotKey: string; queries: string[]; broader: string[]; retryLimit: number }) {
  const primary = queriesToTry(input.queries, input.retryLimit).filter((query) => !isInternalName(query, input.slotKey))
  const extra = queriesToTry(input.broader, 3).filter(
    (query) => !primary.includes(query) && !isInternalName(query, input.slotKey)
  )
  return [
    ...primary.map((query, index) => ({ query, pool: index === 0 ? 6 : 10, phase: "primary" as const })),
    ...extra.map((query) => ({ query, pool: 14, phase: "broader" as const })),
  ]
}

export function isInternalName(query: string, slotKey: string) {
  const normalized = normalizeQuery(query)
  const key = normalizeQuery(slotKey)
  const spaced = normalizeQuery(slotKey.replace(/-/g, " "))
  return normalized === key || normalized === spaced
}

export function pinImageCandidates(url: string) {
  const upgraded = url.replace(/https:\/\/i\.pinimg\.com\/\d+x\//i, "https://i.pinimg.com/originals/")
  return upgraded === url ? [url] : [upgraded, url]
}

export function eligibleCategoryRows(rows: CacheRow[], category: string, relevanceMinimum: number) {
  return rows.filter((row) => row.category === category && cacheRowPasses(row, relevanceMinimum))
}

function cacheRowPasses(row: CacheRow, relevanceMinimum: number) {
  if (!row.approved || row.subjectMatch == null || row.relevanceScore == null) return false
  return passesSemantic(
    {
      subjectMatch: row.subjectMatch,
      relevanceScore: row.relevanceScore,
      aestheticScore: row.aestheticScore ?? 0,
      qualityScore: row.qualityScore ?? 0,
      cropScore: row.cropScore ?? 0,
      detectedSubject: "",
      rejectionReason: null,
    },
    relevanceMinimum
  )
}

export function eligibleCacheRows(rows: CacheRow[], category: string, query: string, relevanceMinimum: number) {
  const wanted = normalizeQuery(query)
  return rows.filter((row) => row.category === category && normalizeQuery(row.query) === wanted && cacheRowPasses(row, relevanceMinimum))
}

export function needsRevalidation(row: CacheRow) {
  return row.subjectMatch == null || row.relevanceScore == null
}

export function assertSameSlot<T extends { slotId: string; category: string }>(expected: { slotId: string; category: string }, selection: T) {
  if (selection.slotId !== expected.slotId || selection.category !== expected.category) {
    throw new Error(`Image for ${selection.slotId} was assigned to ${expected.slotId}.`)
  }
  return selection
}

export async function mapIndexed<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>) {
  const results = new Array<R>(items.length)
  let cursor = 0
  const count = Math.max(1, Math.min(limit, items.length))
  async function run() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: count }, () => run()))
  return results
}

export function resolutionOk(width: number, height: number, minimum = 640) {
  return width >= minimum && height >= minimum
}

export function isDemoDataset(items: unknown[]) {
  return items.length > 0 && items.every((item) => Boolean(item && typeof item === "object" && (item as { demo?: boolean }).demo === true))
}
