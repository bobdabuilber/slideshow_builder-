import fs from "fs"
import path from "path"
import {
  addEvent,
  getJob,
  getProject,
  getSlot,
  listSlots,
  now,
  updateJob,
  updateProject,
  updateSlide,
  updateSlot,
  getSlide,
  listSlides,
} from "./db"
import { CancelledError, assertActive } from "./errors"
import { projectDir, resolveInside, writeJson } from "./paths"
import { renderGridSlide, renderHookSlide } from "./render-pillars"
import {
  folderForSlot,
  libraryFileFromAttribution,
  pickReplacement,
  pickSlideshowSelection,
  resolveLibraryFile,
} from "./local-library"
import { FOUR_PILLARS, pillarSlide, sortPillarSlots } from "./templates/four-pillars"
import type { Job } from "./types"

export async function runFourPillars(job: Job, signal: AbortSignal) {
  const stages = ["discover", "rank", "render"] as const
  const requested = stages.includes(job.from_stage as (typeof stages)[number]) ? job.from_stage : "discover"
  const start = stages.indexOf(requested as (typeof stages)[number])
  for (const stage of stages.slice(start)) {
    checkpoint(job.id, signal)
    if (stage === "discover") await discover(job, signal)
    if (stage === "rank") await rank(job, signal)
    if (stage === "render") await renderAll(job, signal)
  }
  checkpoint(job.id, signal)
  const missing = listSlots(job.project_id).filter((slot) => !slot.local_path)
  const rendered = listSlides(job.project_id).filter((slide) => slide.output_path)
  if (!missing.length) {
    updateProject(job.project_id, { status: "ready", stage: "render", progress: 100, message: "Four Pillars ready", error: null })
    note(job, "info", "Four Pillars slideshow ready")
    return
  }
  const summary = missing
    .map((slot) => {
      try {
        return `Cannot generate slideshow: the ${folderForSlot(slot.slot_key)} photograph for ${slot.label || slot.slot_key} was not saved.`
      } catch {
        return `Cannot generate slideshow: ${slot.slot_key} has no photograph.`
      }
    })
    .join("\n")
  updateProject(job.project_id, {
    status: rendered.length ? "ready" : "failed",
    stage: "render",
    progress: Math.round(((listSlots(job.project_id).length - missing.length) / Math.max(1, listSlots(job.project_id).length)) * 100),
    message: summary,
    error: rendered.length ? null : summary,
  })
  note(job, "error", summary)
}

export async function regenerateSlot(projectId: string, slotKey: string, signal = new AbortController().signal) {
  const project = requireProject(projectId)
  const slot = getSlot(projectId, slotKey)
  if (!slot) throw new Error("That image slot does not exist.")
  assertActive(signal)
  const others = listSlots(projectId)
    .filter((item) => item.slot_key !== slotKey)
    .map((item) => libraryFileFromAttribution(item.attribution))
    .filter((item): item is string => Boolean(item))
  const current = libraryFileFromAttribution(slot.attribution)
  const next = pickReplacement(slotKey, others, current)
  assignLibraryFile(projectId, slot, next)
  await renderProjectSlide(projectId, slot.slide_position)
  updateProject(project.id, { message: `Replaced ${slot.label || slot.slot_key} from ${folderForSlot(slotKey)}`, error: null })
}

export async function renderProjectSlide(projectId: string, position: number) {
  const project = requireProject(projectId)
  const slide = getSlide(projectId, position)
  const def = pillarSlide(position)
  const slots = listSlots(projectId).filter((slot) => slot.slide_position === position)
  const ordered = def.slots.map((entry) => {
    const slot = slots.find((item) => item.slot_key === entry.key)
    if (!slot?.local_path) throw new Error(`Slide ${position} is missing the ${entry.label || entry.key} image.`)
    return slot
  })
  const dest = path.posix.join("generated", def.file)
  const fullDest = resolveInside(projectId, dest)
  const aspect = project.aspect_ratio === "9:16" ? "9:16" : "3:4"
  if (def.layout === "hook") {
    const portrait = ordered[0]
    const collage = ordered.slice(1, 4)
    await renderHookSlide({
      portraitPath: resolveInside(projectId, portrait.local_path!),
      collagePaths: collage.map((slot) => resolveInside(projectId, slot.local_path!)) as [string, string, string],
      crops: [portrait, ...collage].map((slot) => ({ x: slot.crop_x, y: slot.crop_y })),
      headline: slide?.headline || def.headline,
      subtitle: slide?.body || def.subtitle,
      destPath: fullDest,
      aspect,
    })
  } else {
    await renderGridSlide({
      paths: ordered.map((slot) => resolveInside(projectId, slot.local_path!)) as [string, string, string, string],
      crops: ordered.map((slot) => ({ x: slot.crop_x, y: slot.crop_y })),
      labels: ordered.map((slot) => slot.label || "") as [string, string, string, string],
      headline: slide?.headline || def.headline,
      destPath: fullDest,
      aspect,
    })
  }
  fs.copyFileSync(fullDest, resolveInside(projectId, path.posix.join("exports", def.file)))
  if (slide) updateSlide(slide.id, { output_path: dest, headline: slide.headline, body: slide.body })
  writeManifest(projectId)
}

async function discover(job: Job, signal: AbortSignal) {
  updateProject(job.project_id, { status: "discovering", stage: "discover", message: "Choosing photographs from the local library", error: null })
  checkpoint(job.id, signal)
  const selection = pickSlideshowSelection()
  const slots = sortPillarSlots(listSlots(job.project_id))
  slots.forEach((slot, index) => {
    const file = selection[slot.slot_key]
    if (!file) throw new Error(`Cannot generate slideshow: no image folder is assigned to ${slot.slot_key}.`)
    assignLibraryFile(job.project_id, slot, file)
    progress(job, Math.round(((index + 1) / slots.length) * 70), `Selected ${index + 1} of ${slots.length} from ${folderForSlot(slot.slot_key)}`)
  })
  note(job, "info", "Selected every photograph from the local image library.")
}

function assignLibraryFile(projectId: string, slot: { id: string; slot_key: string; label: string | null }, relativeFile: string) {
  const source = resolveLibraryFile(relativeFile)
  const extension = path.extname(source).toLowerCase() || ".jpg"
  const relative = path.posix.join("selected", `${slot.slot_key}${extension}`)
  const destination = resolveInside(projectId, relative)
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.copyFileSync(source, destination)
  updateSlot(slot.id, {
    source_type: "library",
    local_path: relative,
    remote_url: null,
    attribution: `library:${relativeFile}`,
    selection_json: JSON.stringify({
      folder: folderForSlot(slot.slot_key),
      file: relativeFile,
      label: slot.label,
      error: null,
    }),
  })
}

async function rank(job: Job, signal: AbortSignal) {
  updateProject(job.project_id, { status: "ranking", stage: "rank", error: null })
  checkpoint(job.id, signal)
  const missing = listSlots(job.project_id).filter((slot) => !slot.local_path || !fs.existsSync(resolveInside(job.project_id, slot.local_path)))
  if (missing.length) note(job, "error", `Incomplete: ${missing.map((slot) => slot.slot_id || slot.slot_key).join(", ")}`)
  else note(job, "info", "Every slot has a photograph from its assigned folder.")
}

async function renderAll(job: Job, signal: AbortSignal) {
  updateProject(job.project_id, { status: "rendering", stage: "render", error: null })
  for (const slide of FOUR_PILLARS.slides) {
    checkpoint(job.id, signal)
    progress(job, 82 + slide.position * 3, `Rendering ${slide.file}`)
    try {
      await renderProjectSlide(job.project_id, slide.position)
    } catch (error) {
      note(job, "error", `${slide.file} was left incomplete: ${error instanceof Error ? error.message : "missing image"}`)
    }
  }
}

function writeManifest(projectId: string) {
  const project = requireProject(projectId)
  writeJson(path.join(projectDir(projectId), "template.json"), {
    template: "four-pillars",
    aspectRatio: project.aspect_ratio,
    aesthetic: readAesthetic(projectId),
    slides: listSlides(projectId).map((slide) => ({
      position: slide.position,
      headline: slide.headline,
      subtitle: slide.body,
      output: slide.output_path,
    })),
    slots: listSlots(projectId).map((slot) => ({
      key: slot.slot_key,
      label: slot.label,
      source: slot.source_type,
      file: slot.local_path,
      url: slot.remote_url,
      attribution: slot.attribution,
      score: slot.score,
      crop: { x: slot.crop_x, y: slot.crop_y },
    })),
    updatedAt: now(),
  })
}

function readAesthetic(projectId: string) {
  const file = path.join(projectDir(projectId), "pillars.json")
  if (!fs.existsSync(file)) return ""
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { aesthetic?: string }
  return parsed.aesthetic ?? ""
}

function requireProject(id: string) {
  const project = getProject(id)
  if (!project) throw new Error("Project no longer exists.")
  return project
}

function checkpoint(jobId: string, signal: AbortSignal) {
  assertActive(signal)
  const job = getJob(jobId)
  if (!job || job.status === "cancelled" || job.status === "interrupted") throw new CancelledError()
}

function progress(job: Job, value: number, message: string) {
  updateProject(job.project_id, { progress: value, message })
  note(job, "info", message, value)
}

function note(job: Job, level: "info" | "error", message: string, progressValue?: number) {
  console.log(`[hermit] ${message}`)
  addEvent(job.project_id, job.id, level, message)
  updateJob(job.id, { message, ...(progressValue == null ? {} : { progress: progressValue }) })
}
