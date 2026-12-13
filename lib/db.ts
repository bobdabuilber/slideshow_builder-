import fs from "fs"
import Database from "better-sqlite3"
import path from "path"
import { dataDir, projectDir } from "./paths"
import type { Candidate, ImageSlot, Job, Project, Slide, Stage, StudioEvent } from "./types"

type Db = Database.Database

const globalForDb = globalThis as unknown as { slideshowDb?: Db }

export function now() {
  return new Date().toISOString()
}

export function getDb() {
  if (!globalForDb.slideshowDb) {
    const file = path.join(dataDir(), "slideshow.db")
    const db = new Database(file)
    db.pragma("journal_mode = WAL")
    db.pragma("foreign_keys = ON")
    db.pragma("busy_timeout = 5000")
    migrate(db)
    globalForDb.slideshowDb = db
  }
  ensureColumns(globalForDb.slideshowDb)
  return globalForDb.slideshowDb
}

function migrate(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_url TEXT,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      stage TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      message TEXT,
      error TEXT,
      variation_of TEXT,
      variation_index INTEGER NOT NULL DEFAULT 0,
      aspect_ratio TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS slides (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      role TEXT,
      reference_path TEXT,
      on_screen_text TEXT,
      visual_description TEXT,
      search_queries TEXT,
      headline TEXT,
      body TEXT,
      placement TEXT,
      selected_path TEXT,
      output_path TEXT,
      score REAL,
      score_reason TEXT,
      UNIQUE(project_id, position)
    );

    CREATE TABLE IF NOT EXISTS candidates (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      slide_position INTEGER NOT NULL,
      source TEXT NOT NULL,
      remote_url TEXT,
      local_path TEXT NOT NULL,
      query TEXT,
      score REAL,
      reason TEXT
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      from_stage TEXT NOT NULL,
      status TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      message TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      job_id TEXT,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spend (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT,
      provider TEXT NOT NULL,
      amount_usd REAL NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_slides_project ON slides(project_id, position);
    CREATE INDEX IF NOT EXISTS idx_candidates_project ON candidates(project_id, slide_position);

    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      slide_position INTEGER NOT NULL,
      slot_key TEXT NOT NULL,
      label TEXT,
      source_type TEXT NOT NULL,
      search_queries TEXT,
      local_path TEXT,
      remote_url TEXT,
      attribution TEXT,
      score REAL,
      crop_x REAL NOT NULL DEFAULT 0.5,
      crop_y REAL NOT NULL DEFAULT 0.5,
      UNIQUE(project_id, slot_key)
    );
  `)
  ensureColumns(db)
}

function ensureColumns(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      slide_position INTEGER NOT NULL,
      slot_key TEXT NOT NULL,
      label TEXT,
      source_type TEXT NOT NULL,
      search_queries TEXT,
      local_path TEXT,
      remote_url TEXT,
      attribution TEXT,
      score REAL,
      crop_x REAL NOT NULL DEFAULT 0.5,
      crop_y REAL NOT NULL DEFAULT 0.5,
      UNIQUE(project_id, slot_key)
    );
  `)
  if (!hasColumn(db, "projects", "template")) {
    db.exec(`ALTER TABLE projects ADD COLUMN template TEXT NOT NULL DEFAULT 'viral'`)
  }
  if (!hasColumn(db, "candidates", "slot_key")) {
    db.exec(`ALTER TABLE candidates ADD COLUMN slot_key TEXT`)
  }
  if (!hasColumn(db, "slots", "slot_id")) {
    db.exec(`ALTER TABLE slots ADD COLUMN slot_id TEXT`)
  }
  if (!hasColumn(db, "slots", "selection_json")) {
    db.exec(`ALTER TABLE slots ADD COLUMN selection_json TEXT`)
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_cache (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      query TEXT NOT NULL,
      remote_url TEXT,
      local_path TEXT NOT NULL,
      subject_match INTEGER,
      relevance_score REAL,
      aesthetic_score REAL,
      quality_score REAL,
      crop_score REAL,
      detected_subject TEXT,
      rejection_reason TEXT,
      width INTEGER,
      height INTEGER,
      approved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_image_cache_category ON image_cache(category, query);
  `)
}

function hasColumn(db: Db, table: string, name: string) {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return rows.some((row) => row.name === name)
}

export function listProjects() {
  return getDb()
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM slides s WHERE s.project_id = p.id) AS slide_count
       FROM projects p ORDER BY updated_at DESC`
    )
    .all() as Project[]
}

export function getProject(id: string) {
  return (
    (getDb().prepare(`SELECT * FROM projects WHERE id = ?`).get(id) as Project | undefined) ?? null
  )
}

export function insertProject(project: Project) {
  getDb()
    .prepare(
      `INSERT INTO projects (
        id, title, source_url, platform, status, stage, progress, message, error,
        variation_of, variation_index, template, aspect_ratio, created_at, updated_at
      ) VALUES (
        @id, @title, @source_url, @platform, @status, @stage, @progress, @message, @error,
        @variation_of, @variation_index, @template, @aspect_ratio, @created_at, @updated_at
      )`
    )
    .run(project)
}

const projectColumns = new Set([
  "title",
  "source_url",
  "platform",
  "status",
  "stage",
  "progress",
  "message",
  "error",
  "variation_of",
  "variation_index",
  "template",
  "aspect_ratio",
])

export function updateProject(id: string, patch: Partial<Project>) {
  const entries = Object.entries(patch).filter(([key]) => projectColumns.has(key))
  if (!entries.length) return
  const assignments = entries.map(([key]) => `${key} = @${key}`).join(", ")
  getDb()
    .prepare(`UPDATE projects SET ${assignments}, updated_at = @updated_at WHERE id = @id`)
    .run({ ...Object.fromEntries(entries), id, updated_at: now() })
}

export function listSlides(projectId: string) {
  return getDb()
    .prepare(`SELECT * FROM slides WHERE project_id = ? ORDER BY position ASC`)
    .all(projectId) as Slide[]
}

export function getSlide(projectId: string, position: number) {
  return (
    (getDb()
      .prepare(`SELECT * FROM slides WHERE project_id = ? AND position = ?`)
      .get(projectId, position) as Slide | undefined) ?? null
  )
}

export function insertSlide(slide: Slide) {
  getDb()
    .prepare(
      `INSERT INTO slides (
        id, project_id, position, role, reference_path, on_screen_text, visual_description,
        search_queries, headline, body, placement, selected_path, output_path, score, score_reason
      ) VALUES (
        @id, @project_id, @position, @role, @reference_path, @on_screen_text, @visual_description,
        @search_queries, @headline, @body, @placement, @selected_path, @output_path, @score, @score_reason
      )`
    )
    .run(slide)
}

const slideColumns = new Set([
  "role",
  "reference_path",
  "on_screen_text",
  "visual_description",
  "search_queries",
  "headline",
  "body",
  "placement",
  "selected_path",
  "output_path",
  "score",
  "score_reason",
])

export function updateSlide(id: string, patch: Partial<Slide>) {
  const entries = Object.entries(patch).filter(([key]) => slideColumns.has(key))
  if (!entries.length) return
  const assignments = entries.map(([key]) => `${key} = @${key}`).join(", ")
  getDb().prepare(`UPDATE slides SET ${assignments} WHERE id = @id`).run({
    ...Object.fromEntries(entries),
    id,
  })
}

export function listCandidates(projectId: string, position?: number) {
  if (position) {
    return getDb()
      .prepare(
        `SELECT * FROM candidates WHERE project_id = ? AND slide_position = ? ORDER BY score DESC, id ASC`
      )
      .all(projectId, position) as Candidate[]
  }
  return getDb()
    .prepare(`SELECT * FROM candidates WHERE project_id = ? ORDER BY slide_position ASC, score DESC`)
    .all(projectId) as Candidate[]
}

export function getCandidate(id: string) {
  return (getDb().prepare(`SELECT * FROM candidates WHERE id = ?`).get(id) as Candidate | undefined) ?? null
}

export function insertCandidate(candidate: Candidate) {
  const db = getDb()
  db.prepare(
    `INSERT INTO candidates (
        id, project_id, slide_position, source, remote_url, local_path, query, score, reason
      ) VALUES (
        @id, @project_id, @slide_position, @source, @remote_url, @local_path, @query, @score, @reason
      )`
  ).run(candidate)
  if (candidate.slot_key) {
    db.prepare(`UPDATE candidates SET slot_key = ? WHERE id = ?`).run(candidate.slot_key, candidate.id)
  }
}

export function listSlots(projectId: string) {
  return getDb()
    .prepare(`SELECT * FROM slots WHERE project_id = ? ORDER BY slide_position ASC, slot_key ASC`)
    .all(projectId) as ImageSlot[]
}

export function getSlot(projectId: string, slotKey: string) {
  return (
    (getDb().prepare(`SELECT * FROM slots WHERE project_id = ? AND slot_key = ?`).get(projectId, slotKey) as
      | ImageSlot
      | undefined) ?? null
  )
}

export function insertSlot(slot: ImageSlot) {
  getDb()
    .prepare(
      `INSERT INTO slots (
        id, project_id, slide_position, slot_key, label, source_type, search_queries,
        local_path, remote_url, attribution, score, crop_x, crop_y
      ) VALUES (
        @id, @project_id, @slide_position, @slot_key, @label, @source_type, @search_queries,
        @local_path, @remote_url, @attribution, @score, @crop_x, @crop_y
      )`
    )
    .run(slot)
}

export function updateSlot(id: string, patch: Partial<ImageSlot>) {
  const allowed = new Set([
    "label",
    "source_type",
    "search_queries",
    "local_path",
    "remote_url",
    "attribution",
    "score",
    "crop_x",
    "crop_y",
    "slot_id",
    "selection_json",
  ])
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key))
  if (!entries.length) return
  const assignments = entries.map(([key]) => `${key} = @${key}`).join(", ")
  getDb()
    .prepare(`UPDATE slots SET ${assignments} WHERE id = @id`)
    .run({ ...Object.fromEntries(entries), id })
}

export function clearSlotCandidates(projectId: string, slotKey: string) {
  getDb().prepare(`DELETE FROM candidates WHERE project_id = ? AND slot_key = ?`).run(projectId, slotKey)
}

export function listSlotCandidates(projectId: string, slotKey: string) {
  return getDb()
    .prepare(`SELECT * FROM candidates WHERE project_id = ? AND slot_key = ? ORDER BY score DESC, id ASC`)
    .all(projectId, slotKey) as Candidate[]
}

export function updateCandidate(id: string, patch: Partial<Pick<Candidate, "score" | "reason">>) {
  getDb()
    .prepare(`UPDATE candidates SET score = COALESCE(@score, score), reason = COALESCE(@reason, reason) WHERE id = @id`)
    .run({ id, score: patch.score ?? null, reason: patch.reason ?? null })
}

export function clearSlides(projectId: string) {
  const db = getDb()
  db.prepare(`DELETE FROM candidates WHERE project_id = ?`).run(projectId)
  db.prepare(`DELETE FROM slides WHERE project_id = ?`).run(projectId)
}

export function clearCandidates(projectId: string) {
  getDb().prepare(`DELETE FROM candidates WHERE project_id = ?`).run(projectId)
}

export function insertJob(job: Job) {
  getDb()
    .prepare(
      `INSERT INTO jobs (
        id, project_id, from_stage, status, progress, message, error,
        created_at, updated_at, started_at, finished_at
      ) VALUES (
        @id, @project_id, @from_stage, @status, @progress, @message, @error,
        @created_at, @updated_at, @started_at, @finished_at
      )`
    )
    .run(job)
}

export function getJob(id: string) {
  return (getDb().prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as Job | undefined) ?? null
}

export function latestJob(projectId: string) {
  return (
    (getDb()
      .prepare(`SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(projectId) as Job | undefined) ?? null
  )
}

export function activeJob(projectId: string) {
  return (
    (getDb()
      .prepare(
        `SELECT * FROM jobs WHERE project_id = ? AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1`
      )
      .get(projectId) as Job | undefined) ?? null
  )
}

export function nextQueuedJob() {
  return (
    (getDb()
      .prepare(`SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1`)
      .get() as Job | undefined) ?? null
  )
}

export function updateJob(id: string, patch: Partial<Job>) {
  const allowed = new Set(["status", "progress", "message", "error", "started_at", "finished_at"])
  const entries = Object.entries(patch).filter(([key]) => allowed.has(key))
  if (!entries.length) return
  const assignments = entries.map(([key]) => `${key} = @${key}`).join(", ")
  getDb()
    .prepare(`UPDATE jobs SET ${assignments}, updated_at = @updated_at WHERE id = @id`)
    .run({ ...Object.fromEntries(entries), id, updated_at: now() })
}

export function addEvent(projectId: string, jobId: string | null, level: "info" | "error", message: string) {
  getDb()
    .prepare(
      `INSERT INTO events (project_id, job_id, level, message, created_at) VALUES (?, ?, ?, ?, ?)`
    )
    .run(projectId, jobId, level, message, now())
}

export function listEvents(projectId: string, limit = 40) {
  return getDb()
    .prepare(`SELECT * FROM events WHERE project_id = ? ORDER BY id DESC LIMIT ?`)
    .all(projectId, limit) as StudioEvent[]
}

export function addSpend(projectId: string | null, provider: string, amountUsd: number, detail: string) {
  getDb()
    .prepare(
      `INSERT INTO spend (project_id, provider, amount_usd, detail, created_at) VALUES (?, ?, ?, ?, ?)`
    )
    .run(projectId, provider, amountUsd, detail, now())
}

export function totalSpend() {
  const row = getDb().prepare(`SELECT COALESCE(SUM(amount_usd), 0) AS total FROM spend`).get() as {
    total: number
  }
  return row.total
}

export function resetSpend() {
  getDb().prepare(`DELETE FROM spend`).run()
}

export function deleteProjectRecords(id: string) {
  const db = getDb()
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM spend WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM events WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM jobs WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM candidates WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM slots WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM slides WHERE project_id = ?`).run(id)
    db.prepare(`DELETE FROM projects WHERE id = ?`).run(id)
  })
  tx()
  fs.rmSync(projectDir(id), { recursive: true, force: true })
}

export function recoverInterruptedJobs() {
  const stamp = now()
  const message = "Stopped because the app restarted. Resume to continue this project."
  getDb()
    .prepare(
      `UPDATE jobs SET status = 'interrupted', error = ?, finished_at = ?, updated_at = ? WHERE status = 'running'`
    )
    .run(message, stamp, stamp)
  getDb()
    .prepare(
      `UPDATE projects SET status = 'interrupted', message = ?, error = ?, updated_at = ?
       WHERE status IN ('extracting', 'analyzing', 'discovering', 'ranking', 'generating', 'rendering')
         AND id IN (SELECT project_id FROM jobs WHERE status = 'interrupted' AND finished_at = ?)`
    )
    .run(message, message, stamp, stamp)
}

export function isStage(value: string): value is Stage {
  return ["extract", "analyze", "discover", "rank", "generate", "render"].includes(value)
}
