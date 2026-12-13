"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/client"
import type { Settings } from "@/lib/types"

type Payload = {
  settings: Settings
  exportDirectoryResolved: string
  keys: { openai: boolean; apify: boolean; pexels: boolean }
  spend: { usedUsd: number; limitUsd: number }
}

export function SettingsForm() {
  const [payload, setPayload] = useState<Payload | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  useEffect(() => {
    api<Payload>("/api/settings")
      .then((data) => {
        setPayload(data)
        setSettings(data.settings)
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load settings"))
  }, [])

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => (current ? { ...current, [key]: value } : current))
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!settings) return
    setPending(true)
    setError("")
    try {
      const data = await api<Payload>("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(settings),
      })
      setPayload((current) => (current ? { ...current, ...data } : current))
      setSettings(data.settings)
      toast.success("Settings saved")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save")
    } finally {
      setPending(false)
    }
  }

  async function resetSpend() {
    const data = await api<{ spend: Payload["spend"] }>("/api/spend", { method: "DELETE" })
    setPayload((current) => (current ? { ...current, spend: data.spend } : current))
    toast.success("Spend counter reset")
  }

  if (!settings || !payload) {
    return <p className="text-sm text-muted-foreground">{error || "Loading settings"}</p>
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={save}>
      <div>
        <p className="text-xs tracking-[0.22em] text-muted-foreground uppercase">This Mac</p>
        <h1 className="font-heading mt-2 text-4xl tracking-tight">Generation settings</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Keys stay in .env.local and are never sent to the browser. Change a key, then restart npm run dev.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge variant={payload.keys.openai ? "default" : "destructive"}>OpenAI {payload.keys.openai ? "ready" : "missing"}</Badge>
          <Badge variant={payload.keys.apify ? "default" : "destructive"}>Apify {payload.keys.apify ? "ready" : "missing"}</Badge>
          <Badge variant="secondary">Pexels {payload.keys.pexels ? "ready" : "optional"}</Badge>
        </div>
      </div>

      {error && <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Model and search</CardTitle>
            <CardDescription>Used on the next generation run.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Field label="AI model">
              <Input value={settings.openaiModel} onChange={(event) => update("openaiModel", event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pinterest results per query">
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={settings.pinterestResultsPerSlide}
                  onChange={(event) => update("pinterestResultsPerSlide", Number(event.target.value))}
                />
              </Field>
              <Field label="Queries per slide">
                <Input
                  type="number"
                  min={1}
                  max={6}
                  value={settings.queriesPerSlide}
                  onChange={(event) => update("queriesPerSlide", Number(event.target.value))}
                />
              </Field>
              <Field label="Similarity threshold">
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.similarityThreshold}
                  onChange={(event) => update("similarityThreshold", Number(event.target.value))}
                />
              </Field>
              <Field label="Minimum subject relevance">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={settings.relevanceMinimum}
                  onChange={(event) => update("relevanceMinimum", Number(event.target.value))}
                />
              </Field>
              <Field label="Search retries per image">
                <Input
                  type="number"
                  min={1}
                  max={8}
                  value={settings.searchRetryLimit}
                  onChange={(event) => update("searchRetryLimit", Number(event.target.value))}
                />
              </Field>
              <Field label="Image searches at once">
                <Input
                  type="number"
                  min={1}
                  max={4}
                  value={settings.imageConcurrency}
                  onChange={(event) => update("imageConcurrency", Number(event.target.value))}
                />
              </Field>
              <Field label="Max image candidates">
                <Input
                  type="number"
                  min={1}
                  max={40}
                  value={settings.maxImageCandidates}
                  onChange={(event) => update("maxImageCandidates", Number(event.target.value))}
                />
              </Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Slide defaults</CardTitle>
            <CardDescription>Applied when a project is created and when slides render.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Field label="Aspect ratio">
              <select
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                value={settings.aspectRatio}
                onChange={(event) => update("aspectRatio", event.target.value as Settings["aspectRatio"])}
              >
                <option value="4:5">4:5 portrait</option>
                <option value="9:16">9:16 story</option>
                <option value="1:1">1:1 square</option>
              </select>
            </Field>
            <Field label="Font">
              <Input value={settings.font} onChange={(event) => update("font", event.target.value)} />
            </Field>
            <Field label="Default CTA">
              <Input value={settings.defaultCta} onChange={(event) => update("defaultCta", event.target.value)} />
            </Field>
            <Field label="Export directory">
              <Input value={settings.exportDirectory} onChange={(event) => update("exportDirectory", event.target.value)} />
              <p className="text-xs text-muted-foreground">Saves to {payload.exportDirectoryResolved}</p>
            </Field>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hermit voice</CardTitle>
          <CardDescription>This text is included in every adaptation prompt.</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            className="min-h-36"
            value={settings.brandGuidelines}
            onChange={(event) => update("brandGuidelines", event.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Actors and spend</CardTitle>
          <CardDescription>Apify actor ids use owner/name. A limit of 0 leaves spending uncapped.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 lg:grid-cols-2">
          <Field label="Instagram actor">
            <Input value={settings.instagramActor} onChange={(event) => update("instagramActor", event.target.value)} />
          </Field>
          <Field label="TikTok actor">
            <Input value={settings.tiktokActor} onChange={(event) => update("tiktokActor", event.target.value)} />
          </Field>
          <Field label="Pinterest actor">
            <Input value={settings.pinterestActor} onChange={(event) => update("pinterestActor", event.target.value)} />
          </Field>
          <Field label="Spending limit (USD)">
            <Input
              type="number"
              min={0}
              step={0.5}
              value={settings.spendingLimitUsd}
              onChange={(event) => update("spendingLimitUsd", Number(event.target.value))}
            />
          </Field>
          <div className="flex items-end justify-between gap-3 lg:col-span-2">
            <p className="text-sm text-muted-foreground">
              Recorded spend ${payload.spend.usedUsd.toFixed(2)}
              {payload.spend.limitUsd > 0 ? ` of $${payload.spend.limitUsd.toFixed(2)}` : ""}
            </p>
            <Button type="button" variant="outline" onClick={() => void resetSpend()}>
              Reset counter
            </Button>
          </div>
        </CardContent>
      </Card>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving" : "Save settings"}
        </Button>
      </div>
    </form>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
