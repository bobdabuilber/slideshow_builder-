import path from "path"
import { NextResponse } from "next/server"
import { totalSpend } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { getSettings, keyStatus, saveSettings } from "@/lib/settings"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const settings = getSettings()
  return NextResponse.json({
    settings,
    exportDirectoryResolved: path.resolve(settings.exportDirectory),
    keys: keyStatus(),
    spend: { usedUsd: totalSpend(), limitUsd: settings.spendingLimitUsd },
  })
}

export async function PUT(request: Request) {
  try {
    const settings = saveSettings(await request.json())
    return NextResponse.json({
      settings,
      exportDirectoryResolved: path.resolve(settings.exportDirectory),
    })
  } catch (error) {
    return jsonError(error)
  }
}
