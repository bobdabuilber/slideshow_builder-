"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/client"

type LibraryFile = { name: string; relativePath: string }
type Folder = { name: string; count: number; minimum: number; ready: boolean; files: LibraryFile[] }
type Summary = {
  folders: Folder[]
  total: number
  populated: number
  empty: number
  ready: boolean
  problems: string[]
  root: string
}

export function ImageLibraryPanel() {
  const router = useRouter()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState("")
  const [pending, setPending] = useState("")
  const [dragOver, setDragOver] = useState("")
  const [count, setCount] = useState(1)
  const [generating, setGenerating] = useState(false)
  const [hook, setHook] = useState("10/10 habits to get dangerously over-educated")
  const [subtitle, setSubtitle] = useState("(niche version)")

  async function load() {
    setSummary(await api<Summary>("/api/image-library"))
  }

  useEffect(() => {
    load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not read the image library"))
  }, [])

  async function upload(folder: string, files: FileList | File[] | null) {
    const images = Array.from(files ?? []).filter((file) => file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name))
    if (!images.length) {
      if (files && Array.from(files).length) setError("Drop PNG, JPG, or WEBP photographs.")
      return
    }
    setPending(folder)
    setError("")
    try {
      const form = new FormData()
      form.set("folder", folder)
      for (const file of images) form.append("files", file)
      setSummary(await api<Summary>("/api/image-library", { method: "POST", body: form }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload failed")
    } finally {
      setPending("")
    }
  }

  async function openFolder(folder: string) {
    setError("")
    try {
      await api("/api/image-library", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ folder }),
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open that folder")
    }
  }

  async function generate() {
    setGenerating(true)
    setError("")
    try {
      const form = new FormData()
      form.set("variations", String(count))
      form.set("hook", hook.trim() || "10/10 habits to get dangerously over-educated")
      form.set("subtitle", subtitle.trim() || "(niche version)")
      form.set("aspect", "3:4")
      await api("/api/projects/four-pillars", { method: "POST", body: form })
      router.push("/slideshows")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not generate")
      setGenerating(false)
    }
  }

  if (!summary) return <p className="text-sm text-muted-foreground">{error || "Reading the image library"}</p>

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Hook</span>
          <Input value={hook} onChange={(event) => setHook(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Small text</span>
          <Input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={generating} onClick={() => void generate()}>
          {generating ? "Starting" : "Generate"}
        </Button>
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
          aria-label="Number of slideshows"
          onChange={(event) => setCount(Math.min(100, Math.max(1, Number(event.target.value) || 1)))}
          className="w-20"
        />
      </div>
      {error && <p className="text-sm whitespace-pre-wrap text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {summary.folders.map((folder) => (
          <section
            key={folder.name}
            className={`rounded-xl border bg-card p-4 ${dragOver === folder.name ? "border-primary bg-primary/5" : "border-border"}`}
            onDragEnter={(event) => {
              event.preventDefault()
              setDragOver(folder.name)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = "copy"
              setDragOver(folder.name)
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node)) return
              setDragOver((current) => (current === folder.name ? "" : current))
            }}
            onDrop={(event) => {
              event.preventDefault()
              setDragOver("")
              void upload(folder.name, event.dataTransfer.files)
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg">{folder.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {folder.count} photograph{folder.count === 1 ? "" : "s"} · {folder.ready ? "Ready" : `Needs at least ${folder.minimum}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => void openFolder(folder.name)}>
                  Open folder
                </Button>
                <label className="inline-flex">
                  <Input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="max-w-56"
                    disabled={pending === folder.name}
                    onChange={(event) => {
                      void upload(folder.name, event.target.files)
                      event.target.value = ""
                    }}
                  />
                </label>
              </div>
            </div>
            <div
              className={`mt-4 flex min-h-28 items-center gap-2 overflow-x-auto rounded-lg border border-dashed px-3 py-3 ${dragOver === folder.name ? "border-primary" : "border-border"}`}
            >
              {dragOver === folder.name ? (
                <p className="w-full text-center text-sm">Drop to add to {folder.name}</p>
              ) : folder.files.length > 0 ? (
                <>
                {folder.files.slice(0, 8).map((file) => (
                  <img
                    key={file.relativePath}
                    src={`/api/image-library?file=${encodeURIComponent(file.relativePath)}`}
                    alt={file.name}
                    className="h-24 w-24 shrink-0 rounded-md object-cover"
                  />
                ))}
                {folder.files.length > 8 && (
                  <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-md bg-muted text-xs">+{folder.files.length - 8}</span>
                )}
                </>
              ) : (
                <p className="w-full text-center text-sm text-muted-foreground">
                  {pending === folder.name ? "Adding photographs" : "Drop photographs here"}
                </p>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

