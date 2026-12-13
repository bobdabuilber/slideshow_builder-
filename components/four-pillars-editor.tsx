"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { api, mediaUrl } from "@/lib/client"
import { isActiveStatus, type ImageSlot, type Job, type Project, type Slide, type StudioEvent } from "@/lib/types"

type Detail = {
  project: Project
  slides: Slide[]
  slots: ImageSlot[]
  job: Job | null
  events: StudioEvent[]
}

const NAMES = ["Hook", "Money", "Creativity", "Mind", "Body"]

export function FourPillarsEditor({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState(1)
  const [busy, setBusy] = useState("")

  async function load() {
    const next = await api<Detail>(`/api/projects/${id}`)
    setDetail(next)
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

  if (!detail) return <p className="text-sm text-muted-foreground">{error || "Loading Four Pillars"}</p>

  const slide = detail.slides.find((entry) => entry.position === selected) ?? detail.slides[0]
  const slots = detail.slots.filter((slot) => slot.slide_position === selected)
  const active = isActiveStatus(detail.project.status)
  const preview = slide?.output_path

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-xs tracking-[0.18em] text-muted-foreground uppercase">
            Library
          </Link>
          <h1 className="font-heading mt-2 text-4xl tracking-tight">{detail.project.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Four Pillars · {detail.project.aspect_ratio}</p>
        </div>
        <Badge variant={detail.project.status === "failed" ? "destructive" : detail.project.status === "ready" ? "default" : "secondary"}>
          {detail.project.status}
        </Badge>
      </div>

      <Progress value={detail.project.progress} />
      <p className="text-sm text-muted-foreground">{detail.project.message}</p>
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
              body: JSON.stringify({ fromStage: detail.project.status === "ready" ? "discover" : detail.project.stage }),
            }).then(() => undefined))}
          >
            {detail.project.status === "ready" ? "Regenerate slideshow" : "Resume"}
          </Button>
        )}
        <a className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm" href={`/api/projects/${id}/export?format=zip`}>
          Download zip
        </a>
        <Button variant="secondary" disabled={!preview} onClick={() => void run("export", async () => {
          const result = await api<{ directory: string }>(`/api/projects/${id}/export`, { method: "POST" })
          toast.success(`Saved to ${result.directory}`)
        })}>
          Save to export folder
        </Button>
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {detail.slides.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setSelected(entry.position)}
            className={`w-20 shrink-0 overflow-hidden rounded-lg ring-2 ${selected === entry.position ? "ring-primary" : "ring-transparent"}`}
          >
            {entry.output_path ? (
              <img src={mediaUrl(id, entry.output_path, detail.project.updated_at)} alt="" className="aspect-[3/4] w-full object-cover" />
            ) : (
              <span className="flex aspect-[3/4] items-center justify-center bg-muted text-xs">{NAMES[entry.position - 1]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="overflow-hidden rounded-2xl bg-black ring-1 ring-foreground/10">
          {preview ? (
            <img src={mediaUrl(id, preview, detail.project.updated_at)} alt={slide?.headline || ""} className="w-full" />
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center px-6 text-center text-sm text-muted-foreground">
              The slide appears here after rendering.
            </div>
          )}
          {preview && (
            <a className="block px-3 py-2 text-center text-sm" href={`/api/projects/${id}/export?slide=${selected}`}>
              Download {["01-hook", "02-money", "03-creativity", "04-mind", "05-body"][selected - 1]}.png
            </a>
          )}
        </div>

        {slide && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">{selected === 1 ? "Hook" : "Center headline"}</span>
              <Input
                key={`${slide.id}-headline`}
                defaultValue={slide.headline ?? ""}
                disabled={active}
                onBlur={(event) => {
                  if (event.target.value === (slide.headline ?? "")) return
                  void run("text", () => api(`/api/projects/${id}/slides/${slide.position}`, {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ headline: event.target.value, body: slide.body ?? "", placement: "center" }),
                  }).then(() => undefined))
                }}
              />
            </label>
            {selected === 1 && (
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="text-muted-foreground">Subtitle</span>
                <Input
                  key={`${slide.id}-body`}
                  defaultValue={slide.body ?? ""}
                  disabled={active}
                  onBlur={(event) => {
                    if (event.target.value === (slide.body ?? "")) return
                    void run("text", () => api(`/api/projects/${id}/slides/${slide.position}`, {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ headline: slide.headline ?? "", body: event.target.value, placement: "center" }),
                    }).then(() => undefined))
                  }}
                />
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {slots.map((slot) => (
                <div key={slot.id} className="rounded-xl border border-border p-3">
                  <p className="text-sm font-medium">{slot.label || slot.slot_key}</p>
                  {slot.local_path && (
                    <img src={mediaUrl(id, slot.local_path, detail.project.updated_at)} alt="" className="mt-2 aspect-square w-full rounded-md object-cover" />
                  )}
                  <div className="mt-2 flex flex-col gap-2">
                    {slot.label && slot.slot_key !== "portrait" && (
                      <Input
                        key={slot.label}
                        defaultValue={slot.label}
                        disabled={active}
                        onBlur={(event) => {
                          if (event.target.value === slot.label) return
                          void run("label", () => api(`/api/projects/${id}/slots/${slot.slot_key}`, {
                            method: "PATCH",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({ label: event.target.value }),
                          }).then(() => undefined))
                        }}
                      />
                    )}
                    <label className="text-xs text-muted-foreground">
                      Vertical crop
                      <input
                        className="mt-1 w-full"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        defaultValue={slot.crop_y}
                        disabled={active || slot.slot_key === "hermit"}
                        onPointerUp={(event) => {
                          void run("crop", () => api(`/api/projects/${id}/slots/${slot.slot_key}`, {
                            method: "PATCH",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({ cropY: Number(event.currentTarget.value) }),
                          }).then(() => undefined))
                        }}
                      />
                    </label>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={active || Boolean(busy)}
                      onClick={() => void run(slot.slot_key, () => api(`/api/projects/${id}/slots/${slot.slot_key}/regenerate`, { method: "POST" }).then(() => undefined))}
                    >
                      {slot.slot_key === "hermit" ? "Another Hermit image" : "Regenerate image"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              disabled={active || Boolean(busy)}
              onClick={() => void run("slide", () => api(`/api/projects/${id}/slides/${selected}/regenerate`, { method: "POST" }).then(() => undefined))}
            >
              Regenerate this slide
            </Button>
          </div>
        )}
      </div>

      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-xs tracking-[0.16em] text-muted-foreground uppercase">Image generation log</summary>
        <div className="mt-3 space-y-3 text-sm">
          {detail.slots.map((slot) => {
            const log = parseSelection(slot.selection_json)
            return (
              <div key={slot.id} className="border-t border-border pt-3">
                <p className="font-medium">{log?.slotId || slot.slot_id || slot.slot_key}</p>
                <p className="text-muted-foreground">{log?.label || slot.label}</p>
                <p>Folder: {log?.folder || "Assigned when the slideshow is generated"}</p>
                <p className="break-all">File: {log?.file || slot.attribution || "Not selected yet"}</p>
                <p>
                  Results {log?.attempts?.at(-1)?.resultsReturned ?? "—"} · downloaded {log?.retrieved ?? 0} · rejected {log?.rejected ?? 0} · attempts {log?.attempts?.length ?? 0} · cache {log?.fromCache ? "yes" : "no"}
                </p>
                <p>Relevance {log?.relevanceScore ?? "—"} · aesthetic {log?.aestheticScore ?? "—"}</p>
                <p className="break-all">Source: {log?.localFile && slot.slot_key === "hermit" ? log.localFile : log?.remoteUrl || slot.attribution || "—"}</p>
                {log?.error && <p className="text-destructive">{log.error}</p>}
                {log?.attempts?.map((attempt, index) => (
                  <p key={`${attempt.query}-${index}`} className="text-xs text-muted-foreground">
                    {index + 1}. [{attempt.kind || "search"}] {attempt.query}: {attempt.resultsReturned ?? attempt.retrieved ?? 0} results, {attempt.downloaded ?? attempt.retrieved ?? 0} downloaded, {attempt.rejected ?? 0} rejected
                    {attempt.reasons?.length ? ` · ${attempt.reasons.join("; ")}` : ""}
                    {attempt.error ? ` · ${attempt.error}` : ""}
                  </p>
                ))}
              </div>
            )
          })}
        </div>
      </details>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-xs tracking-[0.16em] text-muted-foreground uppercase">Log</p>
        <div className="mt-3 max-h-40 space-y-1 overflow-auto font-mono text-xs text-muted-foreground">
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

function parseSelection(value: string | null | undefined) {
  if (!value) return null
  try {
    return JSON.parse(value) as {
      slotId?: string
      label?: string
      folder?: string | null
      file?: string | null
      query?: string | null
      retrieved?: number
      rejected?: number
      fromCache?: boolean
      remoteUrl?: string | null
      localFile?: string | null
      relevanceScore?: number | null
      aestheticScore?: number | null
      error?: string | null
      attempts?: Array<{
        query: string
        kind?: string
        resultsReturned?: number
        downloaded?: number
        retrieved?: number
        rejected?: number
        reasons?: string[]
        error?: string
      }>
    }
  } catch {
    return null
  }
}
