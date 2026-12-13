import fs from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { jsonError } from "@/lib/http"
import { resolveInside } from "@/lib/paths"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  try {
    const { id, path: parts } = await params
    const relative = parts.join("/")
    const file = resolveInside(id, relative)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return NextResponse.json({ error: "File not found." }, { status: 404 })
    }
    const bytes = fs.readFileSync(file)
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "cache-control": "private, max-age=0, must-revalidate",
      },
    })
  } catch (error) {
    return jsonError(error)
  }
}
