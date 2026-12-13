import fs from "fs"
import path from "path"
import { platformForUrl } from "./apify"
import {
  activeJob,
  deleteProjectRecords,
  getCandidate,
  getProject,
  getSlide,
  insertCandidate,
  insertProject,
  insertSlide,
  insertSlot,
  listCandidates,
  listSlots,
  listSlides,
  now,
  updateProject,
  updateSlide,
  updateSlot,
} from "./db"
import { saveImageBuffer } from "./images"
import { ensureProjectFolders, projectDir, resolveInside, slideFileName, writeJson } from "./paths"
import { imageSpec } from "./image-registry"
import { assertLibraryReady } from "./local-library"
import { FOUR_PILLARS } from "./templates/four-pillars"
import { rerenderSlide } from "./pipeline"
import { cancelProject, enqueue } from "./queue"
import { getSettings } from "./settings"
import { isActiveStatus, type Placement, type Project } from "./types"

export function createProjectFromUrl(rawUrl: string, title?: string) {
  const source = platformForUrl(rawUrl)
  const settings = getSettings()
  const id = crypto.randomUUID()
  const stamp = now()
  ensureProjectFolders(id)
  insertProject(blankProject(id, title?.trim() || titleFromUrl(source.url), stamp, settings.aspectRatio, {
    source_url: source.url,
    platform: source.platform,
    stage: "extract",
  }))
  enqueue(id, "extract")
  return getProject(id)
}

export async function createProjectFromImages(files: File[], title?: string) {
  if (!files.length) throw new Error("Add at least one slide image.")
  if (files.length > 20) throw new Error("Upload 20 slides or fewer.")
  const settings = getSettings()
  const id = crypto.randomUUID()
  const stamp = now()
  ensureProjectFolders(id)
  insertProject(
    blankProject(id, title?.trim() || "Uploaded slideshow", stamp, settings.aspectRatio, {
      source_url: null,
      platform: "upload",
      stage: "analyze",
    })
  )

  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]
      if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not an image.`)
      if (file.size > 20_000_000) throw new Error(`${file.name} is larger than 20MB.`)
      const position = index + 1
      const relative = path.posix.join("reference", slideFileName(position, "jpg"))
      await saveImageBuffer(Buffer.from(await file.arrayBuffer()), resolveInside(id, relative))
      insertSlide(blankSlide(id, position, relative))
    }
  } catch (error) {
    deleteProjectRecords(id)
    throw error
  }

  enqueue(id, "analyze")
  return getProject(id)
}

export async function createFourPillars(input: {
  title?: string
  hook: string
  subtitle: string
  aspect: "3:4" | "9:16"
  aesthetic: string
  variations: number
  portrait?: Buffer
  hermit?: Buffer
  hermitFilename?: string
  hermitAsset?: string | null
}) {
  assertLibraryReady()
  const count = Math.min(100, Math.max(1, Math.round(input.variations || 1)))
  const baseTitle = input.title?.trim() || "Four Pillars"
  const projects = []
  let firstId: string | null = null
  for (let index = 0; index < count; index += 1) {
    const project = await insertPillarProject(
      { ...input, title: index === 0 ? baseTitle : `${baseTitle} · variation ${index}` },
      firstId,
      index
    )
    if (index === 0) firstId = project.id
    projects.push(project)
  }
  return projects
}

async function insertPillarProject(
  input: {
    title?: string
    hook: string
    subtitle: string
    aspect: "3:4" | "9:16"
    aesthetic: string
    portrait?: Buffer
    hermit?: Buffer
    hermitFilename?: string
    hermitAsset?: string | null
  },
  variationOf: string | null,
  variationIndex: number
) {
  const id = crypto.randomUUID()
  const stamp = now()
  ensureProjectFolders(id)
  writeJson(path.join(projectDir(id), "pillars.json"), { aesthetic: input.aesthetic, hermitAsset: null, source: "local-library" })
  insertProject({
    id,
    title: input.title?.trim() || "Four Pillars",
    source_url: null,
    platform: "template",
    status: "queued",
    stage: "discover",
    progress: 0,
    message: "Queued",
    error: null,
    variation_of: variationOf,
    variation_index: variationIndex,
    template: "four-pillars",
    aspect_ratio: input.aspect,
    created_at: stamp,
    updated_at: stamp,
  })
  for (const slide of FOUR_PILLARS.slides) {
    insertSlide({
      id: crypto.randomUUID(),
      project_id: id,
      position: slide.position,
      role: slide.layout,
      reference_path: null,
      on_screen_text: null,
      visual_description: null,
      search_queries: null,
      headline: slide.position === 1 ? input.hook : slide.headline,
      body: slide.position === 1 ? input.subtitle : "",
      placement: "center",
      selected_path: null,
      output_path: null,
      score: null,
      score_reason: null,
    })
    for (const slot of slide.slots) {
      const spec = imageSpec(slot.key)
      const slotRowId = crypto.randomUUID()
      insertSlot({
        id: slotRowId,
        project_id: id,
        slide_position: slide.position,
        slot_key: slot.key,
        label: slot.label,
        source_type: "library",
        search_queries: JSON.stringify([]),
        local_path: null,
        remote_url: null,
        attribution: null,
        score: null,
        crop_x: slot.cropX ?? 0.5,
        crop_y: slot.cropY ?? (slot.key === "portrait" ? 0.4 : 0.5),
      })
      updateSlot(slotRowId, { slot_id: spec.id })
    }
  }
  enqueue(id, "discover")
  const project = getProject(id)
  if (!project) throw new Error("Could not create the Four Pillars project.")
  return project
}

export function cloneProject(sourceId: string, variation: boolean, variationIndex?: number) {
  const source = getProject(sourceId)
  if (!source) throw new Error("Project not found.")
  const slides = listSlides(sourceId)
  if (!slides.length) throw new Error("This project has no slides to copy yet.")
  const id = crypto.randomUUID()
  const stamp = now()
  fs.cpSync(projectDir(sourceId), projectDir(id), { recursive: true })
  const nextIndex = variation ? variationIndex ?? source.variation_index + 1 : source.variation_index
  const rendered = slides.length > 0 && slides.every((slide) => slide.output_path)
  insertProject({
    ...source,
    id,
    title: variation ? `${stripVariation(source.title)} · variation ${nextIndex}` : `${source.title} copy`,
    status: variation ? "queued" : rendered ? "ready" : isActiveStatus(source.status) ? "interrupted" : source.status,
    stage: variation ? (source.template === "four-pillars" ? "discover" : "generate") : source.stage,
    progress: variation ? 0 : source.progress,
    message: variation ? "Queued" : "Duplicated",
    error: null,
    variation_of: variation ? source.id : source.variation_of,
    variation_index: nextIndex,
    created_at: stamp,
    updated_at: stamp,
  })
  for (const slide of slides) insertSlide({ ...slide, id: crypto.randomUUID(), project_id: id })
  for (const candidate of listCandidates(sourceId)) {
    insertCandidate({ ...candidate, id: crypto.randomUUID(), project_id: id })
  }
  for (const slot of listSlots(sourceId)) {
    insertSlot({ ...slot, id: crypto.randomUUID(), project_id: id })
  }
  if (variation) enqueue(id, source.template === "four-pillars" ? "discover" : "generate")
  return getProject(id)
}

export function resumeProject(projectId: string, fromStage?: Project["stage"]) {
  const project = getProject(projectId)
  if (!project) throw new Error("Project not found.")
  const stage = fromStage ?? project.stage
  if ((stage === "extract" && project.platform === "upload") || (stage === "extract" && !project.source_url)) {
    enqueue(projectId, "analyze")
  } else {
    enqueue(projectId, stage)
  }
  return getProject(projectId)
}

export function removeProject(id: string) {
  if (!getProject(id)) return
  if (activeJob(id)) cancelProject(id)
  deleteProjectRecords(id)
}

export async function saveSlideEdits(
  projectId: string,
  position: number,
  input: { headline: string; body: string; placement: Placement; candidateId?: string }
) {
  if (activeJob(projectId)) throw new Error("Wait for generation to finish before editing.")
  const project = getProject(projectId)
  if (project?.template === "four-pillars") {
    const slide = getSlide(projectId, position)
    if (!slide) throw new Error("Slide not found.")
    updateSlide(slide.id, { headline: input.headline, body: input.body, placement: input.placement })
    const { renderProjectSlide } = await import("./pillars-pipeline")
    await renderProjectSlide(projectId, position)
    updateProject(projectId, { status: "ready", message: `Updated slide ${position}`, error: null })
    return getSlide(projectId, position)
  }
  const slide = getSlide(projectId, position)
  if (!slide) throw new Error("Slide not found.")
  let selected = slide.selected_path
  if (input.candidateId) {
    const candidate = getCandidate(input.candidateId)
    if (!candidate || candidate.project_id !== projectId || candidate.slide_position !== position) {
      throw new Error("That image does not belong to this slide.")
    }
    selected = path.posix.join("selected", slideFileName(position, "jpg"))
    fs.copyFileSync(resolveInside(projectId, candidate.local_path), resolveInside(projectId, selected))
  }
  if (!selected && slide.reference_path) {
    selected = path.posix.join("selected", slideFileName(position, "jpg"))
    fs.copyFileSync(resolveInside(projectId, slide.reference_path), resolveInside(projectId, selected))
  }
  updateSlide(slide.id, {
    headline: input.headline,
    body: input.body,
    placement: input.placement,
    selected_path: selected,
  })
  await rerenderSlide(projectId, position)
  const slides = listSlides(projectId)
  if (slides.length > 0 && slides.every((entry) => entry.output_path)) {
    updateProject(projectId, { status: "ready", stage: "render", progress: 100, message: `Updated slide ${position}`, error: null })
  } else {
    updateProject(projectId, { message: `Updated slide ${position}`, error: null })
  }
  return getSlide(projectId, position)
}

function blankProject(
  id: string,
  title: string,
  stamp: string,
  aspectRatio: Project["aspect_ratio"],
  extra: Pick<Project, "source_url" | "platform" | "stage">
): Project {
  return {
    id,
    title,
    source_url: extra.source_url,
    platform: extra.platform,
    status: "queued",
    stage: extra.stage,
    progress: 0,
    message: "Queued",
    error: null,
    variation_of: null,
    variation_index: 0,
    template: "viral",
    aspect_ratio: aspectRatio,
    created_at: stamp,
    updated_at: stamp,
  }
}

function blankSlide(projectId: string, position: number, referencePath: string) {
  return {
    id: crypto.randomUUID(),
    project_id: projectId,
    position,
    role: null,
    reference_path: referencePath,
    on_screen_text: null,
    visual_description: null,
    search_queries: null,
    headline: null,
    body: null,
    placement: "bottom" as const,
    selected_path: null,
    output_path: null,
    score: null,
    score_reason: null,
  }
}

function stripVariation(title: string) {
  return title.replace(/ · variation \d+$/, "")
}

function titleFromUrl(url: string) {
  try {
    const parsed = new URL(url)
    const parts = parsed.pathname.split("/").filter(Boolean).slice(-2)
    return parts.join(" / ") || parsed.hostname
  } catch {
    return "Untitled slideshow"
  }
}
