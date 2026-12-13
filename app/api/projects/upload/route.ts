import { NextResponse } from "next/server"
import { jsonError } from "@/lib/http"
import { ensureQueue } from "@/lib/queue"
import { createProjectFromImages } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    ensureQueue()
    const form = await request.formData()
    const title = String(form.get("title") || "")
    const files = form.getAll("images").filter((entry): entry is File => entry instanceof File && entry.size > 0)
    const project = await createProjectFromImages(files, title)
    return NextResponse.json({ project })
  } catch (error) {
    return jsonError(error)
  }
}
