import { activeJob, getJob, insertJob, nextQueuedJob, now, recoverInterruptedJobs, updateJob, updateProject } from "./db"
import { CancelledError, errorMessage } from "./errors"
import { runPipeline } from "./pipeline"
import type { Stage } from "./types"

type QueueState = {
  timer?: ReturnType<typeof setInterval>
  busy: boolean
  recovered: boolean
  controllers: Map<string, AbortController>
}

const globalState = globalThis as unknown as { __hermitQueue?: QueueState }

function state() {
  if (!globalState.__hermitQueue) {
    globalState.__hermitQueue = { busy: false, recovered: false, controllers: new Map() }
  }
  return globalState.__hermitQueue
}

export function ensureQueue() {
  const queue = state()
  if (!queue.recovered) {
    recoverInterruptedJobs()
    queue.recovered = true
  }
  if (queue.timer) return
  const timer = setInterval(() => {
    void tick()
  }, 800)
  timer.unref()
  queue.timer = timer
  void tick()
}

export function enqueue(projectId: string, fromStage: Stage) {
  if (activeJob(projectId)) throw new Error("This project already has a generation running.")
  const stamp = now()
  const id = crypto.randomUUID()
  insertJob({
    id,
    project_id: projectId,
    from_stage: fromStage,
    status: "queued",
    progress: 0,
    message: "Queued",
    error: null,
    created_at: stamp,
    updated_at: stamp,
    started_at: null,
    finished_at: null,
  })
  updateProject(projectId, { status: "queued", stage: fromStage, error: null, message: "Queued" })
  ensureQueue()
  return id
}

export function cancelProject(projectId: string) {
  const job = activeJob(projectId)
  const message = "Generation cancelled"
  if (job) {
    updateJob(job.id, { status: "cancelled", error: message, finished_at: now() })
    state().controllers.get(job.id)?.abort()
  }
  updateProject(projectId, { status: "cancelled", message, error: null })
}

async function tick() {
  const queue = state()
  if (queue.busy) return
  const job = nextQueuedJob()
  if (!job) return
  queue.busy = true
  const controller = new AbortController()
  queue.controllers.set(job.id, controller)
  updateJob(job.id, { status: "running", started_at: now(), error: null })
  try {
    await runPipeline(job, controller.signal)
    const current = getJob(job.id)
    if (current?.status === "running") {
      updateJob(job.id, { status: "completed", progress: 100, message: "Slideshow ready", finished_at: now() })
    }
  } catch (error) {
    const current = getJob(job.id)
    if (error instanceof CancelledError || controller.signal.aborted || current?.status === "cancelled") {
      if (current?.status === "running") {
        updateJob(job.id, { status: "cancelled", error: "Generation cancelled", finished_at: now() })
        updateProject(job.project_id, { status: "cancelled", message: "Generation cancelled" })
      }
    } else {
      const message = errorMessage(error)
      console.error(`[hermit] ${message}`)
      updateJob(job.id, { status: "failed", error: message, message, finished_at: now() })
      updateProject(job.project_id, { status: "failed", error: message, message })
    }
  } finally {
    queue.controllers.delete(job.id)
    queue.busy = false
  }
}
