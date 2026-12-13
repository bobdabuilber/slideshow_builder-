import fs from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { z } from "zod"
import sharp from "sharp"
import { activeJob, getSlot, updateSlot } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { resolveInside } from "@/lib/paths"
import { renderProjectSlide } from "@/lib/pillars-pipeline"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const bodySchema = z.object({
  label: z.string().max(80).optional(),
  cropX: z.number().min(0).max(1).optional(),
  cropY: z.number().min(0).max(1).optional(),
})

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; slotKey: string }> }) {
  try {
    const { id, slotKey } = await params
    if (activeJob(id)) return NextResponse.json({ error: "Wait for generation to finish before editing." }, { status: 400 })
    const slot = getSlot(id, slotKey)
    if (!slot) return NextResponse.json({ error: "Image slot not found." }, { status: 404 })
    const type = request.headers.get("content-type") || ""
    if (type.includes("multipart/form-data")) {
      const form = await request.formData()
      const image = form.get("image")
      if (!(image instanceof File) || image.size === 0) {
        return NextResponse.json({ error: "Choose an image." }, { status: 400 })
      }
      const relative = path.posix.join("selected", `${slotKey}${slotKey === "hermit" ? ".png" : ".jpg"}`)
      const bytes = Buffer.from(await image.arrayBuffer())
      fs.mkdirSync(path.dirname(resolveInside(id, relative)), { recursive: true })
      if (slotKey === "hermit") await sharp(bytes).png().toFile(resolveInside(id, relative))
      else await sharp(bytes).rotate().jpeg({ quality: 90 }).toFile(resolveInside(id, relative))
      updateSlot(slot.id, { local_path: relative, source_type: "upload", remote_url: null, attribution: "Uploaded" })
    } else {
      const body = bodySchema.parse(await request.json())
      updateSlot(slot.id, {
        ...(body.label == null ? {} : { label: body.label }),
        ...(body.cropX == null ? {} : { crop_x: body.cropX }),
        ...(body.cropY == null ? {} : { crop_y: body.cropY }),
      })
    }
    await renderProjectSlide(id, slot.slide_position)
    return NextResponse.json({ slot: getSlot(id, slotKey) })
  } catch (error) {
    return jsonError(error)
  }
}
