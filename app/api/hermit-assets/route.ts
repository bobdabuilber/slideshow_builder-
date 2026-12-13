import fs from "fs"
import { NextResponse } from "next/server"
import { deleteHermitAsset, listHermitAssets, resolveHermitAsset, saveHermitUpload } from "@/lib/hermit-assets"
import { jsonError } from "@/lib/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
}

export async function GET(request: Request) {
  try {
    const file = new URL(request.url).searchParams.get("file")
    if (!file) return NextResponse.json({ assets: listHermitAssets() })
    const full = resolveHermitAsset(file)
    if (!fs.existsSync(full)) return NextResponse.json({ error: "Hermit asset not found." }, { status: 404 })
    const extension = full.slice(full.lastIndexOf(".")).toLowerCase()
    return new NextResponse(fs.readFileSync(full), {
      headers: { "content-type": TYPES[extension] || "application/octet-stream", "cache-control": "no-store" },
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const form = await request.formData()
    const folder = form.get("folder") === "lifestyle" ? "lifestyle" : "screenshots"
    const files = form.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0)
    if (!files.length) return NextResponse.json({ error: "Choose at least one image." }, { status: 400 })
    const saved = []
    for (const file of files) {
      saved.push(saveHermitUpload(Buffer.from(await file.arrayBuffer()), file.name, folder))
    }
    return NextResponse.json({ assets: listHermitAssets(), saved })
  } catch (error) {
    return jsonError(error)
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as { relativePath?: string }
    if (!body.relativePath) return NextResponse.json({ error: "Choose an asset to delete." }, { status: 400 })
    deleteHermitAsset(body.relativePath)
    return NextResponse.json({ assets: listHermitAssets() })
  } catch (error) {
    return jsonError(error)
  }
}
