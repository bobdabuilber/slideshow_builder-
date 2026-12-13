import fs from "fs"
import path from "path"
import sharp from "sharp"
import type { AspectRatio, Placement } from "./types"

export const ASPECTS: Record<AspectRatio, { width: number; height: number }> = {
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "3:4": { width: 1080, height: 1440 },
}

export async function renderSlide(options: {
  imagePath: string
  destPath: string
  headline: string
  body: string
  placement: Placement
  aspect: AspectRatio
  font: string
}) {
  const { width, height } = ASPECTS[options.aspect]
  const base = await sharp(options.imagePath)
    .rotate()
    .resize(width, height, { fit: "cover", position: "attention" })
    .png()
    .toBuffer()

  const overlay = Buffer.from(
    overlaySvg({
      width,
      height,
      headline: options.headline,
      body: options.body,
      placement: options.placement,
      font: options.font,
    })
  )

  fs.mkdirSync(path.dirname(options.destPath), { recursive: true })
  await sharp(base)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .png()
    .toFile(options.destPath)
}

function overlaySvg(options: {
  width: number
  height: number
  headline: string
  body: string
  placement: Placement
  font: string
}) {
  const { width, height, placement, font } = options
  const headlineSize = options.headline.length > 90 ? 52 : options.headline.length > 48 ? 62 : 72
  const headlineLines = wrap(options.headline, headlineSize > 64 ? 18 : 22).slice(0, 5)
  const bodyLines = wrap(options.body, 34).slice(0, 4)
  const headlineLeading = Math.round(headlineSize * 1.08)
  const bodyLeading = 42
  const blockHeight =
    headlineLines.length * headlineLeading + (bodyLines.length ? 28 + bodyLines.length * bodyLeading : 0)
  const top =
    placement === "top"
      ? 120
      : placement === "center"
        ? Math.max(80, Math.round((height - blockHeight) / 2))
        : Math.max(80, height - blockHeight - 130)

  const headlineText = headlineLines
    .map((line, index) => textLine(line, 84, top + index * headlineLeading, headlineSize, 700, font))
    .join("")
  const bodyStart = top + headlineLines.length * headlineLeading + (bodyLines.length ? 28 : 0)
  const bodyText = bodyLines
    .map((line, index) => textLine(line, 84, bodyStart + index * bodyLeading, 32, 400, font))
    .join("")

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      ${gradientStops(placement)}
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#shade)"/>
  ${headlineText}
  ${bodyText}
</svg>`
}

function gradientStops(placement: Placement) {
  if (placement === "top") {
    return `<stop offset="0" stop-color="rgba(16,12,8,0.78)"/>
      <stop offset="0.42" stop-color="rgba(16,12,8,0.18)"/>
      <stop offset="1" stop-color="rgba(16,12,8,0.12)"/>`
  }
  if (placement === "center") {
    return `<stop offset="0" stop-color="rgba(16,12,8,0.25)"/>
      <stop offset="0.38" stop-color="rgba(16,12,8,0.55)"/>
      <stop offset="0.62" stop-color="rgba(16,12,8,0.55)"/>
      <stop offset="1" stop-color="rgba(16,12,8,0.28)"/>`
  }
  return `<stop offset="0" stop-color="rgba(16,12,8,0.05)"/>
    <stop offset="0.46" stop-color="rgba(16,12,8,0.08)"/>
    <stop offset="1" stop-color="rgba(16,12,8,0.82)"/>`
}

function textLine(line: string, x: number, y: number, size: number, weight: number, font: string) {
  const family = xml(font.replace(/['"]/g, ""))
  const content = xml(line)
  return `<text x="${x + 2}" y="${y + 2}" font-family="'${family}', Georgia, serif" font-size="${size}" font-weight="${weight}" fill="rgba(12,9,6,0.72)">${content}</text>
  <text x="${x}" y="${y}" font-family="'${family}', Georgia, serif" font-size="${size}" font-weight="${weight}" fill="#f6f1e7">${content}</text>`
}

function wrap(text: string, maxChars: number) {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let line = ""
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > maxChars && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function xml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}
