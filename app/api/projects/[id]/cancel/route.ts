import { NextResponse } from "next/server"
import { getProject } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { cancelProject } from "@/lib/queue"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (!getProject(id)) return NextResponse.json({ error: "Project not found." }, { status: 404 })
    cancelProject(id)
    return NextResponse.json({ project: getProject(id) })
  } catch (error) {
    return jsonError(error)
  }
}
