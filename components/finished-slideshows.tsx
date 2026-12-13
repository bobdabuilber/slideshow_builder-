"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { api, mediaUrl } from "@/lib/client"
import { isActiveStatus, type Project, type ProjectStatus } from "@/lib/types"

type Slideshow = Project & {
  slides: Array<{ position: number; output_path: string | null; headline: string | null }>
}

const STATUS_LABEL: Record<string, string> = {
  queued: "Queued",
  discovering: "Choosing photos",
  ranking: "Checking",
  rendering: "Rendering",
  ready: "Ready",
  failed: "Failed",
  cancelled: "Cancelled",
  interrupted: "Paused",
}

export function FinishedSlideshows() {
  const [slideshows, setSlideshows] = useState<Slideshow[] | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    let stop = false
    const load = () => {
      api<{ slideshows: Slideshow[] }>("/api/slideshows")
        .then((data) => {
          if (!stop) setSlideshows(data.slideshows)
        })
        .catch((reason: unknown) => {
          if (!stop) setError(reason instanceof Error ? reason.message : "Could not load slideshows")
        })
    }
    load()
    const timer = setInterval(load, 2000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [])

  if (!slideshows) return <p className="text-sm text-muted-foreground">{error || "Loading slideshows"}</p>

  const finished = slideshows.filter((project) => project.status === "ready")
  const working = slideshows.filter((project) => project.status !== "ready")

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-heading text-4xl tracking-tight">Finished slideshows</h1>
        <p className="mt-2 text-sm text-muted-foreground">Slideshows generated from the local folders.</p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {working.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm text-muted-foreground">In progress</h2>
          {working.map((project) => (
            <SlideshowCard key={project.id} project={project} />
          ))}
        </section>
      )}
      {finished.length === 0 ? (
        <p className="text-sm text-muted-foreground">No finished slideshows yet. Generate one from the folders page.</p>
      ) : (
        <section className="flex flex-col gap-4">
          {finished.map((project) => (
            <SlideshowCard key={project.id} project={project} />
          ))}
        </section>
      )}
    </div>
  )
}

function SlideshowCard({ project }: { project: Slideshow }) {
  const status = project.status as ProjectStatus
  return (
    <article className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg">{project.title}</h2>
          <p className="text-xs text-muted-foreground">{new Date(project.created_at).toLocaleString()}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={status === "failed" ? "destructive" : status === "ready" ? "default" : "secondary"}>
            {STATUS_LABEL[status] ?? status}
            {isActiveStatus(status) ? ` ${project.progress}%` : ""}
          </Badge>
          <Link href={`/projects/${project.id}`} className="text-sm underline-offset-4 hover:underline">
            Open
          </Link>
          {status === "ready" && (
            <a className="text-sm underline-offset-4 hover:underline" href={`/api/projects/${project.id}/export?format=zip`}>
              Download zip
            </a>
          )}
        </div>
      </div>
      {project.error && status !== "ready" && <p className="mt-3 text-sm whitespace-pre-wrap text-destructive">{project.error}</p>}
      <div className="mt-4 flex gap-2 overflow-x-auto">
        {project.slides
          .filter((slide) => slide.output_path)
          .map((slide) => (
            <img
              key={slide.position}
              src={mediaUrl(project.id, slide.output_path, project.updated_at)}
              alt={slide.headline || `Slide ${slide.position}`}
              className="h-44 w-auto shrink-0 rounded-md"
            />
          ))}
      </div>
    </article>
  )
}
