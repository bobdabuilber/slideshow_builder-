export const STAGES = ["extract", "analyze", "discover", "rank", "generate", "render"] as const

export type Stage = (typeof STAGES)[number]

export type AspectRatio = "4:5" | "9:16" | "1:1" | "3:4"

export type ProjectTemplate = "viral" | "four-pillars"

export type Placement = "top" | "center" | "bottom"

export type ProjectStatus =
  | "queued"
  | "extracting"
  | "analyzing"
  | "discovering"
  | "ranking"
  | "generating"
  | "rendering"
  | "ready"
  | "failed"
  | "cancelled"
  | "interrupted"

export type Project = {
  id: string
  title: string
  source_url: string | null
  platform: string
  status: ProjectStatus
  stage: Stage
  progress: number
  message: string | null
  error: string | null
  variation_of: string | null
  variation_index: number
  template: ProjectTemplate
  aspect_ratio: AspectRatio
  created_at: string
  updated_at: string
  slide_count?: number
}

export type Slide = {
  id: string
  project_id: string
  position: number
  role: string | null
  reference_path: string | null
  on_screen_text: string | null
  visual_description: string | null
  search_queries: string | null
  headline: string | null
  body: string | null
  placement: Placement | null
  selected_path: string | null
  output_path: string | null
  score: number | null
  score_reason: string | null
}

export type Candidate = {
  id: string
  project_id: string
  slide_position: number
  source: string
  remote_url: string | null
  local_path: string
  query: string | null
  score: number | null
  reason: string | null
  slot_key?: string | null
}

export type ImageSlot = {
  id: string
  project_id: string
  slide_position: number
  slot_key: string
  label: string | null
  source_type: "pinterest" | "upload" | "pexels" | "openai" | "library"
  search_queries: string | null
  local_path: string | null
  remote_url: string | null
  attribution: string | null
  score: number | null
  crop_x: number
  crop_y: number
  slot_id?: string | null
  selection_json?: string | null
}

export type Job = {
  id: string
  project_id: string
  from_stage: Stage
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "interrupted"
  progress: number
  message: string | null
  error: string | null
  created_at: string
  updated_at: string
  started_at: string | null
  finished_at: string | null
}

export type StudioEvent = {
  id: number
  project_id: string
  job_id: string | null
  level: "info" | "error"
  message: string
  created_at: string
}

export type Settings = {
  openaiModel: string
  pinterestResultsPerSlide: number
  queriesPerSlide: number
  similarityThreshold: number
  maxImageCandidates: number
  aspectRatio: AspectRatio
  font: string
  brandGuidelines: string
  defaultCta: string
  spendingLimitUsd: number
  exportDirectory: string
  instagramActor: string
  tiktokActor: string
  pinterestActor: string
  relevanceMinimum: number
  searchRetryLimit: number
  imageConcurrency: number
}

export type Analysis = {
  formulaName: string
  hookPattern: string
  narrativeArc: string
  visualStyle: string
  whyItWorks: string
  slides: Array<{
    index: number
    role: string
    onScreenText: string
    visualDescription: string
    searchQueries: string[]
  }>
}

export const ACTIVE_STATUSES: ProjectStatus[] = [
  "queued",
  "extracting",
  "analyzing",
  "discovering",
  "ranking",
  "generating",
  "rendering",
]

export function isActiveStatus(status: string) {
  return (ACTIVE_STATUSES as string[]).includes(status)
}
