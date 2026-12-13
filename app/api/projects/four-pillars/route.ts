import { NextResponse } from "next/server"
import { jsonError } from "@/lib/http"
import { ensureQueue } from "@/lib/queue"
import { createFourPillars } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    ensureQueue()
    const form = await request.formData()
    const hermit = form.get("hermit")
    const portrait = form.get("portrait")
    const aspect = form.get("aspect") === "9:16" ? "9:16" : "3:4"
    const variations = Number(form.get("variations") || 1)
    const hermitAsset = String(form.get("hermitAsset") || "random")
    const projects = await createFourPillars({
      title: String(form.get("title") || ""),
      hook: String(form.get("hook") || "10/10 habits to get dangerously over-educated"),
      subtitle: String(form.get("subtitle") || "(niche version)"),
      aspect,
      aesthetic: String(form.get("aesthetic") || ""),
      variations: Number.isFinite(variations) ? variations : 1,
      portrait: portrait instanceof File && portrait.size > 0 ? Buffer.from(await portrait.arrayBuffer()) : undefined,
      hermit: hermit instanceof File && hermit.size > 0 ? Buffer.from(await hermit.arrayBuffer()) : undefined,
      hermitFilename: hermit instanceof File ? hermit.name : undefined,
      hermitAsset: hermitAsset === "random" ? null : hermitAsset,
    })
    return NextResponse.json({ projects })
  } catch (error) {
    return jsonError(error)
  }
}
