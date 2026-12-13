import { NextResponse } from "next/server"
import { z } from "zod"
import { getProject } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { ensureQueue } from "@/lib/queue"
import { cloneProject } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const bodySchema = z.object({
  count: z.number().int().min(1).max(4).default(1),
})

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    ensureQueue()
    const { id } = await params
    const source = getProject(id)
    if (!source) return NextResponse.json({ error: "Project not found." }, { status: 404 })
    const body = bodySchema.parse(await request.json().catch(() => ({ count: 1 })))
    const projects = []
    for (let index = 0; index < body.count; index += 1) {
      projects.push(cloneProject(id, true, source.variation_index + index + 1))
    }
    return NextResponse.json({ projects })
  } catch (error) {
    return jsonError(error)
  }
}
