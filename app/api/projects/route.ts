import { NextResponse } from "next/server"
import { z } from "zod"
import { listEvents, listProjects, totalSpend } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { ensureQueue } from "@/lib/queue"
import { getSettings, keyStatus } from "@/lib/settings"
import { createProjectFromUrl } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  ensureQueue()
  const settings = getSettings()
  return NextResponse.json({
    projects: listProjects(),
    keys: keyStatus(),
    spend: { usedUsd: totalSpend(), limitUsd: settings.spendingLimitUsd },
  })
}

const createSchema = z.object({
  url: z.string().trim().min(4),
  title: z.string().trim().max(120).optional(),
})

export async function POST(request: Request) {
  try {
    ensureQueue()
    const body = createSchema.parse(await request.json())
    const project = createProjectFromUrl(body.url, body.title)
    return NextResponse.json({ project, events: project ? listEvents(project.id) : [] })
  } catch (error) {
    return jsonError(error)
  }
}
