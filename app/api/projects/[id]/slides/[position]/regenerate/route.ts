import { NextResponse } from "next/server"
import { activeJob, listSlots } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { regenerateSlot, renderProjectSlide } from "@/lib/pillars-pipeline"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ id: string; position: string }> }) {
  try {
    const { id, position } = await params
    const slidePosition = Number(position)
    if (activeJob(id)) return NextResponse.json({ error: "Wait for the current generation to finish." }, { status: 400 })
    const slots = listSlots(id).filter((slot) => slot.slide_position === slidePosition)
    if (!slots.length) return NextResponse.json({ error: "This slide has no images to regenerate." }, { status: 400 })
    for (const slot of slots) {
      await regenerateSlot(id, slot.slot_key)
    }
    await renderProjectSlide(id, slidePosition)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return jsonError(error)
  }
}
