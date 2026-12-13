import { NextResponse } from "next/server"
import { z } from "zod"
import { jsonError } from "@/lib/http"
import { saveSlideEdits } from "@/lib/studio"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const bodySchema = z.object({
  headline: z.string().max(240),
  body: z.string().max(400),
  placement: z.enum(["top", "center", "bottom"]),
  candidateId: z.string().optional(),
})

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; position: string }> }
) {
  try {
    const { id, position } = await params
    const slidePosition = Number(position)
    if (!Number.isInteger(slidePosition) || slidePosition < 1) {
      return NextResponse.json({ error: "Invalid slide." }, { status: 400 })
    }
    const body = bodySchema.parse(await request.json())
    const slide = await saveSlideEdits(id, slidePosition, body)
    return NextResponse.json({ slide })
  } catch (error) {
    return jsonError(error)
  }
}
