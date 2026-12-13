"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/client"

type Asset = { name: string; folder: "screenshots" | "lifestyle"; relativePath: string }

export function HermitAssetsPanel() {
  const [assets, setAssets] = useState<Asset[]>([])
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [folder, setFolder] = useState<"screenshots" | "lifestyle">("screenshots")

  async function load() {
    const data = await api<{ assets: Asset[] }>("/api/hermit-assets")
    setAssets(data.assets)
  }

  useEffect(() => {
    load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load Hermit assets"))
  }, [])

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setPending(true)
    setError("")
    try {
      const form = new FormData()
      form.set("folder", folder)
      for (const file of files) form.append("files", file)
      const data = await api<{ assets: Asset[] }>("/api/hermit-assets", { method: "POST", body: form })
      setAssets(data.assets)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload failed")
    } finally {
      setPending(false)
    }
  }

  async function remove(asset: Asset) {
    if (!window.confirm(`Delete ${asset.relativePath}? This removes the file from this Mac.`)) return
    setPending(true)
    setError("")
    try {
      const data = await api<{ assets: Asset[] }>("/api/hermit-assets", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ relativePath: asset.relativePath }),
      })
      setAssets(data.assets)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Save into</span>
          <select
            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
            value={folder}
            onChange={(event) => setFolder(event.target.value as "screenshots" | "lifestyle")}
          >
            <option value="screenshots">Screenshots</option>
            <option value="lifestyle">Lifestyle</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Upload images</span>
          <Input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={pending} onChange={(event) => void upload(event.target.files)} />
        </label>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void load().catch(() => setError("Could not refresh"))}>
          Refresh folder
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {assets.length === 0 ? (
        <p className="text-sm text-muted-foreground">No Hermit images yet. Add PNG, JPG, or WEBP files to assets/hermit-app, then refresh.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {assets.map((asset) => (
            <figure key={asset.relativePath} className="overflow-hidden rounded-xl border border-border">
              <img src={`/api/hermit-assets?file=${encodeURIComponent(asset.relativePath)}`} alt="" className="aspect-[3/4] w-full bg-black object-contain" />
              <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="truncate">{asset.relativePath}</span>
                <button type="button" className="text-destructive" disabled={pending} onClick={() => void remove(asset)}>
                  Delete
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  )
}
