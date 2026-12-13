import fs from "fs"
import path from "path"

const EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"])

export const LIBRARY_FOLDERS = [
  "male aesthetic",
  "3 pictures",
  "investing",
  "coding",
  "content creation",
  "selling",
  "designing",
  "editing",
  "brain games",
  "random skills",
  "journaling",
  "reading",
  "studying",
  "learning languages",
  "sports",
  "gym",
  "running",
  "hermit",
] as const

export type LibraryFolder = (typeof LIBRARY_FOLDERS)[number]

export const COLLAGE_SLOTS = ["study", "reading-collage", "papers"] as const

export const SLOT_FOLDER: Record<string, LibraryFolder> = {
  portrait: "male aesthetic",
  study: "3 pictures",
  "reading-collage": "3 pictures",
  papers: "3 pictures",
  investing: "investing",
  coding: "coding",
  content: "content creation",
  selling: "selling",
  designing: "designing",
  editing: "editing",
  chess: "brain games",
  craft: "random skills",
  journaling: "journaling",
  reading: "reading",
  studying: "studying",
  languages: "learning languages",
  sports: "sports",
  gym: "gym",
  running: "running",
  hermit: "hermit",
}

export type UsageState = {
  counts: Record<string, number>
  lastUsed: string[]
}

export type LibraryFile = {
  name: string
  relativePath: string
}

export type LibraryFolderStatus = {
  name: LibraryFolder
  count: number
  minimum: number
  ready: boolean
  files: LibraryFile[]
}

const folderSet = new Set<string>(LIBRARY_FOLDERS)

export function libraryRoot() {
  return path.join(process.cwd(), "assets", "image-library")
}

export function ensureLibraryFolders(root = libraryRoot()) {
  fs.mkdirSync(root, { recursive: true })
  for (const folder of LIBRARY_FOLDERS) fs.mkdirSync(path.join(root, folder), { recursive: true })
  return root
}

export function minimumFor(folder: string) {
  return folder === "3 pictures" ? 3 : 1
}

export function scanLibrary(root = libraryRoot()): LibraryFolderStatus[] {
  return LIBRARY_FOLDERS.map((folder) => {
    const files = listFolder(folder, root)
    const minimum = minimumFor(folder)
    return { name: folder, count: files.length, minimum, ready: files.length >= minimum, files }
  })
}

export function librarySummary(folders = scanLibrary()) {
  const problems = folders.flatMap((folder) => (folder.ready ? [] : [folderProblem(folder.name, folder.count)]))
  return {
    folders,
    total: folders.reduce((sum, folder) => sum + folder.count, 0),
    populated: folders.filter((folder) => folder.count > 0).length,
    empty: folders.filter((folder) => folder.count === 0).length,
    ready: problems.length === 0,
    problems,
    root: libraryRoot(),
  }
}

export function assertLibraryReady(folders = scanLibrary()) {
  const summary = librarySummary(folders)
  if (!summary.ready) throw new Error(summary.problems.join("\n"))
  return summary
}

export function filesByFolder(folders = scanLibrary()) {
  return Object.fromEntries(folders.map((folder) => [folder.name, folder.files.map((file) => file.relativePath)])) as Record<string, string[]>
}

export function selectSlideshow(files: Record<string, string[]>, usage: UsageState, random = Math.random) {
  const problems = LIBRARY_FOLDERS.flatMap((folder) => {
    const count = files[folder]?.length ?? 0
    return count >= minimumFor(folder) ? [] : [folderProblem(folder, count)]
  })
  if (problems.length) throw new Error(problems.join("\n"))
  const chosen = new Set<string>()
  const selection: Record<string, string> = {}
  const collage = COLLAGE_SLOTS.map(() => takeOne(files["3 pictures"], usage, chosen, random, "3 pictures"))
  const shuffled = shuffle(collage, random)
  COLLAGE_SLOTS.forEach((slot, index) => {
    selection[slot] = shuffled[index]
  })
  for (const [slot, folder] of Object.entries(SLOT_FOLDER)) {
    if ((COLLAGE_SLOTS as readonly string[]).includes(slot)) continue
    selection[slot] = takeOne(files[folder], usage, chosen, random, folder)
  }
  return { selection, usage: remember(usage, Object.values(selection), true) }
}

export function selectReplacement(folder: string, files: string[], usage: UsageState, avoid: string[], replaced: string | null, random = Math.random) {
  const blocked = new Set(avoid)
  if (replaced) blocked.add(replaced)
  const pool = leastUsed(files.filter((file) => !blocked.has(file)), usage)
  if (!pool.length) throw new Error(`Cannot replace this image: the ${folder} folder has no other photograph.`)
  const file = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  const counts = { ...usage.counts, [file]: (usage.counts[file] ?? 0) + 1 }
  const lastUsed = [...usage.lastUsed.filter((item) => item !== replaced && item !== file), file]
  return { file, usage: { counts, lastUsed } }
}

export function readUsage(): UsageState {
  try {
    const parsed = JSON.parse(fs.readFileSync(usagePath(), "utf8")) as Partial<UsageState>
    const counts = parsed.counts && typeof parsed.counts === "object" ? parsed.counts : {}
    const lastUsed = Array.isArray(parsed.lastUsed) ? parsed.lastUsed.filter((item) => typeof item === "string") : []
    return { counts, lastUsed }
  } catch {
    return { counts: {}, lastUsed: [] }
  }
}

export function writeUsage(usage: UsageState) {
  fs.mkdirSync(path.dirname(usagePath()), { recursive: true })
  fs.writeFileSync(usagePath(), JSON.stringify(usage, null, 2))
}

export function pickSlideshowSelection(random = Math.random) {
  ensureLibraryFolders()
  const files = filesByFolder()
  const result = selectSlideshow(files, readUsage(), random)
  writeUsage(result.usage)
  return result.selection
}

export function pickReplacement(slotKey: string, avoid: string[], replaced: string | null, random = Math.random) {
  const folder = folderForSlot(slotKey)
  const files = listFolder(folder).map((file) => file.relativePath)
  const result = selectReplacement(folder, files, readUsage(), avoid, replaced, random)
  writeUsage(result.usage)
  return result.file
}

export function folderForSlot(slotKey: string) {
  const folder = SLOT_FOLDER[slotKey]
  if (!folder) throw new Error(`Cannot generate slideshow: no image folder is assigned to ${slotKey}.`)
  return folder
}

export function libraryFolderPath(folder: string, root = libraryRoot()) {
  if (!folderSet.has(folder)) throw new Error(`The ${folder} folder is not part of the image library.`)
  return path.join(root, folder)
}

export function resolveLibraryFile(relativePath: string, root = libraryRoot()) {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "")
  const [folder, name] = normalized.split("/")
  if (!folder || !name || normalized.split("/").length !== 2 || !folderSet.has(folder) || name.includes("..")) {
    throw new Error("That library path is not allowed.")
  }
  const full = path.resolve(root, folder, name)
  const base = path.resolve(root, folder)
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error("That library path is not allowed.")
  return full
}

export function libraryFileFromAttribution(value: string | null | undefined) {
  if (!value?.startsWith("library:")) return null
  return value.slice("library:".length)
}

export function saveLibraryUpload(folder: string, bytes: Buffer, filename: string, root = libraryRoot()) {
  if (!folderSet.has(folder)) throw new Error(`The ${folder} folder is not part of the image library.`)
  const ext = path.extname(filename).toLowerCase()
  if (!EXTENSIONS.has(ext)) throw new Error("Photographs must be PNG, JPG, JPEG, or WEBP.")
  const cleaned = path.basename(filename).replace(/[\\/]/g, "").replace(/^\.+/, "")
  if (!cleaned) throw new Error("That file name is not allowed.")
  ensureLibraryFolders(root)
  const dir = path.join(root, folder)
  let destName = cleaned
  let dest = path.join(dir, destName)
  if (fs.existsSync(dest)) {
    const stem = path.basename(cleaned, path.extname(cleaned))
    destName = `${stem}-${Date.now()}${path.extname(cleaned)}`
    dest = path.join(dir, destName)
  }
  fs.writeFileSync(dest, bytes)
  return { name: destName, relativePath: path.posix.join(folder, destName) }
}

function listFolder(folder: string, root = libraryRoot()): LibraryFile[] {
  const dir = path.join(root, folder)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => EXTENSIONS.has(path.extname(name).toLowerCase()) && !name.startsWith("."))
    .filter((name) => {
      const full = path.join(dir, name)
      return fs.statSync(full).isFile() && fs.statSync(full).size > 0
    })
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, relativePath: path.posix.join(folder, name) }))
}

function folderProblem(folder: string, count: number) {
  if (folder === "3 pictures") {
    const noun = count === 1 ? "image" : "images"
    return `Cannot generate slideshow: the 3 pictures folder contains ${count} valid ${noun}. Add at least 3 different photographs.`
  }
  return `Cannot generate slideshow: the ${folder} folder contains no valid images.`
}

function takeOne(files: string[], usage: UsageState, chosen: Set<string>, random: () => number, folder: string) {
  const pool = leastUsed(files.filter((file) => !chosen.has(file)), usage)
  if (!pool.length) throw new Error(folderProblem(folder, files.length))
  const file = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  chosen.add(file)
  return file
}

function leastUsed(files: string[], usage: UsageState) {
  if (!files.length) return []
  const recent = new Set(usage.lastUsed)
  const unusedRecently = files.filter((file) => !recent.has(file))
  const pool = unusedRecently.length ? unusedRecently : files
  const lowest = Math.min(...pool.map((file) => usage.counts[file] ?? 0))
  return pool.filter((file) => (usage.counts[file] ?? 0) === lowest)
}

function remember(usage: UsageState, paths: string[], replaceLastUsed: boolean): UsageState {
  const counts = { ...usage.counts }
  for (const file of paths) counts[file] = (counts[file] ?? 0) + 1
  return { counts, lastUsed: replaceLastUsed ? paths : [...usage.lastUsed.filter((file) => !paths.includes(file)), ...paths] }
}

function shuffle<T>(items: T[], random: () => number) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = copy[index]
    copy[index] = copy[swap]
    copy[swap] = current
  }
  return copy
}

function usagePath() {
  return path.join(process.cwd(), "data", "library-usage.json")
}
