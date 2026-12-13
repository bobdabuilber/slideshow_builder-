import crypto from "crypto"
import fs from "fs"
import path from "path"
import sharp from "sharp"

const root = path.join(process.cwd(), "assets", "image-library")

export async function archivePhotograph(input: {
  file: string
  category: string
  query: string
  pageUrl: string | null
  imageUrl: string | null
  relevance: number | null
  assessment: string
}) {
  const bytes = fs.readFileSync(input.file)
  const hash = crypto.createHash("sha256").update(bytes).digest("hex")
  const dir = path.join(root, input.category)
  fs.mkdirSync(dir, { recursive: true })
  const image = path.join(dir, `${hash}.jpg`)
  if (!fs.existsSync(image)) fs.copyFileSync(input.file, image)
  const meta = await sharp(image).metadata()
  const record = {
    pinterestUrl: input.pageUrl,
    imageUrl: input.imageUrl,
    searchQuery: input.query,
    category: input.category,
    width: meta.width ?? null,
    height: meta.height ?? null,
    relevance: input.relevance,
    downloadedAt: new Date().toISOString(),
    source: "pinterest",
    reuse: "internal-preview",
    promotionalUse: false,
    note: "Discovered on Pinterest. Source permission was not verified, so this file is an internal preview and is not cleared for promotional publication.",
    sha256: hash,
    assessment: input.assessment,
  }
  fs.writeFileSync(path.join(dir, `${hash}.json`), JSON.stringify(record, null, 2))
  return image
}
