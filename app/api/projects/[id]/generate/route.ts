import { NextResponse } from "next/server"
import { z } from "zod"
import { getProject } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { ensureQueue } from "@/lib/queue"
import { resumeProject } from "@/lib/studio"
import { STAGES } from "@/lib/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const bodySchema = z.object({
  fromStage: z.enum(STAGES).optional(),
})

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    ensureQueue()
    const { id } = await params
    if (!getProject(id)) return NextResponse.json({ error: "Project not found." }, { status: 404 })
    const body = bodySchema.parse(await request.json().catch(() => ({})))
    const project = resumeProject(id, body.fromStage)
    return NextResponse.json({ project })
  } catch (error) {
    return jsonError(error)
  }
}
