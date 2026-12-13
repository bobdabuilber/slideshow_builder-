"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { FourPillarsEditor } from "@/components/four-pillars-editor"
import { api, mediaUrl } from "@/lib/client"
import { STAGES, isActiveStatus, type Analysis, type Candidate, type Job, type Placement, type Project, type Slide, type StudioEvent } from "@/lib/types"

type Detail = {
  project: Project
  slides: Slide[]
  candidates: Candidate[]
  job: Job | null
  events: StudioEvent[]
  analysis: Analysis | null
}

const STAGE_LABEL: Record<string, string> = {
  extract: "Extract",
  analyze: "Formula",
  discover: "Pinterest",
  rank: "Rank",
  generate: "Write",
  render: "Render",
}

export function ProjectWorkspace({ id }: { id: string }) {
  const router = useRouter()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState(1)
  const [draft, setDraft] = useState({ headline: "", body: "", placement: "bottom" as Placement, candidateId: "" })
  const [busy, setBusy] = useState("")
  const [variationCount, setVariationCount] = useState(1)

  async function load() {
    const next = await api<Detail>(`/api/projects/${id}`)
    setDetail(next)
    return next
  }

  useEffect(() => {
    let stop = false
    const run = () => {
      load().catch((reason: unknown) => {
        if (!stop) setError(reason instanceof Error ? reason.message : "Could not load project")
      })
    }
    run()
    const timer = setInterval(run, 1500)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [id])

  const slide = detail?.slides.find((entry) => entry.position === selected) ?? detail?.slides[0]
  const active = detail ? isActiveStatus(detail.project.status) : false

  useEffect(() => {
    if (!slide) return
    setDraft({
      headline: slide.headline ?? "",
      body: slide.body ?? "",
      placement: slide.placement ?? "bottom",
      candidateId: "",
    })
  }, [slide?.id, slide?.headline, slide?.body, slide?.placement, slide?.selected_path])

  const candidates = useMemo(
    () => (detail && slide ? detail.candidates.filter((candidate) => candidate.slide_position === slide.position) : []),
    [detail, slide]
  )

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label)
    setError("")
    try {
      await action()
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Request failed")
    } finally {
      setBusy("")
    }
  }

  if (!detail) return <p className="text-sm text-muted-foreground">{error || "Loading project"}</p>
  if (detail.project.template === "four-pillars") return <FourPillarsEditor id={id} />

  const previewPath = slide?.output_path || slide?.selected_path || slide?.reference_path || null
  const aspectClass = detail.project.aspect_ratio === "9:16" ? "aspect-[9/16]" : detail.project.aspect_ratio === "1:1" ? "aspect-square" : "aspect-[4/5]"

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link href="/" className="text-xs tracking-[0.18em] text-muted-foreground uppercase">
            Library
          </Link>
          <input
            className="font-heading mt-2 w-full bg-transparent text-4xl tracking-tight outline-none"
            value={detail.project.title}
            onChange={(event) => setDetail({ ...detail, project: { ...detail.project, title: event.target.value } })}
            onBlur={() => {
              void api(`/api/projects/${id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ title: detail.project.title }),
              })
            }}
          />
          <p className="mt-2 text-sm text-muted-foreground">{detail.project.source_url || "Uploaded reference slides"}</p>
        </div>
        <Badge variant={detail.project.status === "failed" ? "destructive" : detail.project.status === "ready" ? "default" : "secondary"}>
          {detail.project.status}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        {STAGES.map((stage) => {
          const state = stageState(stage, detail.project)
          return (
            <div
              key={stage}
              className={`rounded-lg border px-3 py-2 text-xs ${
                state === "active"
                  ? "border-primary bg-primary/15 text-foreground"
                  : state === "failed"
                    ? "border-destructive/50 text-destructive"
                    : state === "done"
                      ? "border-border text-foreground"
                      : "border-border/60 text-muted-foreground"
              }`}
            >
              {STAGE_LABEL[stage]}
            </div>
          )
        })}
      </div>

      <div>
        <Progress value={detail.project.progress} />
        <p className="mt-2 text-sm text-muted-foreground">{detail.project.message || "Waiting"}</p>
      </div>

      {(error || detail.project.error) && (
        <pre className="overflow-auto rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs whitespace-pre-wrap">
          {error || detail.project.error}
        </pre>
      )}

      <div className="flex flex-wrap gap-2">
        {active ? (
          <Button variant="destructive" disabled={Boolean(busy)} onClick={() => void run("cancel", () => api(`/api/projects/${id}/cancel`, { method: "POST" }).then(() => undefined))}>
            Cancel
          </Button>
        ) : (
          <Button
            disabled={Boolean(busy)}
            onClick={() => void run("resume", () => api(`/api/projects/${id}/generate`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ fromStage: detail.project.stage }),
            }).then(() => undefined))}
          >
            {detail.project.status === "ready" ? "Rerun this stage" : "Resume"}
          </Button>
        )}
        {detail.project.source_url && (
          <Button variant="outline" disabled={Boolean(busy) || active} onClick={() => void run("restart", () => api(`/api/projects/${id}/generate`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ fromStage: "extract" }),
          }).then(() => undefined))}>
            Start over
          </Button>
        )}
        <Button variant="outline" disabled={Boolean(busy) || active || !detail.slides.length} onClick={() => void run("duplicate", async () => {
          const result = await api<{ project: Project }>(`/api/projects/${id}/duplicate`, { method: "POST" })
          router.push(`/projects/${result.project.id}`)
        })}>
          Duplicate
        </Button>
        <div className="flex items-center gap-2">
          <Input
            className="w-16"
            type="number"
            min={1}
            max={4}
            value={variationCount}
            onChange={(event) => setVariationCount(Number(event.target.value))}
          />
          <Button variant="outline" disabled={Boolean(busy) || active || !detail.slides.length} onClick={() => void run("variations", async () => {
            const result = await api<{ projects: Project[] }>(`/api/projects/${id}/variations`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ count: variationCount }),
            })
            if (result.projects[0]) router.push(`/projects/${result.projects[0].id}`)
          })}>
            New variations
          </Button>
        </div>
        <a className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm" href={`/api/projects/${id}/export?format=zip`}>
          Download zip
        </a>
        <Button variant="secondary" disabled={!slide?.output_path} onClick={() => void run("export", async () => {
          const result = await api<{ directory: string }>(`/api/projects/${id}/export`, { method: "POST" })
          toast.success(`Saved to ${result.directory}`)
        })}>
          Save to export folder
        </Button>
        <Button variant="ghost" disabled={Boolean(busy)} onClick={() => void run("delete", async () => {
          await api(`/api/projects/${id}`, { method: "DELETE" })
          router.push("/")
        })}>
          Delete
        </Button>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className={`mx-auto w-full max-w-sm overflow-hidden rounded-2xl bg-black ring-1 ring-foreground/10 ${aspectClass}`}>
          {previewPath ? (
            <img
              src={mediaUrl(id, previewPath, detail.project.updated_at)}
              alt={slide?.headline || "Slide preview"}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full min-h-80 items-center justify-center px-6 text-center text-sm text-white/70">
              The rendered slide will land here.
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {detail.slides.map((entry) => {
              const thumb = entry.output_path || entry.reference_path
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelected(entry.position)}
                  className={`w-16 shrink-0 overflow-hidden rounded-lg ring-2 ${selected === entry.position ? "ring-primary" : "ring-transparent"}`}
                >
                  {thumb ? (
                    <img src={mediaUrl(id, thumb, detail.project.updated_at)} alt="" className="aspect-[4/5] w-full object-cover" />
                  ) : (
                    <span className="flex aspect-[4/5] items-center justify-center bg-muted text-xs">{entry.position}</span>
                  )}
                </button>
              )
            })}
          </div>

          {detail.analysis && (
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">{detail.analysis.formulaName}</p>
              <p className="mt-2 text-sm leading-relaxed">{detail.analysis.whyItWorks}</p>
              <p className="mt-2 text-sm text-muted-foreground">{detail.analysis.visualStyle}</p>
            </div>
          )}

          {slide && (
            <div className="grid gap-3">
              <p className="text-sm text-muted-foreground">
                Slide {slide.position}{slide.role ? ` · ${slide.role}` : ""}
                {slide.score != null ? ` · similarity ${slide.score.toFixed(2)}` : ""}
              </p>
              {slide.on_screen_text && <p className="text-sm text-muted-foreground">Original: {slide.on_screen_text}</p>}
              <Input
                value={draft.headline}
                disabled={active}
                onChange={(event) => setDraft({ ...draft, headline: event.target.value })}
                placeholder="Headline"
              />
              <Textarea
                value={draft.body}
                disabled={active}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                placeholder="Supporting line"
              />
              <select
                className="h-8 w-fit rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={draft.placement}
                disabled={active}
                onChange={(event) => setDraft({ ...draft, placement: event.target.value as Placement })}
              >
                <option value="top">Text at top</option>
                <option value="center">Text centered</option>
                <option value="bottom">Text at bottom</option>
              </select>
              {candidates.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {candidates.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      disabled={active}
                      onClick={() => setDraft({ ...draft, candidateId: candidate.id })}
                      className={`overflow-hidden rounded-lg ring-2 ${draft.candidateId === candidate.id || (!draft.candidateId && slide.selected_path === candidate.local_path) ? "ring-primary" : "ring-transparent"}`}
                      title={candidate.reason || candidate.source}
                    >
                      <img src={mediaUrl(id, candidate.local_path, detail.project.updated_at)} alt="" className="aspect-square w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={active || Boolean(busy)}
                  onClick={() => void run("save", async () => {
                    await api(`/api/projects/${id}/slides/${slide.position}`, {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        headline: draft.headline,
                        body: draft.body,
                        placement: draft.placement,
                        candidateId: draft.candidateId || undefined,
                      }),
                    })
                    toast.success(`Updated slide ${String(slide.position).padStart(2, "0")}`)
                  })}
                >
                  Update slide
                </Button>
                {slide.output_path && (
                  <a className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm" href={`/api/projects/${id}/export?slide=${slide.position}`}>
                    Download slide-{String(slide.position).padStart(2, "0")}.png
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Log</p>
        <div className="mt-3 max-h-48 space-y-1 overflow-auto font-mono text-xs text-muted-foreground">
          {detail.events.length === 0 && <p>No events yet.</p>}
          {detail.events.map((event) => (
            <p key={event.id} className={event.level === "error" ? "text-destructive" : ""}>
              {event.message}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}

function stageState(stage: string, project: Project) {
  const current = STAGES.indexOf(project.stage)
  const index = STAGES.indexOf(stage as (typeof STAGES)[number])
  if (project.status === "ready") return "done"
  if (index < current) return "done"
  if (index === current) {
    if (project.status === "failed") return "failed"
    if (project.status === "cancelled" || project.status === "interrupted") return "paused"
    return "active"
  }
  return "pending"
}
