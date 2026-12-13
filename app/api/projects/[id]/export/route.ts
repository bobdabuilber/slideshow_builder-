import { NextResponse } from "next/server"
import { buildZip, saveExport, slideFile } from "@/lib/export"
import { jsonError } from "@/lib/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const url = new URL(request.url)
    const format = url.searchParams.get("format")
    if (format === "zip") {
      const zip = await buildZip(id)
      return new NextResponse(new Uint8Array(zip.buffer), {
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${zip.filename}"`,
        },
      })
    }
    const position = Number(url.searchParams.get("slide"))
    if (!Number.isInteger(position) || position < 1) {
      return NextResponse.json({ error: "Choose a slide or request the zip." }, { status: 400 })
    }
    const file = slideFile(id, position)
    return new NextResponse(new Uint8Array(file.bytes), {
      headers: {
        "content-type": "image/png",
        "content-disposition": `attachment; filename="${file.filename}"`,
      },
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    return NextResponse.json(saveExport(id))
  } catch (error) {
    return jsonError(error)
  }
}
