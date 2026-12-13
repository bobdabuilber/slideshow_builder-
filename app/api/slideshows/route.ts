import { NextResponse } from "next/server"
import { listProjects, listSlides } from "@/lib/db"
import { ensureQueue } from "@/lib/queue"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  ensureQueue()
  const slideshows = listProjects()
    .filter((project) => project.template === "four-pillars")
    .map((project) => ({
      ...project,
      slides: listSlides(project.id).map((slide) => ({
        position: slide.position,
        output_path: slide.output_path,
        headline: slide.headline,
      })),
    }))
  return NextResponse.json({ slideshows })
}
