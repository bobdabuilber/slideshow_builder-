import fs from "fs"
import path from "path"

const EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"])

export type HermitAsset = {
  name: string
  folder: "screenshots" | "lifestyle"
  relativePath: string
}

export function hermitAssetRoot() {
  return path.join(process.cwd(), "assets", "hermit-app")
}

export function listHermitAssets(root = hermitAssetRoot()) {
  const assets: HermitAsset[] = []
  for (const folder of ["screenshots", "lifestyle"] as const) {
    const dir = path.join(root, folder)
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir)) {
      if (!EXTENSIONS.has(path.extname(name).toLowerCase())) continue
      const full = path.join(dir, name)
      if (!fs.statSync(full).isFile()) continue
      assets.push({ name, folder, relativePath: path.posix.join(folder, name) })
    }
  }
  return assets.sort((a, b) => a.relativePath.localeCompare(b.relativePath))
}

export function resolveHermitAsset(relativePath: string, root = hermitAssetRoot()) {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "")
  if (normalized.includes("..")) throw new Error("That Hermit asset path is not allowed.")
  const full = path.resolve(root, normalized)
  const base = path.resolve(root)
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error("That Hermit asset path is not allowed.")
  return full
}

export function pickHermitAsset(assets: HermitAsset[], choice: string | null, random = Math.random, avoid?: string | null) {
  if (!assets.length) {
    throw new Error("Add a Hermit screenshot to assets/hermit-app before generating slide 5. Unrelated photos are not used in that quadrant.")
  }
  if (choice && choice !== "random") {
    const selected = assets.find((asset) => asset.relativePath === choice || asset.name === choice)
    if (!selected) throw new Error(`Hermit asset ${choice} is not in the local folder.`)
    return selected
  }
  const pool = assets.length > 1 && avoid ? assets.filter((asset) => asset.relativePath !== avoid) : assets
  const usable = pool.length ? pool : assets
  return usable[Math.min(usable.length - 1, Math.floor(random() * usable.length))]
}

export function saveHermitUpload(bytes: Buffer, filename: string, folder: "screenshots" | "lifestyle" = "screenshots", root = hermitAssetRoot()) {
  const ext = path.extname(filename).toLowerCase()
  if (!EXTENSIONS.has(ext)) throw new Error("Hermit assets must be PNG, JPG, JPEG, or WEBP.")
  const safe = path.basename(filename).replace(/[^a-zA-Z0-9._-]+/g, "-")
  const dir = path.join(root, folder)
  fs.mkdirSync(dir, { recursive: true })
  let destName = safe
  let dest = path.join(dir, destName)
  if (fs.existsSync(dest)) {
    const stem = path.basename(safe, ext)
    destName = `${stem}-${Date.now()}${ext}`
    dest = path.join(dir, destName)
  }
  fs.writeFileSync(dest, bytes)
  return { name: destName, folder, relativePath: path.posix.join(folder, destName) } satisfies HermitAsset
}

export function deleteHermitAsset(relativePath: string, root = hermitAssetRoot()) {
  const full = resolveHermitAsset(relativePath, root)
  if (!fs.existsSync(full)) throw new Error("That Hermit asset is already gone.")
  fs.unlinkSync(full)
}
