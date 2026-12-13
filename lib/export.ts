import fs from "fs"
import path from "path"
import JSZip from "jszip"
import { getProject, listSlides } from "./db"
import { resolveInside } from "./paths"
import { getSettings } from "./settings"

export async function buildZip(projectId: string) {
  const project = requireReadySlides(projectId)
  const zip = new JSZip()
  for (const slide of project.slides) {
    const file = fs.readFileSync(resolveInside(projectId, slide.output_path!))
    zip.file(path.basename(slide.output_path!), file)
  }
  const buffer = await zip.generateAsync({ type: "nodebuffer" })
  return { buffer, filename: `${slug(project.project.title)}.zip` }
}

export function saveExport(projectId: string) {
  const project = requireReadySlides(projectId)
  const settings = getSettings()
  const root = path.resolve(settings.exportDirectory)
  const folder = path.join(root, `${slug(project.project.title)}-${project.project.id.slice(0, 8)}`)
  fs.mkdirSync(folder, { recursive: true })
  const files: string[] = []
  for (const slide of project.slides) {
    const name = path.basename(slide.output_path!)
    const dest = path.join(folder, name)
    fs.copyFileSync(resolveInside(projectId, slide.output_path!), dest)
    fs.copyFileSync(resolveInside(projectId, slide.output_path!), resolveInside(projectId, path.posix.join("exports", name)))
    files.push(dest)
  }
  return { directory: folder, files }
}

export function slideFile(projectId: string, position: number) {
  const slide = listSlides(projectId).find((entry) => entry.position === position)
  if (!slide?.output_path) throw new Error(`Slide ${position} has not been rendered.`)
  return {
    bytes: fs.readFileSync(resolveInside(projectId, slide.output_path)),
    filename: path.basename(slide.output_path),
  }
}

function requireReadySlides(projectId: string) {
  const project = getProject(projectId)
  if (!project) throw new Error("Project not found.")
  const slides = listSlides(projectId).filter((slide) => slide.output_path)
  if (!slides.length) throw new Error("Render the slideshow before exporting.")
  return { project, slides }
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "slideshow"
}
