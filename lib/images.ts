import fs from "fs"
import path from "path"
import sharp from "sharp"

export async function saveImageFromUrl(url: string, dest: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    redirect: "follow",
    headers: {
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    },
  })
  if (!response.ok) {
    throw new Error(`Could not download image (${response.status})`)
  }
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length < 1000) throw new Error("Downloaded file was too small to be a slide image")
  if (bytes.length > 25_000_000) throw new Error("Downloaded image was larger than 25MB")
  await saveImageBuffer(bytes, dest)
}

export async function saveImageBuffer(bytes: Buffer, dest: string) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  await sharp(bytes).rotate().jpeg({ quality: 90 }).toFile(dest)
}

export async function searchPexels(query: string, perPage: number, signal: AbortSignal) {
  const key = process.env.PEXELS_API_KEY
  if (!key) return []
  const url = new URL("https://api.pexels.com/v1/search")
  url.searchParams.set("query", query)
  url.searchParams.set("per_page", String(perPage))
  url.searchParams.set("orientation", "portrait")
  const response = await fetch(url, { headers: { Authorization: key }, signal })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Pexels ${response.status}: ${text.slice(0, 400)}`)
  }
  const data = (await response.json()) as {
    photos?: Array<{ src?: { large2x?: string; large?: string; original?: string } }>
  }
  return (data.photos ?? [])
    .map((photo) => photo.src?.large2x || photo.src?.large || photo.src?.original || "")
    .filter(Boolean)
}
