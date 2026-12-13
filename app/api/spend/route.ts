import { NextResponse } from "next/server"
import { resetSpend, totalSpend } from "@/lib/db"
import { jsonError } from "@/lib/http"
import { getSettings } from "@/lib/settings"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function DELETE() {
  try {
    resetSpend()
    return NextResponse.json({ spend: { usedUsd: totalSpend(), limitUsd: getSettings().spendingLimitUsd } })
  } catch (error) {
    return jsonError(error)
  }
}
