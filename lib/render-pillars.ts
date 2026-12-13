import fs from "fs"
import path from "path"
import sharp from "sharp"
import type { AspectRatio } from "./types"

const HOOK_REFERENCE = { width: 1080, height: 1440 }

export async function renderHookSlide(options: {
  portraitPath: string
  collagePaths: [string, string, string]
  crops: Array<{ x: number; y: number }>
  headline: string
  subtitle: string
  destPath: string
  aspect: AspectRatio
}) {
  const { width, height } = sizeFor(options.aspect)
  const scale = height / HOOK_REFERENCE.height
  const portrait = await coverImage(options.portraitPath, width, height, options.crops[0]?.x ?? 0.5, options.crops[0]?.y ?? 0.4)
  const collageWidth = even(width * 0.84)
  const cellWidth = Math.round(collageWidth / 3)
  const cellHeight = even(height * 0.2)
  const collageX = Math.round((width - cellWidth * 3) / 2)
  const collageY = Math.round(height * 0.055)
  const tiles = await Promise.all(
    options.collagePaths.map((file, index) =>
      coverImage(file, cellWidth, cellHeight, options.crops[index + 1]?.x ?? 0.5, options.crops[index + 1]?.y ?? 0.45)
    )
  )
  const hookSize = Math.round(68 * scale)
  const subSize = Math.round(44 * scale)
  const hookLines = wrap(options.headline, 26).slice(0, 3)
  const subLines = wrap(options.subtitle, 28).slice(0, 2)
  const textTop = collageY + cellHeight + Math.round(hookSize * 0.92)
  const overlay = textSvg({
    width,
    height,
    blocks: [
      { lines: hookLines, size: hookSize, y: textTop, weight: 700 },
      { lines: subLines, size: subSize, y: textTop + hookLines.length * hookSize * 1.12 + Math.round(18 * scale), weight: 600 },
    ],
    shade: null,
  })

  fs.mkdirSync(path.dirname(options.destPath), { recursive: true })
  await sharp(portrait)
    .composite([
      ...tiles.map((input, index) => ({ input, left: collageX + index * cellWidth, top: collageY })),
      { input: Buffer.from(overlay), left: 0, top: 0 },
    ])
    .png()
    .toFile(options.destPath)
}

export async function renderGridSlide(options: {
  paths: [string, string, string, string]
  crops: Array<{ x: number; y: number }>
  labels: [string, string, string, string]
  headline: string
  destPath: string
  aspect: AspectRatio
}) {
  const { width, height } = sizeFor(options.aspect)
  const scale = height / HOOK_REFERENCE.height
  const cellWidth = Math.floor(width / 2)
  const cellHeight = Math.floor(height / 2)
  const tiles = await Promise.all(
    options.paths.map((file, index) => {
      const crop = options.crops[index] ?? { x: 0.5, y: 0.5 }
      return coverImage(file, cellWidth, cellHeight, crop.x, crop.y)
    })
  )
  const labelSize = Math.round(52 * scale)
  const headlineSize = Math.round(56 * scale)
  const centers = [
    [cellWidth / 2, cellHeight / 2],
    [cellWidth + cellWidth / 2, cellHeight / 2],
    [cellWidth / 2, cellHeight + cellHeight / 2],
    [cellWidth + cellWidth / 2, cellHeight + cellHeight / 2],
  ]
  const blocks = options.labels.map((label, index) => ({
    lines: wrap(label, label.length > 16 ? 14 : 16).slice(0, 2),
    size: labelSize,
    x: centers[index][0],
    y: centers[index][1],
    weight: 650,
  }))
  const overlay = textSvg({
    width,
    height,
    blocks: [...blocks, { lines: wrap(options.headline, 24).slice(0, 2), size: headlineSize, x: width / 2, y: height / 2, weight: 700 }],
    shade: null,
    mute: 0.16,
  })

  fs.mkdirSync(path.dirname(options.destPath), { recursive: true })
  await sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 10, b: 10 } },
  })
    .composite([
      { input: tiles[0], left: 0, top: 0 },
      { input: tiles[1], left: cellWidth, top: 0 },
      { input: tiles[2], left: 0, top: cellHeight },
      { input: tiles[3], left: cellWidth, top: cellHeight },
      { input: Buffer.from(overlay), left: 0, top: 0 },
    ])
    .png()
    .toFile(options.destPath)
}

export async function coverImage(file: string, width: number, height: number, focusX: number, focusY: number) {
  const source = sharp(file).rotate()
  const meta = await source.metadata()
  const srcW = meta.width ?? width
  const srcH = meta.height ?? height
  const scale = Math.max(width / srcW, height / srcH)
  const cropW = Math.min(srcW, width / scale)
  const cropH = Math.min(srcH, height / scale)
  let left = focusX * srcW - cropW / 2
  let top = focusY * srcH - cropH / 2
  left = clamp(left, 0, srcW - cropW)
  top = clamp(top, 0, srcH - cropH)
  const extract = {
    left: Math.max(0, Math.floor(left)),
    top: Math.max(0, Math.floor(top)),
    width: Math.max(1, Math.floor(cropW)),
    height: Math.max(1, Math.floor(cropH)),
  }
  if (extract.left + extract.width > srcW) extract.left = srcW - extract.width
  if (extract.top + extract.height > srcH) extract.top = srcH - extract.height
  return sharp(file).rotate().extract(extract).resize(width, height).png().toBuffer()
}

function textSvg(options: {
  width: number
  height: number
  blocks: Array<{ lines: string[]; size: number; y: number; x?: number; weight: number }>
  shade: { y: number; height: number } | null
  mute?: number
}) {
  const texts = options.blocks
    .map((block) => {
      const leading = Math.round(block.size * 1.12)
      const blockHeight = block.lines.length * leading
      const anchorY = block.x == null ? block.y : block.y - blockHeight / 2 + block.size * 0.8
      return block.lines
        .map((line, index) => outlined(line, block.x ?? options.width / 2, anchorY + index * leading, block.size))
        .join("")
    })
    .join("")
  const shade = options.shade
    ? `<rect x="0" y="${Math.max(0, options.shade.y)}" width="${options.width}" height="${options.shade.height}" fill="rgba(0,0,0,0.28)"/>`
    : ""
  const mute = options.mute ? `<rect width="100%" height="100%" fill="rgba(0,0,0,${options.mute})"/>` : ""
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${options.width}" height="${options.height}" viewBox="0 0 ${options.width} ${options.height}" xmlns="http://www.w3.org/2000/svg">
  ${mute}
  ${shade}
  ${texts}
</svg>`
}

const TIKTOK_FONT = "Arial, Helvetica Neue, sans-serif"

function outlined(line: string, x: number, y: number, size: number) {
  const content = xml(line)
  const stroke = Math.max(8, Math.round(size * 0.2))
  const shared = `x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-family="${TIKTOK_FONT}" font-size="${size}" font-weight="400"`
  return `<text ${shared} fill="#000" stroke="#000" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round">${content}</text><text ${shared} fill="#fff">${content}</text>`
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

function sizeFor(aspect: AspectRatio) {
  if (aspect === "9:16") return { width: 1080, height: 1920 }
  return { width: 1080, height: 1440 }
}

function even(value: number) {
  return Math.round(value)
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function xml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}
