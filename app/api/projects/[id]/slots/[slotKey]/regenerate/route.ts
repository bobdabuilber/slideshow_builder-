import { NextResponse } from "next/server"
import { activeJob, getSlot } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { regenerateSlot } from "@/lib/pillars-pipeline"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ id: string; slotKey: string }> }) {
  try {
    const { id, slotKey } = await params
    if (activeJob(id)) return NextResponse.json({ error: "Wait for the current generation to finish." }, { status: 400 })
    if (!getSlot(id, slotKey)) return NextResponse.json({ error: "Image slot not found." }, { status: 404 })
    await regenerateSlot(id, slotKey)
    return NextResponse.json({ slot: getSlot(id, slotKey) })
  } catch (error) {
    return jsonError(error)
  }
}
