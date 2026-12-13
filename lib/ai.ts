import fs from "fs"
import OpenAI from "openai"
import sharp from "sharp"
import { addSpend } from "./db"
import { assertWithinSpendLimit, recordOpenAiSpend } from "./spend"
import { getSettings } from "./settings"

function client() {
  const key = process.env.OPENAI_API_KEY
  if (!key) {
    throw new Error("OPENAI_API_KEY is missing from .env.local. Add it and restart npm run dev.")
  }
  return new OpenAI({ apiKey: key })
}

export async function completeJson(options: {
  projectId: string
  system: string
  prompt: string
  images?: string[]
  signal: AbortSignal
}) {
  assertWithinSpendLimit()
  const settings = getSettings()
  const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
    { type: "text", text: options.prompt },
  ]

  for (const imagePath of options.images ?? []) {
    if (!fs.existsSync(imagePath)) continue
    const buffer = await sharp(imagePath)
      .rotate()
      .resize({ width: 768, withoutEnlargement: true })
      .jpeg({ quality: 72 })
      .toBuffer()
    content.push({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${buffer.toString("base64")}` },
    })
  }

  try {
    const response = await client().chat.completions.create(
      {
        model: settings.openaiModel,
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: options.system },
          { role: "user", content },
        ],
      },
      { signal: options.signal }
    )
    recordOpenAiSpend(options.projectId, settings.openaiModel, response.usage)
    const text = response.choices[0]?.message?.content
    if (!text) throw new Error("OpenAI returned an empty response.")
    return parseJson(text)
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new Error(`OpenAI ${error.status ?? "error"}: ${error.message}`)
    }
    throw error
  }
}

export async function generatePortraitFile(projectId: string, dest: string, signal: AbortSignal) {
  assertWithinSpendLimit()
  const response = await client().images.generate(
    {
      model: "gpt-image-1",
      prompt:
        "Candid smartphone photograph of a young adult man sitting in a small apartment, facing the camera as if recording a casual talking-head video. Casual t-shirt, natural expression, daylight from a window, subject kept in the lower half of the frame with plain wall above his head. No text, no watermark, no logo, no collage.",
      size: "1024x1536",
      quality: "medium",
    },
    { signal }
  )
  const encoded = response.data?.[0]?.b64_json
  if (!encoded) throw new Error("OpenAI did not return a portrait image. Upload one instead.")
  const fs = await import("fs")
  const path = await import("path")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  await sharp(Buffer.from(encoded, "base64")).rotate().jpeg({ quality: 90 }).toFile(dest)
  addSpend(projectId, "openai", 0.04, "gpt-image-1 portrait")
}

function parseJson(text: string) {
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/```$/, "")
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    throw new Error(`OpenAI returned JSON that could not be parsed: ${trimmed.slice(0, 500)}`)
  }
}
