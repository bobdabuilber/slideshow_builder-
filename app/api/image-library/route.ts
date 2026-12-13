import { execFile } from "child_process"
import fs from "fs"
import { NextResponse } from "next/server"
import { jsonError } from "@/lib/http"
import { ensureLibraryFolders, libraryFolderPath, librarySummary, resolveLibraryFile, saveLibraryUpload, scanLibrary } from "@/lib/local-library"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    ensureLibraryFolders()
    const url = new URL(request.url)
    const file = url.searchParams.get("file")
    if (file) {
      const full = resolveLibraryFile(file)
      if (!fs.existsSync(full)) return NextResponse.json({ error: "That photograph is no longer in the library." }, { status: 404 })
      const bytes = fs.readFileSync(full)
      const extension = full.split(".").pop()?.toLowerCase()
      const type = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg"
      return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": type, "cache-control": "no-store" } })
    }
    return NextResponse.json(librarySummary(scanLibrary()))
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const form = await request.formData()
    const folder = String(form.get("folder") || "")
    const uploads = form.getAll("files").filter((item): item is File => item instanceof File && item.size > 0)
    if (!uploads.length) return NextResponse.json({ error: "Choose at least one photograph." }, { status: 400 })
    for (const file of uploads) {
      saveLibraryUpload(folder, Buffer.from(await file.arrayBuffer()), file.name)
    }
    return NextResponse.json(librarySummary(scanLibrary()))
  } catch (error) {
    return jsonError(error)
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as { folder?: string }
    const summary = librarySummary(scanLibrary())
    const folder = summary.folders.find((item) => item.name === body.folder)
    if (!folder) return NextResponse.json({ error: "That folder is not part of the image library." }, { status: 400 })
    const directory = libraryFolderPath(folder.name)
    await new Promise<void>((resolve, reject) => {
      execFile("open", [directory], (error) => (error ? reject(error) : resolve()))
    })
    return NextResponse.json({ opened: directory })
  } catch (error) {
    return jsonError(error)
  }
}
