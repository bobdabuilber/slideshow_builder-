"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/client"
import { isActiveStatus, type Project } from "@/lib/types"

type HomeData = {
  projects: Project[]
  keys: { openai: boolean; apify: boolean; pexels: boolean }
  spend: { usedUsd: number; limitUsd: number }
}

const STATUS_LABEL: Record<string, string> = {
  queued: "Queued",
  extracting: "Extracting",
  analyzing: "Reading formula",
  discovering: "Searching",
  ranking: "Ranking",
  generating: "Writing",
  rendering: "Rendering",
  ready: "Ready",
  failed: "Failed",
  cancelled: "Cancelled",
  interrupted: "Paused",
}

export function StudioHome() {
  const router = useRouter()
  const [data, setData] = useState<HomeData | null>(null)
  const [url, setUrl] = useState("")
  const [title, setTitle] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function load() {
    const next = await api<HomeData>("/api/projects")
    setData(next)
  }

  useEffect(() => {
    let stop = false
    const run = () => {
      load().catch((reason: unknown) => {
        if (!stop) setError(reason instanceof Error ? reason.message : "Could not load projects")
      })
    }
    run()
    const timer = setInterval(run, 2000)
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [])

  async function startFromUrl(event: React.FormEvent) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      const result = await api<{ project: Project }>("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, title: title || undefined }),
      })
      router.push(`/projects/${result.project.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start")
      setPending(false)
    }
  }

  async function startFromFiles(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError("")
    try {
      const result = await api<{ project: Project }>("/api/projects/upload", { method: "POST", body: form })
      router.push(`/projects/${result.project.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload")
      setPending(false)
    }
  }

  const missingKey = data && (!data.keys.openai || !data.keys.apify)

  return (
    <div className="flex flex-col gap-10">
      <section className="grid items-end gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <p className="text-xs tracking-[0.22em] text-muted-foreground uppercase">Local production</p>
          <h1 className="font-heading mt-3 max-w-xl text-5xl leading-[1.02] tracking-tight">
            Turn a viral slideshow into a Hermit post.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
            Paste a link. The studio pulls the slides, names the formula, finds close photographs, and writes a version you can edit on this Mac.
          </p>
          {data && (
            <p className="mt-6 text-sm text-muted-foreground">
              API spend ${data.spend.usedUsd.toFixed(2)}
              {data.spend.limitUsd > 0 ? ` of $${data.spend.limitUsd.toFixed(2)}` : ""}
            </p>
          )}
        </div>
        <Card>
          <CardHeader>
            <CardTitle>New slideshow</CardTitle>
            <CardDescription>Instagram or TikTok photo posts.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={startFromUrl}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="url">Slideshow URL</Label>
                <Input
                  id="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://www.instagram.com/p/..."
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="title">Title</Label>
                <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Optional" />
              </div>
              <Button type="submit" disabled={pending}>
                {pending ? "Starting" : "Extract and adapt"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      {missingKey && (
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          Add OPENAI_API_KEY and APIFY_TOKEN to .env.local, then restart the dev server. PEXELS_API_KEY is optional.
        </p>
      )}
      {error && <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}

      <section className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <div>
          <h2 className="font-heading text-2xl">Library</h2>
          <div className="mt-4 flex flex-col gap-2">
            {data && data.projects.length === 0 && (
              <p className="text-sm text-muted-foreground">Projects you start will stay on this Mac, in the data folder.</p>
            )}
            {data?.projects.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:bg-muted/40"
              >
                <span>
                  <span className="block font-medium">{project.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {project.slide_count ?? 0} slides · {project.template === "four-pillars" ? "Four Pillars" : project.platform} · {project.aspect_ratio}
                  </span>
                </span>
                <Badge variant={project.status === "failed" ? "destructive" : project.status === "ready" ? "default" : "secondary"}>
                  {STATUS_LABEL[project.status] ?? project.status}
                  {isActiveStatus(project.status) ? ` ${project.progress}%` : ""}
                </Badge>
              </Link>
            ))}
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Start from images</CardTitle>
            <CardDescription>Use this when you already have the reference slides.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-3" onSubmit={startFromFiles}>
              <Input name="title" placeholder="Title" />
              <Input name="images" type="file" accept="image/*" multiple required />
              <Button type="submit" variant="secondary" disabled={pending}>
                Analyze these slides
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>
      <FourPillarsStart pending={pending} onStart={startPillars} />
    </div>
  )

  async function startPillars(form: FormData) {
    setPending(true)
    setError("")
    try {
      const result = await api<{ projects: Project[] }>("/api/projects/four-pillars", { method: "POST", body: form })
      router.push(`/projects/${result.projects[0].id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start Four Pillars")
      setPending(false)
    }
  }
}

function FourPillarsStart({ pending, onStart }: { pending: boolean; onStart: (form: FormData) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Four Pillars</CardTitle>
        <CardDescription>
          Five slides built from the local image library. Add photographs in each folder, then generate. No Pinterest search runs for this template.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <VariationForm pending={pending} onStart={onStart} />
      </CardContent>
    </Card>
  )
}

function VariationForm({ pending, onStart }: { pending: boolean; onStart: (form: FormData) => void }) {
  const [count, setCount] = useState(1)
  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        form.set("variations", String(count))
        onStart(form)
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Hook</span>
        <Input name="hook" defaultValue="10/10 habits to get dangerously over-educated" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Subtitle</span>
        <Input name="subtitle" defaultValue="(niche version)" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Aspect</span>
        <select name="aspect" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm" defaultValue="3:4">
          <option value="3:4">3:4 · 1080×1440</option>
          <option value="9:16">9:16 · 1080×1920</option>
        </select>
      </label>
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">Slideshows</span>
        <div className="flex flex-wrap gap-2">
          {[1, 5, 10, 20].map((value) => (
            <Button key={value} type="button" variant={count === value ? "default" : "outline"} onClick={() => setCount(value)}>
              {value}
            </Button>
          ))}
          <Input
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(event) => setCount(Math.min(100, Math.max(1, Number(event.target.value) || 1)))}
            className="w-24"
          />
        </div>
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Starting" : "Generate Four Pillars"}
        </Button>
      </div>
    </form>
  )
}
