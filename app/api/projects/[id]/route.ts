import { NextResponse } from "next/server"
import { z } from "zod"
import { getProject, latestJob, listCandidates, listEvents, listSlots, listSlides, updateProject } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { readJson, projectDir } from "@/lib/paths"
import path from "path"
import { removeProject } from "@/lib/studio"
import { sortPillarSlots } from "@/lib/templates/four-pillars"
import type { Analysis } from "@/lib/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: Params) {
  try {
    const { id } = await params
    const project = getProject(id)
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 })
    return NextResponse.json({
      project,
      slides: listSlides(id),
      slots: project.template === "four-pillars" ? sortPillarSlots(listSlots(id)) : listSlots(id),
      candidates: listCandidates(id),
      job: latestJob(id),
      events: listEvents(id),
      analysis: readJson<Analysis>(path.join(projectDir(id), "analysis.json")),
    })
  } catch (error) {
    return jsonError(error)
  }
}

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
})

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params
    if (!getProject(id)) return NextResponse.json({ error: "Project not found." }, { status: 404 })
    const body = patchSchema.parse(await request.json())
    if (body.title) updateProject(id, { title: body.title })
    return NextResponse.json({ project: getProject(id) })
  } catch (error) {
    return jsonError(error)
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    const { id } = await params
    removeProject(id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return jsonError(error)
  }
}
