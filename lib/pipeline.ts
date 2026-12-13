import fs from "fs"
import path from "path"
import { z } from "zod"
import { completeJson } from "./ai"
import { bestImageUrl, firstString, runActor, slideImageUrls } from "./apify"
import {
  addEvent,
  clearCandidates,
  clearSlides,
  getJob,
  getProject,
  getSlide,
  insertCandidate,
  insertSlide,
  listCandidates,
  listSlides,
  now,
  updateCandidate,
  updateJob,
  updateProject,
  updateSlide,
} from "./db"
import { CancelledError, assertActive, errorMessage } from "./errors"
import { saveImageFromUrl, searchPexels } from "./images"
import { projectDir, readJson, resolveInside, slideFileName, writeJson } from "./paths"
import { renderSlide } from "./render"
import { assertWithinSpendLimit } from "./spend"
import { getSettings } from "./settings"
import type { Analysis, AspectRatio, Job, Slide, Stage } from "./types"

const STAGE_STATUS = {
  extract: "extracting",
  analyze: "analyzing",
  discover: "discovering",
  rank: "ranking",
  generate: "generating",
  render: "rendering",
} as const

const analysisSchema = z.object({
  formulaName: z.string().min(1),
  hookPattern: z.string().min(1),
  narrativeArc: z.string().min(1),
  visualStyle: z.string().min(1),
  whyItWorks: z.string().min(1),
  slides: z
    .array(
      z.object({
        index: z.number().optional(),
        role: z.string().default("body"),
        onScreenText: z.string().default(""),
        visualDescription: z.string().default(""),
        searchQueries: z.array(z.string()).default([]),
      })
    )
    .min(1),
})

const copySchema = z.object({
  slides: z
    .array(
      z.object({
        index: z.number().optional(),
        headline: z.string().default(""),
        body: z.string().default(""),
        placement: z.enum(["top", "center", "bottom"]).default("bottom"),
      })
    )
    .min(1),
})

const rankSchema = z.object({
  scores: z.array(
    z.object({
      index: z.number(),
      score: z.number(),
      reason: z.string().optional().default(""),
    })
  ),
})

export async function runPipeline(job: Job, signal: AbortSignal) {
  const project = getProject(job.project_id)
  if (project?.template === "four-pillars") {
    const { runFourPillars } = await import("./pillars-pipeline")
    await runFourPillars(job, signal)
    return
  }
  const stages: Stage[] = ["extract", "analyze", "discover", "rank", "generate", "render"]
  const start = Math.max(0, stages.indexOf(job.from_stage))
  for (const stage of stages.slice(start)) {
    checkpoint(job.id, signal)
    await runStage(job, stage, signal)
  }
  checkpoint(job.id, signal)
  updateProject(job.project_id, {
    status: "ready",
    progress: 100,
    message: "Slideshow ready",
    error: null,
  })
  note(job, "info", "Slideshow ready")
}

async function runStage(job: Job, stage: Stage, signal: AbortSignal) {
  updateProject(job.project_id, {
    status: STAGE_STATUS[stage],
    stage,
    error: null,
  })
  if (stage === "extract") return extract(job, signal)
  if (stage === "analyze") return analyze(job, signal)
  if (stage === "discover") return discover(job, signal)
  if (stage === "rank") return rank(job, signal)
  if (stage === "generate") return generate(job, signal)
  return render(job, signal)
}

async function extract(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  if (!project.source_url) throw new Error("This project has no source URL to extract.")
  const settings = getSettings()
  progress(job, 6, "Reading the source post")
  assertWithinSpendLimit()

  const actor = project.platform === "tiktok" ? settings.tiktokActor : settings.instagramActor
  const input =
    project.platform === "tiktok"
      ? {
          postURLs: [project.source_url],
          resultsPerPage: 1,
          shouldDownloadSlideshowImages: true,
          shouldDownloadVideos: false,
        }
      : {
          directUrls: [project.source_url],
          resultsType: "posts",
          resultsLimit: 1,
        }

  const result = await runActor({ actor, input, projectId: project.id, signal })
  const item = result.items.find((entry) => entry && typeof entry === "object") as
    | Record<string, unknown>
    | undefined
  if (!item) {
    throw new Error(`${actor} finished without a post. Check the URL and the actor id in Settings.`)
  }

  const urls = slideImageUrls(item).slice(0, 20)
  if (!urls.length) {
    const fields = Object.keys(item).slice(0, 30).join(", ")
    throw new Error(`The scraper returned a post but no slide images. Fields received: ${fields}`)
  }

  clearSlides(project.id)
  const root = projectDir(project.id)
  for (const name of ["reference", "pinterest", "selected", "generated", "exports"]) {
    fs.rmSync(path.join(root, name), { recursive: true, force: true })
    fs.mkdirSync(path.join(root, name), { recursive: true })
  }

  const caption = firstString(item.caption, item.text, item.description) ?? ""
  writeJson(path.join(root, "reference", "metadata.json"), {
    sourceUrl: project.source_url,
    platform: project.platform,
    caption,
    author: firstString(item.ownerUsername, item.authorMeta && (item.authorMeta as { name?: string }).name, item.ownerFullName),
    imageCount: urls.length,
    scrapedAt: now(),
  })

  for (let index = 0; index < urls.length; index += 1) {
    checkpoint(job.id, signal)
    const position = index + 1
    const relative = path.posix.join("reference", slideFileName(position, "jpg"))
    progress(job, 6 + Math.round((index / urls.length) * 10), `Saving reference slide ${position} of ${urls.length}`)
    await saveImageFromUrl(urls[index], resolveInside(project.id, relative), signal)
    insertSlide(blankSlide(project.id, position, relative))
  }

  if (caption && project.title.startsWith("http")) {
    updateProject(project.id, { title: caption.split("\n")[0].slice(0, 80) })
  }
  note(job, "info", `Saved ${urls.length} reference slide${urls.length === 1 ? "" : "s"}.`)
}

async function analyze(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  const slides = listSlides(project.id)
  if (!slides.length) throw new Error("Add reference slides before analysis.")
  const settings = getSettings()
  progress(job, 20, "Reading the creative formula")
  const images = slides
    .map((slide) => (slide.reference_path ? resolveInside(project.id, slide.reference_path) : ""))
    .filter((file) => file && fs.existsSync(file))

  const raw = await completeJson({
    projectId: project.id,
    signal,
    system:
      "You analyze short-form photo slideshows for an internal content studio. Respond with JSON only. Describe the repeatable creative formula, not a paraphrase of the caption.",
    prompt: `The attached images are the reference slides in order.
Return JSON:
{
  "formulaName": "short name",
  "hookPattern": "how the first slide earns the swipe",
  "narrativeArc": "how the slideshow moves from slide to slide",
  "visualStyle": "subject, light, palette, framing",
  "whyItWorks": "the useful mechanism",
  "slides": [
    {
      "index": 1,
      "role": "hook | body | payoff | cta",
      "onScreenText": "text visible on that slide, or an empty string",
      "visualDescription": "what the photograph shows",
      "searchQueries": ["${settings.queriesPerSlide} concrete visual search queries with objects, materials, rooms, and light. No slogans."]
    }
  ]
}
There are ${slides.length} slides. Return one entry per slide, in order.`,
    images,
  })

  const parsed = analysisSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`Analysis JSON did not match the expected shape: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`)
  }
  const analysis: Analysis = {
    ...parsed.data,
    slides: parsed.data.slides.map((entry, index) => ({ ...entry, index: entry.index ?? index + 1 })),
  }
  writeJson(path.join(projectDir(project.id), "analysis.json"), analysis)

  parsed.data.slides.forEach((entry, index) => {
    const slide = matchSlide(slides, entry.index, index)
    if (!slide) return
    const queries = entry.searchQueries.map((query) => query.trim()).filter(Boolean).slice(0, settings.queriesPerSlide)
    updateSlide(slide.id, {
      role: entry.role,
      on_screen_text: entry.onScreenText,
      visual_description: entry.visualDescription,
      search_queries: JSON.stringify(queries),
    })
  })
  note(job, "info", `Formula: ${analysis.formulaName}`)
}

async function discover(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  const settings = getSettings()
  const slides = listSlides(project.id)
  if (!slides.length) throw new Error("There are no slides to search for.")
  clearCandidates(project.id)
  fs.rmSync(path.join(projectDir(project.id), "pinterest"), { recursive: true, force: true })
  const saved: Array<Record<string, unknown>> = []

  for (let index = 0; index < slides.length; index += 1) {
    checkpoint(job.id, signal)
    const slide = slides[index]
    const queries = queriesFor(slide, settings.queriesPerSlide)
    progress(job, 36 + Math.round((index / slides.length) * 20), `Searching Pinterest for slide ${slide.position}`)
    const searchUrls = queries.map((query) => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`)
    const maxItems = Math.min(settings.maxImageCandidates, settings.pinterestResultsPerSlide * queries.length)
    const result = await runActor({
      actor: settings.pinterestActor,
      projectId: project.id,
      signal,
      input: {
        startUrls: searchUrls,
        maxItems,
        endPage: 1,
        getDetails: true,
        includeComments: false,
        includeCommentReplies: false,
        includeUserInfoOnly: false,
        customMapFunction: "(object) => { return {...object} }",
      },
    })

    let kept = 0
    for (const item of result.items) {
      if (kept >= settings.maxImageCandidates) break
      if (!item || typeof item !== "object") continue
      const imageUrl = bestImageUrl(item)
      if (!imageUrl) continue
      kept += 1
      const relative = path.posix.join("pinterest", `slide-${String(slide.position).padStart(2, "0")}`, `candidate-${String(kept).padStart(2, "0")}.jpg`)
      try {
        await saveImageFromUrl(imageUrl, resolveInside(project.id, relative), signal)
      } catch (error) {
        note(job, "error", `Skipped a Pinterest image for slide ${slide.position}: ${errorMessage(error)}`)
        kept -= 1
        continue
      }
      insertCandidate({
        id: crypto.randomUUID(),
        project_id: project.id,
        slide_position: slide.position,
        source: "pinterest",
        remote_url: imageUrl,
        local_path: relative,
        query: queries.join(" | "),
        score: null,
        reason: null,
      })
      saved.push({ slide: slide.position, query: queries, url: imageUrl, path: relative })
    }

    if (kept === 0 && process.env.PEXELS_API_KEY) {
      note(job, "info", `Pinterest returned no usable images for slide ${slide.position}. Trying Pexels.`)
      const photos = await searchPexels(queries[0] ?? "editorial lifestyle", settings.maxImageCandidates, signal)
      for (const imageUrl of photos) {
        if (kept >= settings.maxImageCandidates) break
        kept += 1
        const relative = path.posix.join("pinterest", `slide-${String(slide.position).padStart(2, "0")}`, `candidate-${String(kept).padStart(2, "0")}.jpg`)
        try {
          await saveImageFromUrl(imageUrl, resolveInside(project.id, relative), signal)
        } catch (error) {
          kept -= 1
          note(job, "error", `Skipped a Pexels image: ${errorMessage(error)}`)
          continue
        }
        insertCandidate({
          id: crypto.randomUUID(),
          project_id: project.id,
          slide_position: slide.position,
          source: "pexels",
          remote_url: imageUrl,
          local_path: relative,
          query: queries[0] ?? null,
          score: null,
          reason: null,
        })
      }
    }

    if (kept === 0) {
      if (result.items.length && !saved.length && index === 0) {
        const sample = result.items[0]
        const fields = sample && typeof sample === "object" ? Object.keys(sample).slice(0, 24).join(", ") : "none"
        note(job, "error", `Pinterest items had no image URLs. First item fields: ${fields}`)
      }
      useReferenceImage(project.id, slide)
      note(job, "info", `No discovered image for slide ${slide.position}. The reference photo will be used.`)
    }
  }

  writeJson(path.join(projectDir(project.id), "pinterest", "results.json"), saved)
  note(job, "info", `Saved ${saved.length} image candidate${saved.length === 1 ? "" : "s"}.`)
}

async function rank(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  const settings = getSettings()
  const slides = listSlides(project.id)

  for (let index = 0; index < slides.length; index += 1) {
    checkpoint(job.id, signal)
    const slide = slides[index]
    const candidates = listCandidates(project.id, slide.position).slice(0, settings.maxImageCandidates)
    progress(job, 60 + Math.round((index / slides.length) * 14), `Ranking images for slide ${slide.position}`)
    if (!candidates.length) {
      useReferenceImage(project.id, slide)
      continue
    }

    const reference = slide.reference_path ? resolveInside(project.id, slide.reference_path) : ""
    const images = [reference, ...candidates.map((candidate) => resolveInside(project.id, candidate.local_path))].filter(
      (file) => file && fs.existsSync(file)
    )
    if (images.length < 2) {
      const selected = path.posix.join("selected", slideFileName(slide.position, "jpg"))
      fs.copyFileSync(resolveInside(project.id, candidates[0].local_path), resolveInside(project.id, selected))
      updateSlide(slide.id, { selected_path: selected })
      continue
    }
    const raw = await completeJson({
      projectId: project.id,
      signal,
      images,
      system:
        "You compare photographs for a content studio. Score visual similarity of subject, palette, light, and framing. Ignore text burned into the reference. Respond with JSON only.",
      prompt: `The first image is the reference slide. The following images are candidates, in order, numbered from 1.
Return JSON: { "scores": [{ "index": 1, "score": 0.0, "reason": "short reason" }] }
Score from 0 to 1. Include every candidate.`,
    })
    const parsed = rankSchema.safeParse(raw)
    if (!parsed.success) {
      throw new Error(`Ranking JSON did not match the expected shape: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`)
    }

    let best = candidates[0]
    let bestScore = -1
    let bestReason = ""
    for (const candidate of candidates) {
      const found = parsed.data.scores.find((score) => score.index === candidates.indexOf(candidate) + 1)
      const value = normalizeScore(found?.score ?? 0)
      const reason = found?.reason ?? ""
      updateCandidate(candidate.id, { score: value, reason })
      if (value > bestScore) {
        best = candidate
        bestScore = value
        bestReason = reason
      }
    }

    const selected = path.posix.join("selected", slideFileName(slide.position, "jpg"))
    fs.copyFileSync(resolveInside(project.id, best.local_path), resolveInside(project.id, selected))
    updateSlide(slide.id, {
      selected_path: selected,
      score: bestScore,
      score_reason: bestReason,
    })
    if (bestScore < settings.similarityThreshold) {
      note(
        job,
        "info",
        `Slide ${slide.position} closest match scored ${bestScore.toFixed(2)}, under the ${settings.similarityThreshold.toFixed(2)} threshold. It was kept so you can replace it.`
      )
    }
  }
  note(job, "info", "Image ranking finished.")
}

async function generate(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  const settings = getSettings()
  const slides = listSlides(project.id)
  if (!slides.length) throw new Error("There are no slides to write.")
  progress(job, 78, "Writing the Hermit adaptation")
  const analysis = readJson<Analysis>(path.join(projectDir(project.id), "analysis.json"))
  const brief = slides.map((slide) => ({
    index: slide.position,
    role: slide.role,
    originalText: slide.on_screen_text,
    visual: slide.visual_description,
  }))

  const raw = await completeJson({
    projectId: project.id,
    signal,
    system: `You write slideshows for Hermit. ${settings.brandGuidelines} Respond with JSON only. Do not copy the reference wording.`,
    prompt: `Adapt this slideshow formula into an original Hermit post.
Formula: ${JSON.stringify(analysis)}
Slides: ${JSON.stringify(brief)}
Default CTA: ${settings.defaultCta}
Variation number: ${project.variation_index}
${project.variation_index > 0 ? "Change the angle, examples, and phrasing while keeping the same slide roles and count." : "Stay faithful to the formula."}
Return JSON:
{
  "slides": [
    { "index": 1, "headline": "short line, usually under 12 words", "body": "optional line under 18 words, or empty", "placement": "top | center | bottom" }
  ]
}
Use the CTA on the final slide when the original has a closing role. No hashtags.`,
  })
  const parsed = copySchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`Copy JSON did not match the expected shape: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`)
  }
  parsed.data.slides.forEach((entry, index) => {
    const slide = matchSlide(slides, entry.index, index)
    if (!slide) return
    updateSlide(slide.id, {
      headline: entry.headline.trim(),
      body: entry.body.trim(),
      placement: entry.placement,
    })
  })
  for (const slide of listSlides(project.id)) {
    if (!slide.headline) {
      updateSlide(slide.id, {
        headline: slide.on_screen_text?.slice(0, 90) || `Slide ${slide.position}`,
        placement: slide.placement ?? "bottom",
      })
    }
  }
  note(job, "info", "Hermit copy is ready.")
}

async function render(job: Job, signal: AbortSignal) {
  const project = requireProject(job.project_id)
  const slides = listSlides(project.id)
  const settings = getSettings()
  for (let index = 0; index < slides.length; index += 1) {
    checkpoint(job.id, signal)
    const slide = slides[index]
    progress(job, 88 + Math.round((index / slides.length) * 10), `Rendering slide ${slide.position} of ${slides.length}`)
    if (!slide.selected_path) useReferenceImage(project.id, slide)
    await renderOne(project.id, slide.position, project.aspect_ratio, settings.font)
  }
  writeComposition(project.id)
  note(job, "info", "Slides rendered.")
}

export async function rerenderSlide(projectId: string, position: number) {
  const project = requireProject(projectId)
  const settings = getSettings()
  await renderOne(projectId, position, project.aspect_ratio, settings.font)
  writeComposition(projectId)
}

async function renderOne(projectId: string, position: number, aspect: AspectRatio, font: string) {
  const slide = getSlide(projectId, position)
  if (!slide) throw new Error(`Slide ${position} was not found.`)
  const source = slide.selected_path || slide.reference_path
  if (!source) throw new Error(`Slide ${position} has no image.`)
  const output = path.posix.join("generated", slideFileName(position, "png"))
  const exported = path.posix.join("exports", slideFileName(position, "png"))
  const placement = slide.placement ?? "bottom"
  await renderSlide({
    imagePath: resolveInside(projectId, source),
    destPath: resolveInside(projectId, output),
    headline: slide.headline || "",
    body: slide.body || "",
    placement,
    aspect,
    font,
  })
  fs.copyFileSync(resolveInside(projectId, output), resolveInside(projectId, exported))
  updateSlide(slide.id, { output_path: output, placement })
}

function writeComposition(projectId: string) {
  const project = requireProject(projectId)
  const settings = getSettings()
  const slides = listSlides(projectId).map((slide) => ({
    position: slide.position,
    role: slide.role,
    headline: slide.headline,
    body: slide.body,
    placement: slide.placement,
    selected: slide.selected_path,
    output: slide.output_path,
    score: slide.score,
  }))
  writeJson(path.join(projectDir(projectId), "composition.json"), {
    aspectRatio: project.aspect_ratio,
    font: settings.font,
    slides,
  })
}

function useReferenceImage(projectId: string, slide: Slide) {
  if (!slide.reference_path) return
  const selected = path.posix.join("selected", slideFileName(slide.position, "jpg"))
  fs.copyFileSync(resolveInside(projectId, slide.reference_path), resolveInside(projectId, selected))
  updateSlide(slide.id, { selected_path: selected, score: slide.score })
}

function queriesFor(slide: Slide, limit: number) {
  const stored = parseQueries(slide.search_queries)
  const fallback = [slide.visual_description, slide.on_screen_text, "editorial lifestyle photograph"]
    .filter((value): value is string => Boolean(value && value.trim()))
    .map((value) => value.trim())
  const queries = (stored.length ? stored : fallback).map((query) => query.slice(0, 140))
  return queries.slice(0, limit)
}

function parseQueries(value: string | null) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
  } catch {
    return []
  }
}

function matchSlide(slides: Slide[], index: number | undefined, arrayIndex: number) {
  if (index != null) {
    return slides.find((slide) => slide.position === index) ?? slides.find((slide) => slide.position === index + 1) ?? slides[arrayIndex]
  }
  return slides[arrayIndex]
}

function normalizeScore(score: number) {
  const value = score > 1 ? score / 100 : score
  return Math.max(0, Math.min(1, value))
}

function blankSlide(projectId: string, position: number, referencePath: string): Slide {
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
    placement: "bottom",
    selected_path: null,
    output_path: null,
    score: null,
    score_reason: null,
  }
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
  updateJob(job.id, {
    message,
    ...(progressValue == null ? {} : { progress: progressValue }),
  })
}
