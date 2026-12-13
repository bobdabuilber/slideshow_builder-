import { NextResponse } from "next/server"
import { jsonError } from "@/lib/http"
import { cloneProject } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const project = cloneProject(id, false)
    return NextResponse.json({ project })
  } catch (error) {
    return jsonError(error)
  }
}
