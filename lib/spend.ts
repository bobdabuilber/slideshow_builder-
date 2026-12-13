import { addSpend, totalSpend } from "./db"
import { getSettings } from "./settings"

const RATES: Record<string, { input: number; output: number }> = {
  "gpt-4o-mini": { input: 0.15 / 1_000_000, output: 0.6 / 1_000_000 },
  "gpt-4o": { input: 2.5 / 1_000_000, output: 10 / 1_000_000 },
  "gpt-4.1-mini": { input: 0.4 / 1_000_000, output: 1.6 / 1_000_000 },
  "gpt-4.1": { input: 2 / 1_000_000, output: 8 / 1_000_000 },
  "gpt-4.1-nano": { input: 0.1 / 1_000_000, output: 0.4 / 1_000_000 },
}

export function assertWithinSpendLimit() {
  const settings = getSettings()
  if (settings.spendingLimitUsd <= 0) return
  const used = totalSpend()
  if (used >= settings.spendingLimitUsd) {
    throw new Error(
      `API spending limit reached ($${used.toFixed(2)} of $${settings.spendingLimitUsd.toFixed(2)}). Raise the limit on the Settings page or reset the counter.`
    )
  }
}

export function recordOpenAiSpend(
  projectId: string,
  model: string,
  usage: { prompt_tokens?: number; completion_tokens?: number } | null | undefined
) {
  const prompt = usage?.prompt_tokens ?? 0
  const completion = usage?.completion_tokens ?? 0
  const rate = RATES[model] ?? { input: 2.5 / 1_000_000, output: 10 / 1_000_000 }
  const amount = prompt * rate.input + completion * rate.output
  const billed = amount > 0 ? amount : 0.01
  addSpend(
    projectId,
    "openai",
    billed,
    `${model}: ${prompt} input tokens, ${completion} output tokens`
  )
  return billed
}

export function recordApifySpend(projectId: string, actor: string, amountUsd: number) {
  const amount = Number.isFinite(amountUsd) && amountUsd > 0 ? amountUsd : 0
  addSpend(projectId, "apify", amount, actor)
  return amount
}

export function spendSnapshot() {
  const settings = getSettings()
  return {
    usedUsd: totalSpend(),
    limitUsd: settings.spendingLimitUsd,
  }
}
