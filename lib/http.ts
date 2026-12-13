import { NextResponse } from "next/server"
import { ZodError } from "zod"
import { errorMessage } from "./errors"

export function jsonError(error: unknown, status = 400) {
  const message =
    error instanceof ZodError
      ? error.issues.map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`).join("; ")
      : errorMessage(error)
  const code = message.includes("not found") ? 404 : status
  return NextResponse.json({ error: message }, { status: code })
}
