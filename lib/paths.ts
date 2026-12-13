import fs from "fs"
import path from "path"

export function dataDir() {
  const dir = path.join(process.cwd(), "data")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function projectsDir() {
  const dir = path.join(dataDir(), "projects")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function projectDir(id: string) {
  assertId(id)
  return path.join(projectsDir(), id)
}

export function resolveInside(projectId: string, relativePath: string) {
  const root = path.resolve(projectDir(projectId))
  const full = path.resolve(root, relativePath)
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error("That file path is outside the project folder")
  }
  return full
}

export function ensureProjectFolders(id: string) {
  const root = projectDir(id)
  for (const name of ["reference", "pinterest", "selected", "generated", "exports"]) {
    fs.mkdirSync(path.join(root, name), { recursive: true })
  }
  return root
}

export function slideFileName(position: number, extension: string) {
  return `slide-${String(position).padStart(2, "0")}.${extension}`
}

export function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2))
}

export function readJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as T
}

function assertId(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Invalid project id")
  }
}
