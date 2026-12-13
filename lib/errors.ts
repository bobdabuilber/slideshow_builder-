export class CancelledError extends Error {
  constructor() {
    super("Generation cancelled")
    this.name = "CancelledError"
  }
}

export function scrub(message: string) {
  return message
    .replace(/apify_api_[A-Za-z0-9]+/g, "***")
    .replace(/sk-[A-Za-z0-9_-]{10,}/g, "sk-***")
    .replace(/([?&]token=)[^&\s]+/gi, "$1***")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1***")
}

export function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : ""
    return scrub(`${error.message}${cause}`)
  }
  return "Unknown error"
}

export function assertActive(signal: AbortSignal) {
  if (signal.aborted) throw new CancelledError()
}

export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelledError())
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new CancelledError())
    }
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}
